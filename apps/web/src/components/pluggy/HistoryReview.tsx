import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney } from '@upside/shared-hooks';
import type { Currency } from '@upside/validators';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IconHistory, IconArrowsExchange, IconArrowBackUp } from '@tabler/icons-react';

const labels: Record<string, string> = {
  transaction: 'lançamentos',
  balance_snapshot: 'saldos históricos',
  credit_card_profile: 'perfis de cartão',
  card_statement: 'faturas',
  installment_plan: 'parcelamentos',
  subscription: 'assinaturas',
  scheduled_bill: 'contas a pagar',
  savings_goal: 'metas',
  investment_position: 'posições',
  exchange_connection: 'corretoras',
};

export function HistoryReview({ initiallyOpen = false }: { initiallyOpen?: boolean }) {
  const trpc = useTRPC();
  const client = useQueryClient();
  const money = useFormatMoney();
  const [open, setOpen] = useState(initiallyOpen);
  const [selected, setSelected] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const [notice, setNotice] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const history = useQuery({ ...trpc.pluggy.historyReview.queryOptions(), enabled: open });
  const preview = useMutation(trpc.pluggy.previewHistory.mutationOptions());
  function refresh(text: string) {
    setNotice(text);
    preview.reset();
    setApproved(false);
    setSelected([]);
    void client.invalidateQueries();
  }
  const apply = useMutation(
    trpc.pluggy.applyHistory.mutationOptions({
      onSuccess: () => refresh('Decisão salva. Você pode desfazê-la no histórico.'),
    }),
  );
  const undo = useMutation(
    trpc.pluggy.undoHistory.mutationOptions({
      onSuccess: () => refresh('Decisão desfeita. Os registros foram restaurados.'),
    }),
  );
  const busy = apply.isPending || undo.isPending || preview.isPending;
  const data = preview.data;
  const single = data?.keep.id === data?.archive.id;
  const error = preview.error || apply.error || undo.error || history.error;
  function review(keepId: string, archiveId: string) {
    setSelected([]);
    setApproved(false);
    setNotice('');
    apply.reset();
    undo.reset();
    preview.mutate({ keepId, archiveId });
  }
  function decide(action: 'merge' | 'separate') {
    if (!data) return;
    apply.mutate({
      token: data.token,
      keepId: data.keep.id,
      archiveId: data.archive.id,
      action,
      pairs:
        action === 'merge' || single
          ? data.pairs
              .filter((p) => selected.includes(p.archive))
              .map(({ keep, archive }) => ({ keep, archive }))
          : [],
    });
  }
  return (
    <Card className="col-span-full flex min-w-0 flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconHistory aria-hidden size={20} />
          <h2 className="font-semibold">Revisar histórico</h2>
        </div>
        <Button
          ref={trigger}
          variant="outline"
          onClick={() => {
            setOpen(!open);
            setNotice('');
          }}
          aria-expanded={open}
        >
          {open ? 'Ocultar análise' : 'Analisar possíveis duplicatas'}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Compare contas reconectadas ou confira lançamentos repetidos na mesma conta. Nenhum item é
        excluído no banco.
      </p>
      {open && (
        <div className="flex flex-col gap-4">
          {history.isPending && <p role="status">Buscando contas…</p>}
          {notice && <p role="status">{notice}</p>}
          {error && !data && <p role="alert">{error.message}</p>}
          {history.data && (
            <>
              {!history.data.candidates.length && (
                <p className="text-sm">Nenhum par de contas pendente.</p>
              )}
              {history.data.candidates.map((p) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  key={JSON.stringify([p.keepId, p.archiveId])}
                >
                  <p className="min-w-0 break-words">
                    {p.first} · …{p.keepId.slice(-6)} e {p.second} · …{p.archiveId.slice(-6)}
                  </p>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => review(p.keepId, p.archiveId)}
                  >
                    Comparar contas
                  </Button>
                </div>
              ))}
              {history.data.accounts.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">Dentro da mesma conta</h3>
                  <div className="flex flex-wrap gap-2">
                    {history.data.accounts.map((a) => (
                      <Button
                        className="max-w-full"
                        key={a.id}
                        variant="outline"
                        disabled={busy}
                        onClick={() => review(a.id, a.id)}
                      >
                        <span className="truncate">
                          {a.name} · …{a.id.slice(-6)}
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {history.data.batches.length > 0 && (
                <h3 className="text-sm font-medium">Decisões anteriores</h3>
              )}
              {history.data.batches.map((b) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  key={b.id}
                >
                  <span className="text-sm">
                    {b.action === 'merge' ? 'Mesclagem' : 'Mantidas separadas'} · …{b.keepId.slice(-6)}{' '}
                    / …{b.archiveId.slice(-6)} · {new Date(b.createdAt).toLocaleString('pt-BR')}
                  </span>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      apply.reset();
                      undo.mutate({ id: b.id });
                    }}
                  >
                    <IconArrowBackUp aria-hidden />
                    Desfazer
                  </Button>
                </div>
              ))}
            </>
          )}
        </div>
      )}
      <Dialog
        open={Boolean(data)}
        onOpenChange={(v) => {
          if (!v && !busy) {
            preview.reset();
            apply.reset();
          }
        }}
      >
        {data && (
          <DialogContent
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              trigger.current?.focus();
            }}
            className="max-h-[90dvh] max-w-2xl overflow-y-auto"
          >
            <DialogHeader className="pr-7">
              <DialogTitle>{single ? 'Lançamentos semelhantes' : 'Comparar contas'}</DialogTitle>
              <DialogDescription>
                Confira o extrato original. Valores e datas iguais podem corresponder a compras
                diferentes.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex flex-col gap-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                {(single ? [data.keep] : [data.keep, data.archive]).map((a) => (
                  <Card key={a.id} className="flex min-w-0 flex-col gap-1 p-3">
                    <span className="text-muted-foreground">
                      {single ? 'Conta' : a.id === data.keep.id ? 'Manter' : 'Arquivar'}
                    </span>
                    <strong className="break-words">
                      {a.name} · …{a.id.slice(-6)}
                    </strong>
                    <span>
                      {money(a.balance, a.currency as Currency)} · {a.count}{' '}
                      {a.count === 1 ? 'lançamento' : 'lançamentos'}
                    </span>
                  </Card>
                ))}
              </div>
              {!single && (
                <>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => review(data.archive.id, data.keep.id)}
                  >
                    <IconArrowsExchange aria-hidden />
                    Inverter contas
                  </Button>
                  <p>
                    Variação na soma dos saldos{' '}
                    <strong>{money(data.balanceDelta, data.keep.currency as Currency)}</strong>. O saldo
                    da conta mantida permanece igual.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {data.counts.map((c) => (
                      <Badge key={c.type} variant="secondary">
                        {labels[c.type.split('.')[0]!]} · {c.count}
                      </Badge>
                    ))}
                  </div>
                  <p>
                    Os vínculos serão transferidos. Nos dias com dois saldos históricos, prevalece o da
                    conta mantida.
                  </p>
                </>
              )}
              {data.blocks.map((b) => (
                <p key={b} role="alert" className="text-destructive">
                  {b}
                </p>
              ))}
              <h3 className="font-semibold">
                {data.pairs.length} {data.pairs.length === 1 ? 'par' : 'pares'} de lançamentos para
                conferir
              </h3>
              {data.pairs.length > 0 && (
                <p>Marque somente as cópias confirmadas. Os demais lançamentos permanecem ativos.</p>
              )}
              {data.pairs.map((p) => (
                <label
                  key={p.archive}
                  className="flex cursor-pointer items-start gap-3 rounded-xl border p-3"
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0"
                    checked={selected.includes(p.archive)}
                    onChange={(e) => {
                      setApproved(false);
                      setSelected(
                        e.target.checked
                          ? [...selected, p.archive]
                          : selected.filter((v) => v !== p.archive),
                      );
                    }}
                  />
                  <div className="grid min-w-0 flex-1 gap-1">
                    <strong className="break-words">
                      {p.description} · {money(p.amount, p.currency as Currency)}
                    </strong>
                    <span>{p.date.split('-').reverse().join('/')}</span>
                    <div className="grid gap-1 sm:grid-cols-2">
                      <span>Manter …{p.keepRef || p.keep.slice(-6)}</span>
                      <span>Arquivar …{p.archiveRef || p.archive.slice(-6)}</span>
                    </div>
                    {p.ambiguous && (
                      <span className="text-muted-foreground">
                        Há mais de dois registros semelhantes.
                      </span>
                    )}
                  </div>
                </label>
              ))}
              {Array.from(new Set(data.pairs.map((p) => p.currency))).map((c) => (
                <p key={c}>
                  Variação no extrato ({c}){' '}
                  <strong>
                    {money(
                      data.pairs
                        .filter((p) => p.currency === c && selected.includes(p.archive))
                        .reduce((sum, p) => sum - BigInt(p.amount), 0n),
                      c as Currency,
                    )}
                  </strong>
                </p>
              ))}
              {!data.blocks.length && (!single || selected.length > 0) && (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0"
                    checked={approved}
                    onChange={(e) => setApproved(e.target.checked)}
                  />
                  Conferi o extrato e confirmo o arquivamento {single ? '' : 'da conta indicada e '}de{' '}
                  {selected.length} {selected.length === 1 ? 'lançamento' : 'lançamentos'}.
                </label>
              )}
              {error && <p role="alert">{error.message}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={busy || (single && data.pairs.length > 0 && selected.length === 0)}
                  onClick={() => (single && !data.pairs.length ? preview.reset() : decide('separate'))}
                >
                  {single && !data.pairs.length ? 'Fechar' : 'Manter separados'}
                </Button>
                <Button
                  disabled={!approved || busy || Boolean(data.blocks.length)}
                  onClick={() => decide('merge')}
                >
                  Mesclar
                </Button>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}
