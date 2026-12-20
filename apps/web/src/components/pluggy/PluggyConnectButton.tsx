import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useTRPC } from '@upside/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2 } from 'lucide-react';
import { useState } from 'react';


const PLUGGY_SDK_URL = 'https://cdn.pluggy.ai/pluggy-connect/v2.8.2/pluggy-connect.js';

interface PluggyConnectSuccessPayload {
  item?: {
    id?: string;
    connector?: { name?: string };
  };
}

interface PluggyConnectOptions {
  connectToken: string;
  includeSandbox?: boolean;
  updateItem?: string;
  onSuccess?: (itemData: PluggyConnectSuccessPayload) => void | Promise<void>;
  onError?: (err: { message?: string }) => void;
  onClose?: () => void;
}

interface PluggyConnectInstance {
  init: () => void;
  destroy?: () => void;
}

declare global {
  interface Window {
    PluggyConnect?: new (opts: PluggyConnectOptions) => PluggyConnectInstance;
  }
}

let sdkLoadPromise: Promise<void> | null = null;

function loadPluggyConnectSdk(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required'));
  }
  if (window.PluggyConnect) return Promise.resolve();
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PLUGGY_SDK_URL}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          sdkLoadPromise = null;
          reject(new Error('Não foi possível carregar o Pluggy Connect SDK.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PLUGGY_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkLoadPromise = null;
      reject(new Error('Não foi possível carregar o Pluggy Connect SDK.'));
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

export function PluggyConnectButton({
  itemId,
  label = 'Conectar banco',
  variant = 'default',
  className = '',
  onConnected,
  onError,
}: {
  itemId?: string;
  label?: string;
  variant?: 'default' | 'secondary' | 'destructive' | 'ghost';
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

  const [busy, setBusy] = useState(false);

  async function handleOpen() {
    setBusy(true);
    try {
      const [{ accessToken }] = await Promise.all([
        createConnectToken.mutateAsync(itemId ? { itemId } : undefined),
        loadPluggyConnectSdk().catch(() => undefined),
      ]);

      const PluggyCtor = window.PluggyConnect;
      if (!PluggyCtor) {
        const qs = new URLSearchParams({
          connect_token: accessToken,
          theme: 'dark',
          ...(itemId ? { update_item: itemId } : {}),
        });
        window.open(`https://connect.pluggy.ai/?${qs.toString()}`, '_blank', 'noopener,noreferrer');
        setBusy(false);
        return;
      }

      const widget = new PluggyCtor({
        connectToken: accessToken,
        includeSandbox: false,
        ...(itemId ? { updateItem: itemId } : {}),
        onSuccess: async (itemData) => {
          const newId = itemData?.item?.id;
          if (!newId) {
            setBusy(false);
            return;
          }
          try {
            const res = await attachItem.mutateAsync({
              itemId: newId,
              institutionName: itemData.item?.connector?.name,
            });
            if (res.reviewRequired) {
              toast.warning('Importação pausada. Confira a conexão em Configurações → Open Finance.');
              return;
            }
            onConnected?.({
              accountsSynced: res.accountsSynced,
              transactionsImported: res.transactionsImported,
            });
          } catch (err) {
            onError?.(
              err instanceof Error ? err.message : 'Banco conectado, mas erro ao sincronizar.',
            );
          } finally {
            setBusy(false);
          }
        },
        onError: (err) => {
          setBusy(false);
          onError?.(err?.message ?? 'Erro ao conectar instituição no Pluggy Connect.');
        },
        onClose: () => {
          setBusy(false);
        },
      });

      widget.init();
    } catch (err) {
      setBusy(false);
      onError?.(err instanceof Error ? err.message : 'Erro ao iniciar Pluggy Connect.');
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      onClick={() => void handleOpen()}
      disabled={busy || createConnectToken.isPending || attachItem.isPending}
    >
      {busy || createConnectToken.isPending || attachItem.isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Link2 className="h-3.5 w-3.5" />
      )}
      {attachItem.isPending
        ? 'Sincronizando...'
        : busy || createConnectToken.isPending
          ? 'Abrindo...'
          : label}
    </Button>
  );
}
