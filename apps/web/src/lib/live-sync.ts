import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from './auth-client';

export type LiveSyncStatus = 'live' | 'reconnecting' | 'offline';

export function useLiveSync(enabled = true) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveSyncStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const lastVersionRef = useRef<number>(0);
  const invalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleInvalidate = useCallback(
    (incomingVersion?: number) => {
      if (incomingVersion !== undefined) {
        if (incomingVersion <= lastVersionRef.current) return;
        lastVersionRef.current = incomingVersion;
      }
      setLastSyncedAt(new Date());
      if (invalidateTimerRef.current) return;
      invalidateTimerRef.current = setTimeout(() => {
        invalidateTimerRef.current = null;
        void queryClient.invalidateQueries();
      }, 150);
    },
    [queryClient],
  );

  const syncNow = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/sync/version`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { version?: number };
        if (typeof data.version === 'number') {
          lastVersionRef.current = Math.max(lastVersionRef.current, data.version);
        }
        setLastSyncedAt(new Date());
      }
    } catch {
      // Ignore network errors while offline
    } finally {
      await queryClient.invalidateQueries();
    }
  }, [queryClient]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const apiBase = getApiBaseUrl();
    let disposed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let channel: BroadcastChannel | null = null;

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('Upside-sync');
        channel.onmessage = (evt) => {
          const payload = evt.data as { version?: number } | null;
          scheduleInvalidate(payload?.version);
        };
      } catch {
        channel = null;
      }
    }

    async function checkVersion() {
      if (disposed || !navigator.onLine) return;
      try {
        const res = await fetch(`${apiBase}/api/sync/version`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: number };
        if (typeof data.version === 'number') {
          if (lastVersionRef.current === 0) {
            lastVersionRef.current = data.version;
            setLastSyncedAt(new Date());
          } else if (data.version > lastVersionRef.current) {
            scheduleInvalidate(data.version);
          }
        }
      } catch {
        // Ignore transient failure
      }
    }

    function connectSse() {
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      try {
        es?.close();
        es = new EventSource(`${apiBase}/api/sync/events`, { withCredentials: true });

        es.addEventListener('connected', (event) => {
          if (disposed) return;
          setStatus('live');
          try {
            const payload = JSON.parse((event as MessageEvent<string>).data) as {
              version?: number;
            };
            if (typeof payload.version === 'number') {
              if (lastVersionRef.current === 0) {
                lastVersionRef.current = payload.version;
                setLastSyncedAt(new Date());
              } else if (payload.version > lastVersionRef.current) {
                scheduleInvalidate(payload.version);
              }
            }
          } catch {
            // ignore malformed payload
          }
        });

        es.addEventListener('sync', (event) => {
          if (disposed) return;
          setStatus('live');
          try {
            const payload = JSON.parse((event as MessageEvent<string>).data) as {
              version?: number;
            };
            scheduleInvalidate(payload.version);
            channel?.postMessage({ version: payload.version });
          } catch {
            scheduleInvalidate();
          }
        });

        es.onerror = () => {
          if (disposed) return;
          setStatus(navigator.onLine ? 'reconnecting' : 'offline');
          es?.close();
          es = null;
          if (!reconnectTimer) {
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              connectSse();
            }, 3_000);
          }
        };
      } catch {
        setStatus('reconnecting');
      }
    }

    connectSse();

    // Light safety poll every 20s in case a proxy drops SSE silently
    fallbackPollTimer = setInterval(() => {
      void checkVersion();
    }, 20_000);

    const onOnline = () => {
      setStatus('reconnecting');
      void checkVersion();
      connectSse();
    };
    const onOffline = () => {
      setStatus('offline');
      es?.close();
      es = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersion();
        if (!es) connectSse();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
      if (invalidateTimerRef.current) clearTimeout(invalidateTimerRef.current);
      channel?.close();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, scheduleInvalidate]);

  return { status, lastSyncedAt, syncNow };
}
