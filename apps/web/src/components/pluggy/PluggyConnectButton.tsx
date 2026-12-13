import { useTRPC } from '@stater/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Link2, Loader2, ShieldCheck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { GlassButton } from '../ui/Glass';

const PLUGGY_ORIGIN_RE = /^([a-z0-9-]+\.)*pluggy\.ai$/i;

interface PluggyMessagePayload {
  event?: string;
  type?: string;
  name?: string;
  item?: { id?: string; connector?: { name?: string } };
  payload?: {
    item?: { id?: string; connector?: { name?: string } };
    error?: { message?: string };
  };
  data?: {
    item?: { id?: string; connector?: { name?: string } };
    error?: { message?: string };
  };
  error?: { message?: string };
}

export function PluggyConnectButton({
  itemId,
  label = 'Conectar banco',
  variant = 'primary',
  className = '',
  onConnected,
  onError,
}: {
  itemId?: string;
  label?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  className?: string;
  onConnected?: (info: { accountsSynced: number; transactionsImported: number }) => void;
  onError?: (msg: string) => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const createConnectToken = useMutation(trpc.pluggy.createConnectToken.mutationOptions());
  const attachItem = useMutation(
    trpc.pluggy.attachItem.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [syncingItem, setSyncingItem] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const handledItemRef = useRef<string | null>(null);

  useEffect(() => {
    if (!iframeUrl) return;

    function handleMessage(event: MessageEvent) {
      let hostname = '';
      try {
        hostname = new URL(event.origin).hostname;
      } catch {
        return;
      }
      if (!PLUGGY_ORIGIN_RE.test(hostname)) return;

      let parsed: PluggyMessagePayload | null = null;
      if (typeof event.data === 'string') {
        try {
          parsed = JSON.parse(event.data) as PluggyMessagePayload;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        parsed = event.data as PluggyMessagePayload;
      }
      if (!parsed) return;

      const eventName = (parsed.event ?? parsed.type ?? parsed.name ?? '').toLowerCase();
      const detectedItem =
        parsed.item ?? parsed.payload?.item ?? parsed.data?.item;

      if (
        (eventName.includes('success') || eventName === 'item/created' || eventName === 'item_created') &&
        detectedItem?.id
      ) {
        if (handledItemRef.current === detectedItem.id) return;
        handledItemRef.current = detectedItem.id;
        setSyncingItem(true);
        void attachItem
          .mutateAsync({
            itemId: detectedItem.id,
            institutionName: detectedItem.connector?.name,
          })
          .then((res) => {
            setIframeUrl(null);
            setSyncingItem(false);
            onConnected?.({
              accountsSynced: res.accountsSynced,
              transactionsImported: res.transactionsImported,
            });
          })
          .catch((err) => {
            setSyncingItem(false);
            const msg = err instanceof Error ? err.message : 'Falha ao sincronizar banco conectado.';
            setLocalError(msg);
            onError?.(msg);
          });
        return;
      }

      if (eventName === 'close' || eventName === 'on_close') {
        setIframeUrl(null);
        return;
      }

      if (eventName.includes('error')) {
        const errObj = parsed.error ?? parsed.payload?.error ?? parsed.data?.error;
        const msg = errObj?.message ?? 'Não foi possível concluir a conexão na Pluggy.';
        setLocalError(msg);
        onError?.(msg);
      }
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [iframeUrl, attachItem, onConnected, onError]);

  async function handleOpen() {
    setLocalError(null);
    handledItemRef.current = null;
    try {
      const { accessToken } = await createConnectToken.mutateAsync(
        itemId ? { itemId } : undefined,
      );
      const qs = new URLSearchParams({
        connect_token: accessToken,
        theme: 'dark',
      });
      if (itemId) qs.set('update_item', itemId);
      setIframeUrl(`https://connect.pluggy.ai/?${qs.toString()}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao iniciar Pluggy Connect.';
      setLocalError(msg);
      onError?.(msg);
    }
  }

  return (
    <>
      <GlassButton
        type="button"
        variant={variant}
        className={className}
        onClick={() => void handleOpen()}
        disabled={createConnectToken.isPending || syncingItem}
      >
        {createConnectToken.isPending || syncingItem ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Link2 className="h-3.5 w-3.5" />
        )}
        {createConnectToken.isPending ? 'Abrindo...' : label}
      </GlassButton>

      {localError && !iframeUrl ? (
        <span className="text-xs text-[#FF5468]">{localError}</span>
      ) : null}

      {iframeUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={() => {
            if (!syncingItem) setIframeUrl(null);
          }}
        >
          <div
            className="glass-card-lg relative flex w-full max-w-lg flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-[#2BD97C]" />
                {itemId ? 'Reconectar instituição' : 'Conectar banco via Open Finance'}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={iframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-[var(--stater-text-secondary)] hover:bg-white/[0.12] hover:text-white"
                >
                  <ExternalLink className="h-3 w-3" />
                  Abrir em nova aba
                </a>
                <button
                  type="button"
                  onClick={() => setIframeUrl(null)}
                  className="cursor-pointer rounded-full p-1 text-[var(--stater-text-muted)] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {syncingItem ? (
              <div className="flex h-[540px] flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#FF6A1A]" />
                <div className="text-sm font-semibold text-white">
                  Sincronizando contas e transações...
                </div>
                <p className="text-xs text-[var(--stater-text-secondary)]">
                  Importando saldos e lançamentos recentes automaticamente.
                </p>
              </div>
            ) : (
              <iframe
                src={iframeUrl}
                title="Pluggy Connect"
                className="h-[620px] w-full border-0 bg-[#0B0B0C]"
                allow="clipboard-read; clipboard-write"
              />
            )}

            {localError ? (
              <div className="border-t border-white/10 bg-[#FF5468]/10 px-4 py-2 text-xs text-[#FF8A98]">
                {localError}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
