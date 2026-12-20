import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { authClient, getMobileApiUrl } from './auth-client';

export function useMobileLiveSync(enabled: boolean) {
  const queryClient = useQueryClient();
  const lastVersionRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    let reconnecting = false;
    let appState: AppStateStatus = (AppState.currentState as AppStateStatus | null) ?? 'active';

    async function pollVersion(forceInvalidateOnChange = true) {
      if (!active || appState !== 'active') return;
      try {
        const cookie = await authClient.getCookie();
        if (!cookie) return;
        const res = await fetch(`${getMobileApiUrl()}/api/sync/version`, {
          headers: { Cookie: cookie },
          cache: 'no-store',
        });
        if (!res.ok) {reconnecting=true;return;}
        if (!active) return;
        if (reconnecting) {
          reconnecting=false;
          void queryClient.invalidateQueries();
        }
        const data = (await res.json()) as { version?: number };
        if (typeof data.version === 'number') {
          if (lastVersionRef.current === 0) {
            lastVersionRef.current = data.version;
          } else if (data.version > lastVersionRef.current) {
            lastVersionRef.current = data.version;
            if (forceInvalidateOnChange) {
              void queryClient.invalidateQueries();
            }
          }
        }
      } catch {
        reconnecting = true;
      }
    }

    void pollVersion(false);

    const interval = setInterval(() => {
      void pollVersion(true);
    }, 6_000);

    const sub = AppState.addEventListener('change', (nextState) => {
      appState = nextState;
      if (nextState === 'active') {
        void pollVersion(true);
      }
    });

    return () => {
      active = false;
      clearInterval(interval);
      sub.remove();
    };
  }, [enabled, queryClient]);
}
