import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import { spaceAccentPresets } from '@upside/ui-tokens';
import type {
  CategoryKind,
  CsvColumnMapping,
  Currency,
  ImportFormat,
  RuleOperator,
  TransactionKind,
} from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { CategoryIcon, CategoryIconPicker } from '../ui/CategoryIconPicker';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../ui/Glass';

export function NewTransactionModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const categoriesQuery = useQuery(trpc.categories.list.queryOptions());
  const tagsQuery = useQuery(trpc.tags.list.queryOptions());

  const createTx = useMutation(
    trpc.transactions.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const tags = tagsQuery.data ?? [];

  const [accountId, setAccountId] = useState('');
  const [kind, setKind] = useState<TransactionKind>('expense');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  if (!open) return null;

  const targetAccountId = accountId || accounts[0]?.id || '';
  const selectedAccount = accounts.find((a) => a.id === targetAccountId);
  const currency: Currency = selectedAccount?.currency ?? 'BRL';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetAccountId) return;
    const numeric = Number.parseFloat(amount.replace(',', '.')) || 0;
    await createTx.mutateAsync({
      accountId: targetAccountId,
      kind,
      date,
      description,
      amountMinor: toMinorUnits(Math.abs(numeric), currency),
      categoryId: categoryId || null,
      tagIds: selectedTags,
      notes: notes || null,
    });
    setDescription('');
    setAmount('');
    setCategoryId('');
    setSelectedTags([]);
    setNotes('');
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <GlassCard large className="w-full max-w-md bg-[#131317]/95">
        <h2 className="text-lg font-semibold">Novo lançamento</h2>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`cursor-pointer rounded-full py-2 text-xs font-semibold transition ${
                  kind === k
                    ? k === 'expense'
                      ? 'bg-[#FF6A1A] text-white'
                      : 'bg-[#2BD97C] text-black'
                    : 'bg-white/[0.06] text-[var(--Upside-text-secondary)]'
                }`}
              >
                {k === 'expense' ? 'Despesa' : 'Receita'}
              </button>
            ))}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--Upside-text-secondary)]">Conta</span>
            <select
              value={targetAccountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currency})
                </option>
              ))}
            </select>
          </label>

          <GlassInput
            label="Descrição"
            placeholder="Ex.: Uber, Mercado, Salário"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label={`Valor (${currency})`}
              placeholder="45,90"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <GlassInput
              label="Data"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--Upside-text-secondary)]">
              Categoria (deixe vazio para aplicar regras automáticas)
            </span>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
            >
              <option value="">Automática / Sem categoria</option>
              {categories
                .filter((c) => c.kind === kind)
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
            </select>
          </label>

          {tags.length > 0 ? (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--Upside-text-secondary)]">
                Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => {
                  const active = selectedTags.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSelectedTags((prev) =>
                          active ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                        )
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs transition ${
                        active
                          ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-white'
                          : 'border-white/10 bg-white/[0.04] text-[var(--Upside-text-secondary)]'
                      }`}
                    >
                      #{t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <GlassInput
            label="Notas (opcional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </GlassButton>
            <GlassButton type="submit" variant="primary" disabled={createTx.isPending}>
              {createTx.isPending ? 'Salvando...' : 'Salvar lançamento'}
            </GlassButton>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}

export function TransferModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const createTransfer = useMutation(
    trpc.transactions.createTransfer.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const accounts = accountsQuery.data ?? [];
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [destAmount, setDestAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('Transferência entre contas');

  if (!open) return null;

  const srcId = fromId || accounts[0]?.id || '';
  const dstId = toId || accounts[1]?.id || accounts[0]?.id || '';
  const srcAcc = accounts.find((a) => a.id === srcId);
  const dstAcc = accounts.find((a) => a.id === dstId);
  const differentCurrency = srcAcc && dstAcc && srcAcc.currency !== dstAcc.currency;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!srcAcc || !dstAcc || srcAcc.id === dstAcc.id) return;
    const srcNum = Number.parseFloat(amount.replace(',', '.')) || 0;
    const dstNum = Number.parseFloat(destAmount.replace(',', '.'));
    await createTransfer.mutateAsync({
      fromAccountId: srcAcc.id,
      toAccountId: dstAcc.id,
      amountMinor: toMinorUnits(Math.abs(srcNum), srcAcc.currency),
      destinationAmountMinor:
        differentCurrency && dstNum > 0
          ? toMinorUnits(dstNum, dstAcc.currency)
          : undefined,
      date,
      description,
    });
    setAmount('');
    setDestAmount('');
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <GlassCard large className="w-full max-w-md bg-[#131317]/95">
        <h2 className="text-lg font-semibold">Transferência entre contas</h2>
        <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
          Ideal para pagamento de fatura ou envio para conta no exterior (não conta como gasto).
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Origem</span>
              <select
                value={srcId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Destino</span>
              <select
                value={dstId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <GlassInput
              label={`Valor enviado (${srcAcc?.currency ?? 'BRL'})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <GlassInput
              label="Data"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          {differentCurrency ? (
            <GlassInput
              label={`Valor recebido em ${dstAcc?.currency} (opcional: usa câmbio se vazio)`}
              value={destAmount}
              onChange={(e) => setDestAmount(e.target.value)}
            />
          ) : null}

          <GlassInput
            label="Descrição"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </GlassButton>
            <GlassButton type="submit" variant="primary" disabled={createTransfer.isPending}>
              {createTransfer.isPending ? 'Transferindo...' : 'Confirmar transferência'}
            </GlassButton>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}

export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const previewMut = useMutation(trpc.transactions.previewImport.mutationOptions());
  const commitMut = useMutation(
    trpc.transactions.commitImport.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const accounts = accountsQuery.data ?? [];
  const [accountId, setAccountId] = useState('');
  const [format, setFormat] = useState<ImportFormat>('csv');
  const [content, setContent] = useState('');
  const [mapping, setMapping] = useState<CsvColumnMapping | undefined>(undefined);

  if (!open) return null;

  const targetAccountId = accountId || accounts[0]?.id || '';
  const selectedAcc = accounts.find((a) => a.id === targetAccountId);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setContent(text);
    if (file.name.toLowerCase().endsWith('.ofx')) setFormat('ofx');
    else setFormat('csv');
    setMapping(undefined);
  }

  async function handlePreview() {
    if (!targetAccountId || !content.trim()) return;
    const res = await previewMut.mutateAsync({
      accountId: targetAccountId,
      format,
      content,
      mapping,
    });
    if (res.suggestedMapping && !mapping) {
      setMapping(res.suggestedMapping);
    }
  }

  async function handleCommit() {
    if (!targetAccountId || !content.trim()) return;
    await commitMut.mutateAsync({
      accountId: targetAccountId,
      format,
      content,
      mapping,
      skipDuplicates: true,
    });
    setContent('');
    previewMut.reset();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <GlassCard large className="max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-[#131317]/95">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Importar extrato (CSV / OFX)</h2>
          <StatusPill tone="accent">Deduplicação automática</StatusPill>
        </div>

        <div className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Conta destino</span>
              <select
                value={targetAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Formato</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as ImportFormat)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                <option value="csv">CSV</option>
                <option value="ofx">OFX (banco brasileiro)</option>
              </select>
            </label>
          </div>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] px-4 py-4 text-xs text-[var(--Upside-text-secondary)] hover:bg-white/[0.06]">
            <Upload className="h-4 w-4 text-[#FF6A1A]" />
            Selecionar arquivo .csv ou .ofx
            <input type="file" accept=".csv,.ofx,.txt" onChange={handleFileChange} className="hidden" />
          </label>

          <textarea
            rows={5}
            placeholder="Ou cole o conteúdo CSV / OFX aqui..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-white/[0.04] p-3 font-mono text-xs text-white placeholder:text-[var(--Upside-text-muted)] focus:outline-none"
          />

          {previewMut.data && format === 'csv' && previewMut.data.headers.length > 0 && mapping ? (
            <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--Upside-text-muted)]">Coluna Data</span>
                <select
                  value={mapping.dateColumn}
                  onChange={(e) => setMapping({ ...mapping, dateColumn: e.target.value })}
                  className="w-full rounded-xl bg-[#1B1B20] px-2 py-1.5 text-white"
                >
                  {previewMut.data.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--Upside-text-muted)]">Coluna Descrição</span>
                <select
                  value={mapping.descriptionColumn}
                  onChange={(e) => setMapping({ ...mapping, descriptionColumn: e.target.value })}
                  className="w-full rounded-xl bg-[#1B1B20] px-2 py-1.5 text-white"
                >
                  {previewMut.data.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--Upside-text-muted)]">Coluna Valor</span>
                <select
                  value={mapping.amountColumn}
                  onChange={(e) => setMapping({ ...mapping, amountColumn: e.target.value })}
                  className="w-full rounded-xl bg-[#1B1B20] px-2 py-1.5 text-white"
                >
                  {previewMut.data.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          {previewMut.error ? (
            <p className="text-xs text-[#FF5468]">{previewMut.error.message}</p>
          ) : null}

          {previewMut.data ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 text-xs">
                <StatusPill tone="success">{previewMut.data.newCount} novas</StatusPill>
                <StatusPill tone="warning">
                  {previewMut.data.duplicateCount} duplicadas ignoradas
                </StatusPill>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-2xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-white/[0.04] text-[var(--Upside-text-muted)]">
                    <tr>
                      <th className="px-3 py-2">Data</th>
                      <th className="px-3 py-2">Descrição</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {previewMut.data.rows.slice(0, 30).map((row) => (
                      <tr key={row.externalId} className={row.isDuplicate ? 'opacity-45' : ''}>
                        <td className="px-3 py-1.5">{row.date}</td>
                        <td className="px-3 py-1.5">{row.description}</td>
                        <td className="tabular-nums px-3 py-1.5 text-right">
                          {formatMoney(row.amountMinor, selectedAcc?.currency ?? 'BRL')}
                        </td>
                        <td className="px-3 py-1.5">
                          {row.isDuplicate ? 'Duplicada' : 'Nova'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={onClose}>
              Fechar
            </GlassButton>
            <GlassButton
              type="button"
              variant="secondary"
              onClick={handlePreview}
              disabled={previewMut.isPending || !content.trim()}
            >
              {previewMut.isPending ? 'Analisando...' : 'Pré-visualizar'}
            </GlassButton>
            {previewMut.data && previewMut.data.newCount > 0 ? (
              <GlassButton
                type="button"
                variant="primary"
                onClick={handleCommit}
                disabled={commitMut.isPending}
              >
                {commitMut.isPending
                  ? 'Importando...'
                  : `Importar ${previewMut.data.newCount} lançamentos`}
              </GlassButton>
            ) : null}
          </div>
        </div>
      </GlassCard>
    </div>
  );
}

export function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const rulesQuery = useQuery({ ...trpc.rules.list.queryOptions(), enabled: open });
  const categoriesQuery = useQuery({ ...trpc.categories.list.queryOptions(), enabled: open });

  const createRule = useMutation(
    trpc.rules.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteRule = useMutation(
    trpc.rules.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const applyRule = useMutation(
    trpc.rules.applyToExisting.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [name, setName] = useState('');
  const [operator, setOperator] = useState<RuleOperator>('contains');
  const [value, setValue] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [merchantName, setMerchantName] = useState('');

  const previewQuery = useQuery({
    ...trpc.rules.testPreview.queryOptions({
      conditions: [{ field: 'description', operator, value: value || '__none__' }],
    }),
    enabled: open && value.trim().length >= 2,
  });

  if (!open) return null;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    await createRule.mutateAsync({
      name,
      priority: 100,
      enabled: true,
      conditions: [{ field: 'description', operator, value }],
      actions: {
        categoryId: categoryId || null,
        merchantName: merchantName || null,
      },
    });
    setName('');
    setValue('');
    setMerchantName('');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <GlassCard large className="max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-[#131317]/95">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Regras automáticas</h2>
          <GlassButton type="button" variant="ghost" onClick={onClose}>
            Fechar
          </GlassButton>
        </div>

        <form
          onSubmit={handleCreate}
          className="mt-4 space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <GlassInput
              label="Nome da regra"
              placeholder="Ex.: Uber → Transporte"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Condição (descrição)</span>
              <div className="flex gap-2">
                <select
                  value={operator}
                  onChange={(e) => setOperator(e.target.value as RuleOperator)}
                  className="rounded-2xl border border-white/10 bg-[#1B1B20] px-2.5 py-2 text-xs text-white"
                >
                  <option value="contains">Contém</option>
                  <option value="starts_with">Começa com</option>
                  <option value="equals">Igual a</option>
                  <option value="regex">Regex</option>
                </select>
                <input
                  placeholder="UBER"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-white"
                  required
                />
              </div>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs text-[var(--Upside-text-secondary)]">Aplicar categoria</span>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
              >
                <option value="">Sem alteração</option>
                {(categoriesQuery.data ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
            <GlassInput
              label="Nome do estabelecimento (opcional)"
              placeholder="Uber"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--Upside-text-muted)]">
              {value.trim().length >= 2 && previewQuery.data
                ? `Prévia: ${previewQuery.data.matchCount} transações recentes combinam`
                : 'Digite um texto para pré-visualizar correspondências'}
            </span>
            <GlassButton type="submit" variant="primary" disabled={createRule.isPending}>
              <Plus className="h-4 w-4" />
              Criar regra
            </GlassButton>
          </div>
        </form>

        <div className="mt-4 space-y-2">
          {(rulesQuery.data ?? []).map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs"
            >
              <div>
                <div className="text-sm font-semibold text-white">{r.name}</div>
                <div className="text-[var(--Upside-text-muted)]">
                  {r.conditions.map((c) => `${c.field} ${c.operator} "${c.value}"`).join(' E ')} ·{' '}
                  {r.matchCount} aplicações
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <GlassButton
                  type="button"
                  onClick={() => applyRule.mutate({ id: r.id })}
                  title="Aplicar às transações existentes"
                >
                  <Play className="h-3.5 w-3.5 text-[#FF6A1A]" />
                  Aplicar
                </GlassButton>
                <GlassButton
                  type="button"
                  variant="danger"
                  onClick={() => deleteRule.mutate({ id: r.id })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </GlassButton>
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}

export function CategoriesTagsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const categoriesQuery = useQuery({ ...trpc.categories.list.queryOptions(), enabled: open });
  const tagsQuery = useQuery({ ...trpc.tags.list.queryOptions(), enabled: open });

  const createCat = useMutation(
    trpc.categories.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const updateCat = useMutation(
    trpc.categories.update.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteCat = useMutation(
    trpc.categories.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const createTag = useMutation(
    trpc.tags.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteTag = useMutation(
    trpc.tags.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>('expense');
  const [catIcon, setCatIcon] = useState('IconTag');
  const [catIconColor, setCatIconColor] = useState<string>(spaceAccentPresets[0].hex);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [tagName, setTagName] = useState('');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <GlassCard large className="max-h-[90vh] w-full max-w-3xl overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Categorias & Tags</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Escolha o ícone Tabler e a cor de cada categoria.
            </p>
          </div>
          <GlassButton type="button" variant="ghost" onClick={onClose}>
            Fechar
          </GlassButton>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">
              {editingCatId ? 'Editar categoria' : 'Nova categoria'}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!catName.trim()) return;
                if (editingCatId) {
                  await updateCat.mutateAsync({
                    id: editingCatId,
                    name: catName.trim(),
                    icon: catIcon,
                    iconColor: catIconColor,
                    color: catIconColor,
                  });
                  setEditingCatId(null);
                } else {
                  await createCat.mutateAsync({
                    name: catName.trim(),
                    kind: catKind,
                    icon: catIcon,
                    iconColor: catIconColor,
                    color: catIconColor,
                  });
                }
                setCatName('');
              }}
              className="space-y-2.5"
            >
              <div className="flex gap-2">
                <input
                  placeholder="Nome da categoria"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
                />
                {!editingCatId ? (
                  <select
                    value={catKind}
                    onChange={(e) => setCatKind(e.target.value as CategoryKind)}
                    className="rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="expense">Despesa</option>
                    <option value="income">Receita</option>
                  </select>
                ) : null}
              </div>

              <CategoryIconPicker
                icon={catIcon}
                iconColor={catIconColor}
                onChangeIcon={setCatIcon}
                onChangeColor={setCatIconColor}
              />

              <div className="flex justify-end gap-2">
                {editingCatId ? (
                  <GlassButton
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEditingCatId(null);
                      setCatName('');
                    }}
                  >
                    Cancelar edição
                  </GlassButton>
                ) : null}
                <GlassButton type="submit" variant="primary">
                  {editingCatId ? 'Salvar categoria' : 'Adicionar categoria'}
                </GlassButton>
              </div>
            </form>

            <div className="max-h-56 space-y-1.5 overflow-y-auto pt-1">
              {(categoriesQuery.data ?? []).map((cat) => {
                const icColor = cat.iconColor || cat.color;
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-[8px]"
                        style={{ backgroundColor: `${icColor}20` }}
                      >
                        <CategoryIcon name={cat.icon} color={icColor} size={15} />
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">{cat.name}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setCatName(cat.name);
                          setCatIcon(cat.icon || 'IconTag');
                          setCatIconColor(icColor);
                        }}
                        className="cursor-pointer text-[var(--text-accent)] hover:underline"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCat.mutate({ id: cat.id })}
                        className="cursor-pointer text-[var(--status-error)] hover:underline"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Tags</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!tagName.trim()) return;
                await createTag.mutateAsync({ name: tagName, color: spaceAccentPresets[1].hex });
                setTagName('');
              }}
              className="flex gap-2"
            >
              <input
                placeholder="Nova tag (ex.: Viagem)"
                value={tagName}
                onChange={(e) => setTagName(e.target.value)}
                className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
              <GlassButton type="submit" variant="primary">
                +
              </GlassButton>
            </form>
            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {(tagsQuery.data ?? []).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-xs"
                >
                  <span className="font-medium text-[var(--text-primary)]">#{t.name}</span>
                  <button
                    type="button"
                    onClick={() => deleteTag.mutate({ id: t.id })}
                    className="cursor-pointer text-[var(--status-error)] hover:underline"
                  >
                    Remover
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
