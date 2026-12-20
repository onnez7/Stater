import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney, usePrivacyMode, useSpaces } from '@upside/shared-hooks';
import type { TransactionKind } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Columns3,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  CategoriesTagsModal,
  ImportModal,
  NewTransactionModal,
  RulesModal,
  TransferModal,
} from '../components/transactions/TransactionModals';
import { CategoryIcon } from '../components/ui/CategoryIconPicker';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../components/ui/Glass';
import { InstitutionLogo } from '../components/ui/InstitutionLogo';
import { MoneyText } from '../components/ui/MoneyText';

export function TransactionsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { activeSpace } = useSpaces();
  const { privacyMode } = usePrivacyMode();
  const formatMoney = useFormatMoney();

  const [search, setSearch] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [kind, setKind] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState('');

  const [newTxOpen, setNewTxOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [catTagsOpen, setCatTagsOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    date: true,
    account: true,
    category: true,
    kind: false,
    notes: false,
  });

  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const categoriesQuery = useQuery(trpc.categories.list.queryOptions());
  const txQuery = useQuery(
    trpc.transactions.list.queryOptions({
      search: search || undefined,
      accountId: accountId || undefined,
      categoryId: categoryId || undefined,
      kind: (kind || undefined) as TransactionKind | undefined,
      limit: 100,
      offset: 0,
    }),
  );

  const bulkUpdate = useMutation(
    trpc.transactions.bulkUpdate.mutationOptions({
      onSuccess: () => {
        setSelectedIds([]);
        void queryClient.invalidateQueries();
      },
    }),
  );
  const updateTx = useMutation(
    trpc.transactions.update.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteTx = useMutation(
    trpc.transactions.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const removeDuplicates = useMutation(
    trpc.transactions.removeDuplicates.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const [dedupMessage, setDedupMessage] = useState<string | null>(null);

  const items = txQuery.data?.items ?? [];
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailItem = items.find((t) => t.id === detailId) ?? null;

  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editNotes, setEditNotes] = useState('');

  function openDetail(item: (typeof items)[number]) {
    setDetailId(item.id);
    setEditDesc(item.description);
    setEditAmount((Math.abs(Number(item.amountMinor)) / 100).toString());
    setEditCatId(item.categoryId ?? '');
    setEditNotes(item.notes ?? '');
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Transações</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            {txQuery.data?.totalCount ?? 0} lançamentos encontrados
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton onClick={() => setColumnsOpen((v) => !v)}>
            <Columns3 className="h-3.5 w-3.5" />
            Colunas
          </GlassButton>
          <GlassButton onClick={() => setCatTagsOpen(true)}>
            <Tag className="h-3.5 w-3.5" />
            Categorias & Tags
          </GlassButton>
          <GlassButton onClick={() => setRulesOpen(true)}>
            <Sparkles className="h-3.5 w-3.5 text-[#FF6A1A]" />
            Regras
          </GlassButton>
          <GlassButton
            onClick={async () => {
              const res = await removeDuplicates.mutateAsync();
              setDedupMessage(
                res.removedCount > 0
                  ? `${res.removedCount} transação(ões) duplicada(s) removida(s).`
                  : 'Nenhuma transação duplicada encontrada.',
              );
            }}
            disabled={removeDuplicates.isPending}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {removeDuplicates.isPending ? 'Limpando...' : 'Limpar duplicatas'}
          </GlassButton>
          <GlassButton onClick={() => setImportOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Importar CSV/OFX
          </GlassButton>
          <GlassButton onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Transferência
          </GlassButton>
          <GlassButton variant="primary" onClick={() => setNewTxOpen(true)}>
            <Plus className="h-4 w-4" />
            Lançar
          </GlassButton>
        </div>
      </header>

      {dedupMessage ? (
        <GlassCard className="flex items-center justify-between border-[#2BD97C]/30 bg-[#2BD97C]/10 py-2.5 text-xs text-[#2BD97C]">
          <span>{dedupMessage}</span>
          <button type="button" onClick={() => setDedupMessage(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </GlassCard>
      ) : null}

      {columnsOpen ? (
        <GlassCard className="flex flex-wrap items-center gap-4 py-3 text-xs">
          <span className="font-medium text-white">Colunas visíveis:</span>
          {(
            [
              ['date', 'Data'],
              ['account', 'Conta'],
              ['category', 'Categoria (edição inline)'],
              ['kind', 'Tipo'],
              ['notes', 'Notas'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={visibleCols[key]}
                onChange={(e) =>
                  setVisibleCols((prev) => ({ ...prev, [key]: e.target.checked }))
                }
              />
              {label}
            </label>
          ))}
        </GlassCard>
      ) : null}

      <GlassCard className="grid gap-3 sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--Upside-text-muted)]" />
          <input
            placeholder="Buscar descrição..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.05] py-2 pl-9 pr-3 text-sm text-white placeholder:text-[var(--Upside-text-muted)] focus:outline-none"
          />
        </div>

        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
        >
          <option value="">Todas as contas</option>
          {(accountsQuery.data ?? []).map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name}
            </option>
          ))}
        </select>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
        >
          <option value="">Todas as categorias</option>
          {(categoriesQuery.data ?? []).map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <select
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
        >
          <option value="">Todos os tipos</option>
          <option value="expense">Despesas</option>
          <option value="income">Receitas</option>
          <option value="transfer">Transferências</option>
        </select>
      </GlassCard>

      {selectedIds.length > 0 ? (
        <GlassCard className="flex flex-wrap items-center justify-between gap-3 border-[#FF6A1A]/40 bg-[#FF6A1A]/10 py-3">
          <span className="text-sm font-medium">{selectedIds.length} selecionadas</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkCategoryId}
              onChange={(e) => setBulkCategoryId(e.target.value)}
              className="rounded-full border border-white/10 bg-[#1B1B20] px-3 py-1.5 text-xs text-white"
            >
              <option value="">Alterar categoria...</option>
              {(categoriesQuery.data ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            {bulkCategoryId ? (
              <GlassButton
                type="button"
                variant="primary"
                onClick={() =>
                  bulkUpdate.mutate({ ids: selectedIds, categoryId: bulkCategoryId })
                }
              >
                Aplicar categoria
              </GlassButton>
            ) : null}
            <GlassButton
              type="button"
              variant="danger"
              onClick={() => bulkUpdate.mutate({ ids: selectedIds, delete: true })}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir selecionadas
            </GlassButton>
          </div>
        </GlassCard>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <GlassCard className={`overflow-x-auto p-0 ${detailItem ? 'lg:col-span-8' : 'lg:col-span-12'}`}>
          {items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--Upside-text-muted)]">
              Nenhuma transação encontrada. Crie um lançamento ou importe um arquivo CSV/OFX.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] text-xs text-[var(--Upside-text-muted)]">
                <tr>
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === items.length && items.length > 0}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? items.map((t) => t.id) : [])
                      }
                    />
                  </th>
                  {visibleCols.date ? <th className="px-3 py-3">Data</th> : null}
                  <th className="px-3 py-3">Descrição</th>
                  {visibleCols.account ? <th className="px-3 py-3">Conta</th> : null}
                  {visibleCols.category ? <th className="px-3 py-3">Categoria</th> : null}
                  {visibleCols.kind ? <th className="px-3 py-3">Tipo</th> : null}
                  {visibleCols.notes ? <th className="px-3 py-3">Notas</th> : null}
                  <th className="px-4 py-3 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => openDetail(item)}
                    className={`cursor-pointer transition hover:bg-white/[0.04] ${
                      detailId === item.id ? 'bg-white/[0.06]' : ''
                    }`}
                  >
                    <td
                      className="px-4 py-3"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelected(item.id);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => {}}
                      />
                    </td>
                    {visibleCols.date ? (
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--Upside-text-secondary)]">
                        {item.date}
                      </td>
                    ) : null}
                    <td className="px-3 py-3">
                      <div className="font-medium">{item.description}</div>
                      {item.tags.length > 0 ? (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {item.tags.map((t) => (
                            <span
                              key={t.id}
                              className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-[var(--Upside-text-secondary)]"
                            >
                              #{t.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </td>
                    {visibleCols.account ? (
                      <td className="px-3 py-3 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-2">
                          <InstitutionLogo
                            name={item.accountName}
                            logoUrl={item.accountLogoUrl}
                            color={item.accountColor}
                            size="sm"
                            className="h-6 w-6 rounded-[7px]"
                          />
                          <span className="truncate">{item.accountName}</span>
                        </span>
                      </td>
                    ) : null}
                    {visibleCols.category ? (
                      <td className="px-3 py-3 text-xs" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1.5">
                          {item.categoryIcon ? (
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px]"
                              style={{
                                backgroundColor: `${item.categoryIconColor || item.categoryColor || '#2A2A2A'}22`,
                              }}
                            >
                              <CategoryIcon
                                name={item.categoryIcon}
                                color={item.categoryIconColor || item.categoryColor || undefined}
                                size={13}
                              />
                            </span>
                          ) : null}
                          <select
                            value={item.categoryId ?? ''}
                            onChange={(e) =>
                              updateTx.mutate({
                                id: item.id,
                                categoryId: e.target.value || null,
                              })
                            }
                            className="max-w-[155px] cursor-pointer rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--action-primary)] focus:outline-none"
                          >
                            <option value="">Sem categoria</option>
                            {(categoriesQuery.data ?? []).map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                    ) : null}
                    {visibleCols.kind ? (
                      <td className="px-3 py-3 text-xs text-[var(--text-muted)]">
                        {item.kind}
                      </td>
                    ) : null}
                    {visibleCols.notes ? (
                      <td className="max-w-[160px] truncate px-3 py-3 text-xs text-[var(--text-muted)]">
                        {item.notes ?? '—'}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {item.kind === 'transfer' ? (
                        <MoneyText
                          minorAmount={item.amountMinor}
                          currency={item.currency}
                          hidden={privacyMode}
                          className="font-medium text-[var(--text-secondary)]"
                        />
                      ) : (
                        <MoneyText
                          minorAmount={item.amountMinor}
                          currency={item.currency}
                          hidden={privacyMode}
                          transaction
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </GlassCard>

        {detailItem ? (
          <GlassCard className="space-y-4 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Detalhes do lançamento</h2>
              <button
                type="button"
                onClick={() => setDetailId(null)}
                className="cursor-pointer rounded-full bg-white/[0.06] p-1.5 text-[var(--Upside-text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const numeric = Number.parseFloat(editAmount.replace(',', '.')) || 0;
                await updateTx.mutateAsync({
                  id: detailItem.id,
                  description: editDesc,
                  amountMinor: toMinorUnits(Math.abs(numeric), detailItem.currency),
                  categoryId: editCatId || null,
                  notes: editNotes || null,
                });
              }}
              className="space-y-3"
            >
              <GlassInput
                label="Descrição"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                required
              />
              <GlassInput
                label={`Valor (${detailItem.currency})`}
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                required
              />
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--Upside-text-secondary)]">Categoria</span>
                <select
                  value={editCatId}
                  onChange={(e) => setEditCatId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
                >
                  <option value="">Sem categoria</option>
                  {(categoriesQuery.data ?? []).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>
              <GlassInput
                label="Notas"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />

              <div className="flex items-center justify-between pt-2">
                <GlassButton
                  type="button"
                  variant="danger"
                  onClick={async () => {
                    await deleteTx.mutateAsync({ id: detailItem.id });
                    setDetailId(null);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={updateTx.isPending}>
                  {updateTx.isPending ? 'Salvando...' : 'Salvar'}
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        ) : null}
      </div>

      <NewTransactionModal open={newTxOpen} onClose={() => setNewTxOpen(false)} />
      <TransferModal open={transferOpen} onClose={() => setTransferOpen(false)} />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <CategoriesTagsModal open={catTagsOpen} onClose={() => setCatTagsOpen(false)} />
    </div>
  );
}
