import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { HistoryReview } from '@/components/pluggy/HistoryReview';
import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney, usePrivacyMode, useSpaces } from '@upside/shared-hooks';
import type { TransactionKind } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Columns3, Plus, Search, Sparkles, Tag, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { tableFeatures, useTable } from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/use-mobile';
import { toast } from 'sonner';
import {
  CategoriesTagsModal,
  ImportModal,
  NewTransactionModal,
  RulesModal,
  TransferModal,
} from '../components/transactions/TransactionModals';
import { CategoryIcon } from '../components/ui/CategoryIconPicker';

import { InstitutionLogo } from '../components/ui/InstitutionLogo';
import { MoneyText } from '../components/ui/MoneyText';

const features = tableFeatures({});
const columns = ['date', 'description', 'accountId', 'categoryId', 'kind', 'notes', 'amountMinor'].map(
  (id) => ({ id, accessorKey: id }),
);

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
  const mobile = useIsMobile();
  const [historyOpen,setHistoryOpen]=useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [dateFrom, setFrom] = useState('');
  const [dateTo, setTo] = useState('');
  const [origin, setOrigin] = useState('');
  const [review, setReview] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => {
    setPages([]);
    setSelectedIds([]);
    setDetailId(null);
  }, [search, accountId, categoryId, kind, dateFrom, dateTo, origin, review, activeSpace?.id]);
  const confirm = useMutation(
    trpc.reconciliation.confirmReviewBatch.mutationOptions({
      onSuccess: () => {
        setSelectedIds([]);
        setPages([]);
        void queryClient.invalidateQueries();
        toast.success('Revisão concluída');
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const txQuery = useQuery(
    trpc.transactions.list.queryOptions({
      search: search || undefined,
      accountId: accountId || undefined,
      categoryId: categoryId || undefined,
      kind: (kind || undefined) as TransactionKind | undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      origin: (origin || undefined) as 'pluggy' | 'manual' | 'whatsapp' | 'import' | undefined,
      reviewStatus: (review || undefined) as 'pending_review' | 'confirmed' | 'provisional' | undefined,
      afterId: pages.at(-1),
      limit: 50,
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
  const items = useMemo(() => txQuery.data?.items ?? [], [txQuery.data]);
  const table = useTable({ features, columns, data: items, getRowId: (row) => row.id });
  const pendingIds = items
    .filter((t) => selectedIds.includes(t.id) && t.reviewStatus === 'pending_review')
    .map((t) => t.id);
  const next = txQuery.data?.nextCursor;
  const Detail = mobile ? Drawer : Sheet;
  const Content = mobile ? DrawerContent : SheetContent;
  const Title = mobile ? DrawerTitle : SheetTitle;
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
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Transações</h1>
            {activeSpace ? <Badge variant="accent">{activeSpace.name}</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            {txQuery.data?.totalCount ?? 0} lançamentos encontrados
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size={mobile ? 'sm' : 'default'} variant="outline">
                <Columns3 size={16} />
                Opções
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => setColumnsOpen((v) => !v)}>
                Colunas visíveis
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setCatTagsOpen(true)}>
                Categorias e tags
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setRulesOpen(true)}>Regras</DropdownMenuItem>
              {activeSpace?.role==='owner'&&<DropdownMenuItem onSelect={()=>setHistoryOpen(v=>!v)}>{historyOpen?'Ocultar revisão':'Revisar duplicatas'}</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setImportOpen(true)}>Importar CSV/OFX</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="secondary"
            size={mobile ? 'sm' : 'default'}
            onClick={() => setTransferOpen(true)}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Transferência
          </Button>
          <Button size={mobile ? 'sm' : 'default'} onClick={() => setNewTxOpen(true)}>
            <Plus className="h-4 w-4" />
            Lançar
          </Button>
        </div>
      </header>

      {historyOpen&&activeSpace?.role==='owner'&&<HistoryReview key={activeSpace.id} initiallyOpen/>}
      {columnsOpen ? (
        <Card className="p-5 flex flex-wrap items-center gap-4 py-3 text-xs">
          <span className="font-medium text-foreground">Colunas visíveis:</span>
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
                onChange={(e) => setVisibleCols((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
        </Card>
      ) : null}

      <Card className="grid grid-cols-2 items-end gap-3 p-3 lg:grid-cols-4 [&_select]:min-w-0">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--Upside-text-muted)]" />
          <input
            placeholder="Buscar"
            aria-label="Buscar descrição"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-border bg-muted py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-[var(--Upside-text-muted)] focus:outline-none"
          />
        </div>

        <Button
          variant="secondary"
          aria-expanded={filtersOpen}
          className="lg:hidden"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          Filtros{' '}
          {[accountId, categoryId, kind, dateFrom, dateTo, origin, review].filter(Boolean).length || ''}
        </Button>
        <div className={filtersOpen ? 'contents' : 'hidden lg:contents'}>
          <select
            aria-label="Conta"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="rounded-2xl border border-border bg-card px-3 py-2 text-sm text-foreground"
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
            className="rounded-2xl border border-border bg-card px-3 py-2 text-sm text-foreground"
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
            className="rounded-2xl border border-border bg-card px-3 py-2 text-sm text-foreground"
          >
            <option value="">Todos os tipos</option>
            <option value="expense">Despesas</option>
            <option value="income">Receitas</option>
            <option value="transfer">Transferências</option>
          </select>
          <FormInput
            type="date"
            label="De"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
          <FormInput
            type="date"
            label="Até"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
          <select
            className="self-end rounded-lg border bg-card p-2 text-sm"
            aria-label="Origem"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          >
            <option value="">Todas as origens</option>
            <option value="pluggy">Pluggy</option>
            <option value="manual">Manual</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="import">Arquivo</option>
          </select>
          <select
            className="self-end rounded-lg border bg-card p-2 text-sm"
            aria-label="Situação"
            value={review}
            onChange={(e) => setReview(e.target.value)}
          >
            <option value="">Todas as situações</option>
            <option value="pending_review">A revisar</option>
            <option value="confirmed">Confirmado</option>
            <option value="provisional">Provisório</option>
          </select>
        </div>
      </Card>

      {selectedIds.length > 0 ? (
        <Card className="p-5 flex flex-wrap items-center justify-between gap-3 border-[#FF6A1A]/40 bg-[#FF6A1A]/10 py-3">
          {pendingIds.length > 0 && (
            <Button
              disabled={confirm.isPending}
              onClick={() => confirm.mutate({ transactionIds: pendingIds })}
            >
              Confirmar revisão ({pendingIds.length})
            </Button>
          )}
          <span className="text-sm font-medium">{selectedIds.length} selecionadas</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkCategoryId}
              onChange={(e) => setBulkCategoryId(e.target.value)}
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground"
            >
              <option value="">Alterar categoria...</option>
              {(categoriesQuery.data ?? []).map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            {bulkCategoryId ? (
              <Button
                type="button"
                variant="default"
                onClick={() => bulkUpdate.mutate({ ids: selectedIds, categoryId: bulkCategoryId })}
              >
                Aplicar categoria
              </Button>
            ) : null}
            <Button
              type="button"
              variant="destructive"
              onClick={() => bulkUpdate.mutate({ ids: selectedIds, delete: true })}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Excluir selecionadas
            </Button>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="min-w-0 overflow-hidden p-0 lg:col-span-12">
          {txQuery.isPending ? (
            <p className="p-6">Carregando lançamentos…</p>
          ) : txQuery.isError ? (
            <Button variant="outline" onClick={() => void txQuery.refetch()}>
              Falha ao carregar. Tentar novamente
            </Button>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--Upside-text-muted)]">
              Nenhuma transação encontrada. Crie um lançamento ou importe um arquivo CSV/OFX.
            </div>
          ) : mobile ? (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                  <input
                    aria-label={'Selecionar ' + item.description}
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onChange={() => toggleSelected(item.id)}
                  />
                  <button
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-sm"
                    onClick={() => openDetail(item)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{item.description}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.date.split('-').reverse().join('/')} · {item.accountName}
                      </span>
                      {item.reviewStatus !== 'confirmed' && (
                        <Badge variant="warning">
                          {item.reviewStatus === 'provisional' ? 'Provisório' : 'A revisar'}
                        </Badge>
                      )}
                    </span>
                    <MoneyText
                      minorAmount={item.amountMinor}
                      currency={item.currency}
                      hidden={privacyMode}
                      transaction
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Table className="w-full text-left text-sm">
              <TableHeader className="border-b border-border text-xs text-[var(--Upside-text-muted)]">
                <TableRow>
                  <TableHead className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === items.length && items.length > 0}
                      onChange={(e) => setSelectedIds(e.target.checked ? items.map((t) => t.id) : [])}
                    />
                  </TableHead>
                  {visibleCols.date ? <TableHead className="px-3 py-3">Data</TableHead> : null}
                  <TableHead className="px-3 py-3">Descrição</TableHead>
                  {visibleCols.account ? <TableHead className="px-3 py-3">Conta</TableHead> : null}
                  {visibleCols.category ? <TableHead className="px-3 py-3">Categoria</TableHead> : null}
                  {visibleCols.kind ? <TableHead className="px-3 py-3">Tipo</TableHead> : null}
                  {visibleCols.notes ? <TableHead className="px-3 py-3">Notas</TableHead> : null}
                  <TableHead className="px-4 py-3 text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-white/[0.06]">
                {table.getRowModel().rows.map(({ original: item }) => (
                  <TableRow
                    key={item.id}
                    onClick={() => openDetail(item)}
                    className={`cursor-pointer transition hover:bg-muted ${
                      detailId === item.id ? 'bg-muted' : ''
                    }`}
                  >
                    <TableCell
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
                    </TableCell>
                    {visibleCols.date ? (
                      <TableCell className="whitespace-nowrap px-3 py-3 text-xs text-[var(--Upside-text-secondary)]">
                        {item.date}
                      </TableCell>
                    ) : null}
                    <TableCell className="px-3 py-3">
                      <button className="font-medium hover:underline" onClick={() => openDetail(item)}>
                        {item.description}
                      </button>
                      <div className="mt-1 flex gap-1">
                        <Badge>
                          {item.origin === 'pluggy'
                            ? 'Pluggy'
                            : item.origin === 'whatsapp'
                              ? 'WhatsApp'
                              : item.origin === 'import'
                                ? 'Arquivo'
                                : 'Manual'}
                        </Badge>
                        {item.reviewStatus !== 'confirmed' && (
                          <Badge variant="warning">
                            {item.reviewStatus === 'provisional' ? 'Provisório' : 'A revisar'}
                          </Badge>
                        )}
                      </div>
                      {item.tags.length > 0 ? (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {item.tags.map((t) => (
                            <span
                              key={t.id}
                              className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-[var(--Upside-text-secondary)]"
                            >
                              #{t.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </TableCell>
                    {visibleCols.account ? (
                      <TableCell className="px-3 py-3 text-xs text-[var(--text-secondary)]">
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
                      </TableCell>
                    ) : null}
                    {visibleCols.category ? (
                      <TableCell className="px-3 py-3 text-xs" onClick={(e) => e.stopPropagation()}>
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
                      </TableCell>
                    ) : null}
                    {visibleCols.kind ? (
                      <TableCell className="px-3 py-3 text-xs text-[var(--text-muted)]">
                        {item.kind}
                      </TableCell>
                    ) : null}
                    {visibleCols.notes ? (
                      <TableCell className="max-w-[160px] truncate px-3 py-3 text-xs text-[var(--text-muted)]">
                        {item.notes ?? '—'}
                      </TableCell>
                    ) : null}
                    <TableCell className="whitespace-nowrap px-4 py-3 text-right">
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
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <div className="flex items-center justify-end gap-3 lg:col-span-12">
          <Button
            variant="outline"
            disabled={!pages.length}
            onClick={() => {
              setPages((p) => p.slice(0, -1));
              setSelectedIds([]);
            }}
          >
            Anterior
          </Button>
          <span className="text-sm">Página {pages.length + 1}</span>
          <Button
            variant="outline"
            disabled={!next}
            onClick={() => {
              if (next) setPages((p) => [...p, next]);
              setSelectedIds([]);
            }}
          >
            Próxima
          </Button>
        </div>
        {detailItem ? (
          <Detail
            open
            onOpenChange={(open) => {
              if (!open) setDetailId(null);
            }}
          >
            <Content aria-describedby={undefined} className="space-y-4 overflow-y-auto p-6">
              <Title>Detalhes do lançamento</Title>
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
                <FormInput
                  label="Descrição"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  required
                />
                <FormInput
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
                    className="w-full rounded-2xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  >
                    <option value="">Sem categoria</option>
                    {(categoriesQuery.data ?? []).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>
                <FormInput
                  label="Notas"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />

                <div className="flex items-center justify-between pt-2">
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={async () => {
                      await deleteTx.mutateAsync({ id: detailItem.id });
                      setDetailId(null);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Excluir
                  </Button>
                  <Button type="submit" variant="default" disabled={updateTx.isPending}>
                    {updateTx.isPending ? 'Salvando...' : 'Salvar'}
                  </Button>
                </div>
              </form>
            </Content>
          </Detail>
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
