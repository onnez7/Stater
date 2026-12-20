import { usePrivacyMode } from '@upside/shared-hooks';
import { useTRPC } from '@upside/api-client';
import { IconArrowsLeftRight, IconCheck, IconSparkles, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { MoneyText } from '../ui/MoneyText';
import type { Currency } from '@upside/validators';

export function ReviewBoxCard() {
  const trpc = useTRPC();
  const { privacyMode } = usePrivacyMode();
  const queryClient = useQueryClient();
  const pendingQ = useQuery(trpc.reconciliation.listPending.queryOptions());

  const restore = useMutation(trpc.reconciliation.unmerge.mutationOptions({
    onSuccess: () => void queryClient.invalidateQueries(),
    onError: e => toast.error(e.message),
  }));
  const mergeMutation = useMutation(
    trpc.reconciliation.merge.mutationOptions({
      onSuccess: (_, input) => {
        toast.success('Lançamento provisório conciliado', {
          action: { label: 'Restaurar provisório', onClick: () => restore.mutate({ provisionalTxId: input.provisionalTxId }) },
        });
        void queryClient.invalidateQueries();
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const dismissMutation = useMutation(
    trpc.reconciliation.dismissPair.mutationOptions({
      onSuccess: () => {
        toast.success('Marcadas como transações diferentes');
        void queryClient.invalidateQueries({
          queryKey: trpc.reconciliation.listPending.queryKey(),
        });
      },
    }),
  );

  const detectTransfers = useMutation(
    trpc.reconciliation.detectTransfers.mutationOptions({
      onSuccess: (res) => {
        toast.success(
          res.autoPairedCount > 0
            ? `${res.autoPairedCount} transferência(s) interna(s) pareada(s)!`
            : 'Nenhuma nova transferência automática encontrada.',
        );
        void queryClient.invalidateQueries();
      },
    }),
  );

  const reconcileSubs = useMutation(
    trpc.reconciliation.reconcileSubscriptions.mutationOptions({
      onSuccess: (res) => {
        toast.success(
          res.matchedCount > 0
            ? `${res.matchedCount} assinatura(s) marcada(s) como paga(s)!`
            : 'Assinaturas já estão atualizadas.',
        );
        void queryClient.invalidateQueries();
      },
    }),
  );

  const merges = pendingQ.data?.pendingMerges ?? [];
  const pendingOF = pendingQ.data?.pendingOpenFinanceCount ?? 0;

  if (merges.length === 0 && pendingOF === 0) {
    return null;
  }

  return (
    <section className="upside-card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <IconSparkles size={18} className="text-[#C8FF00]" />
          <h2 className="text-base font-semibold">Caixa de revisão</h2>
          <Badge className="bg-[#005AFF]/15 text-[#4D8DFF] border border-[#005AFF]/30">
            {merges.length + pendingOF} pendente(s)
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={detectTransfers.isPending}
            onClick={() => detectTransfers.mutate()}
          >
            <IconArrowsLeftRight size={14} className="mr-1.5" />
            Detectar transferências
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={reconcileSubs.isPending}
            onClick={() => reconcileSubs.mutate()}
          >
            <IconCheck size={14} className="mr-1.5" />
            Conciliar assinaturas
          </Button>
        </div>
      </div>

      {merges.length > 0 && (
        <div className="space-y-3">
          {merges.slice(0, 3).map((m) => (
            <div
              key={`${m.provisionalTxId}-${m.pluggyTxId}`}
              className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-elevated)] p-4"
            >
              <p className="mb-3 text-xs font-medium text-[var(--text-secondary)]">
                Estas duas são a mesma transação? ({m.reasons.join(' · ')})
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
                  <Badge variant="outline" className="mb-1.5 text-[10px]">
                    WhatsApp / Provisório
                  </Badge>
                  <p className="text-sm font-medium">{m.provisionalTx?.description}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>{m.provisionalTx?.date}</span>
                    {m.provisionalTx && (
                      <MoneyText hidden={privacyMode}
                        amountMinor={m.provisionalTx.amountMinor}
                        currency={m.provisionalTx.currency as Currency}
                      />
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
                  <Badge className="mb-1.5 bg-[#005AFF]/15 text-[#4D8DFF] text-[10px]">
                    Pluggy (Oficial)
                  </Badge>
                  <p className="text-sm font-medium">{m.pluggyTx?.description}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>{m.pluggyTx?.date}</span>
                    {m.pluggyTx && (
                      <MoneyText hidden={privacyMode}
                        amountMinor={m.pluggyTx.amountMinor}
                        currency={m.pluggyTx.currency as Currency}
                      />
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    dismissMutation.mutate({
                      txIdA: m.provisionalTxId,
                      txIdB: m.pluggyTxId,
                      reason: 'not_duplicate',
                    })
                  }
                >
                  <IconX size={14} className="mr-1" />
                  Não, são diferentes
                </Button>
                <Button
                  size="sm"
                  disabled={mergeMutation.isPending}
                  onClick={() =>
                    mergeMutation.mutate({
                      provisionalTxId: m.provisionalTxId,
                      pluggyTxId: m.pluggyTxId,
                      learnAlias: true,
                    })
                  }
                >
                  <IconCheck size={14} className="mr-1" />
                  Sim, mesclar
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
