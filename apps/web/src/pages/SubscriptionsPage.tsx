import { BrandHeroCard } from '@/components/ui/BrandHeroCard';
import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@upside/api-client';
import {
  SERVICE_CATEGORY_LABELS,
  type ServiceCatalogCategory,
} from '@upside/catalog';
import { applyIofMinor, toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type {
  Currency,
  SubscriptionCycle,
  SubscriptionStatus,
} from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpDown,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCircle2,
  Folder,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';


const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
  weekly: 'Semanal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual',
};

const STATUS_META: Record<
  SubscriptionStatus,
  { label: string; sublabel: string; tone: 'neutral' | 'accent' | 'success' | 'warning' }
> = {
  active: { label: 'Ativa', sublabel: 'Cobrança ativa', tone: 'success' },
  trial: { label: 'Em teste', sublabel: 'Período grátis', tone: 'accent' },
  paused: { label: 'Pausada', sublabel: 'Pausada', tone: 'warning' },
  cancelled: { label: 'Cancelada', sublabel: 'Encerrada', tone: 'neutral' },
};

type ActiveTab = 'active' | 'trial' | 'cancelled' | 'insights';
type SortMode = 'next_renewal' | 'amount_desc' | 'name';

function formatRelativeRenewal(days: number, nextDate: string): string {
  if (days < 0) return `Atrasada (${Math.abs(days)}d)`;
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  if (days <= 30) return `Em ${days} dias`;
  return nextDate.split('-').reverse().join('/');
}

function ServiceLogoAvatar({
  name,
  logoUrl,
  brandColor,
  size = 'md',
}: {
  name: string;
  logoUrl?: string | null;
  brandColor: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dims =
    size === 'lg'
      ? 'h-16 w-16 rounded-2xl text-xl'
      : size === 'sm'
        ? 'h-9 w-9 rounded-xl text-xs'
        : 'h-11 w-11 rounded-2xl text-sm';

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} flex shrink-0 items-center justify-center overflow-hidden border border-border bg-white/90 p-1.5 shadow-sm`}
      >
        <img
          src={logoUrl}
          alt={name}
          className="h-full w-full object-contain"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} flex shrink-0 items-center justify-center border border-border font-semibold text-foreground shadow-sm`}
      style={{ backgroundColor: brandColor || '#FF6A1A' }}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

interface SubscriptionFormState {
  editId: string | null;
  catalogSlug: string | null;
  name: string;
  logoUrl: string;
  brandColor: string;
  billingCycle: SubscriptionCycle;
  amountText: string;
  currency: Currency;
  includeIof: boolean;
  status: SubscriptionStatus;
  nextRenewalDate: string;
  trialEndsAt: string;
  accountId: string;
  categoryId: string;
  reminderEnabled: boolean;
  reminderDaysBefore: string;
  notes: string;
}

function parseMajorText(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function defaultRenewalIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

function emptyFormState(): SubscriptionFormState {
  return {
    editId: null,
    catalogSlug: null,
    name: '',
    logoUrl: '',
    brandColor: '#FF6A1A',
    billingCycle: 'monthly',
    amountText: '',
    currency: 'BRL',
    includeIof: false,
    status: 'active',
    nextRenewalDate: defaultRenewalIso(),
    trialEndsAt: '',
    accountId: '',
    categoryId: '',
    reminderEnabled: true,
    reminderDaysBefore: '3',
    notes: '',
  };
}

export function SubscriptionsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const listQuery = useQuery(trpc.subscriptions.list.queryOptions());
  const insightsQuery = useQuery(trpc.subscriptions.insights.queryOptions());
  const detectQuery = useQuery(trpc.subscriptions.detectRecurring.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const categoriesQuery = useQuery(trpc.categories.list.queryOptions());

  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<string>('');
  const catalogQuery = useQuery(
    trpc.subscriptions.catalog.queryOptions({
      search: catalogSearch.trim() || undefined,
      category: catalogCategory || undefined,
    }),
  );

  const [tab, setTab] = useState<ActiveTab>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('next_renewal');
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'catalog' | 'form'>('catalog');
  const [form, setForm] = useState<SubscriptionFormState>(emptyFormState);
  const [formError, setFormError] = useState<string | null>(null);
  const [simulatorIds, setSimulatorIds] = useState<Set<string>>(() => new Set());
  const [dismissedPriceAlerts, setDismissedPriceAlerts] = useState<Set<string>>(
    () => new Set(),
  );

  const invalidateAll = () => {
    void queryClient.invalidateQueries();
  };

  const createSub = useMutation(
    trpc.subscriptions.create.mutationOptions({
      onSuccess: () => {
        invalidateAll();
        setModalOpen(false);
        setForm(emptyFormState());
      },
      onError: (err) => setFormError(err.message),
    }),
  );

  const updateSub = useMutation(
    trpc.subscriptions.update.mutationOptions({
      onSuccess: () => {
        invalidateAll();
        setModalOpen(false);
      },
      onError: (err) => setFormError(err.message),
    }),
  );

  const markCancelled = useMutation(
    trpc.subscriptions.markCancelled.mutationOptions({
      onSuccess: invalidateAll,
    }),
  );

  const renewNow = useMutation(
    trpc.subscriptions.renewNow.mutationOptions({
      onSuccess: invalidateAll,
    }),
  );

  const dismissCandidate = useMutation(
    trpc.subscriptions.dismissCandidate.mutationOptions({
      onSuccess: invalidateAll,
    }),
  );

  const deleteSub = useMutation(
    trpc.subscriptions.delete.mutationOptions({
      onSuccess: () => {
        setSelectedSubId(null);
        invalidateAll();
      },
    }),
  );

  const subscriptions = listQuery.data ?? [];
  const insights = insightsQuery.data;
  const candidates = detectQuery.data?.candidates ?? [];
  const priceChanges = (detectQuery.data?.priceChanges ?? []).filter(
    (p) => !dismissedPriceAlerts.has(`${p.subscriptionId}:${p.detectedAmountMinor}`),
  );
  const accounts = (accountsQuery.data ?? []).filter((a) => !a.archivedAt);
  const categories = (categoriesQuery.data ?? []).filter((c) => c.kind === 'expense');

  const selectedSub = subscriptions.find((s) => s.id === selectedSubId) ?? null;

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const rows = subscriptions.filter((sub) => {
      if (tab === 'active' && sub.status !== 'active' && sub.status !== 'paused') {
        return false;
      }
      if (tab === 'trial' && sub.status !== 'trial') return false;
      if (tab === 'cancelled' && sub.status !== 'cancelled') return false;
      if (q && !sub.name.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...rows].sort((a, b) => {
      if (sortMode === 'amount_desc') {
        return Number(b.monthlyEquivalentSpaceMinor - a.monthlyEquivalentSpaceMinor);
      }
      if (sortMode === 'name') {
        return a.name.localeCompare(b.name);
      }
      return a.nextRenewalDate.localeCompare(b.nextRenewalDate);
    });
  }, [subscriptions, tab, searchTerm, sortMode]);

  const iconCloudSubs = useMemo(
    () =>
      subscriptions
        .filter((s) => s.status === 'active' || s.status === 'trial')
        .slice(0, 8),
    [subscriptions],
  );

  const simulatedSavings = useMemo(() => {
    let monthly = 0n;
    let yearly = 0n;
    for (const sub of subscriptions) {
      if (simulatorIds.has(sub.id)) {
        monthly += sub.monthlyEquivalentSpaceMinor;
        yearly += sub.yearlyEquivalentSpaceMinor;
      }
    }
    return { monthly, yearly };
  }, [subscriptions, simulatorIds]);

  const openCreateFromCatalog = () => {
    setFormError(null);
    setForm(emptyFormState());
    setModalMode('catalog');
    setModalOpen(true);
  };

  const selectCatalogService = (svc: NonNullable<typeof catalogQuery.data>[number]) => {
    const defaultPlan = svc.suggestedPlans[0];
    const majorText = defaultPlan
      ? (defaultPlan.amountMinor / 100).toFixed(2).replace('.', ',')
      : '';
    const curr = defaultPlan?.currency ?? svc.suggestedCurrency;
    setForm({
      ...emptyFormState(),
      catalogSlug: svc.slug,
      name: svc.name,
      logoUrl: svc.logoUrl,
      brandColor: svc.brandColor,
      billingCycle: defaultPlan?.cycle ?? svc.suggestedCycle,
      amountText: majorText,
      currency: curr,
      includeIof: curr !== 'BRL',
    });
    setModalMode('form');
  };

  const openFromCandidate = (c: (typeof candidates)[number]) => {
    const match = c.catalogMatch;
    const majorText = (Number(c.amountMinor) / 100).toFixed(2).replace('.', ',');
    setFormError(null);
    setForm({
      ...emptyFormState(),
      catalogSlug: match?.slug ?? null,
      name: match?.name ?? c.sampleDescription,
      logoUrl: match?.logoUrl ?? '',
      brandColor: match?.brandColor ?? '#FF6A1A',
      billingCycle: c.billingCycle,
      amountText: majorText,
      currency: c.currency,
      includeIof: c.currency !== 'BRL',
      nextRenewalDate: c.nextEstimatedDate,
      accountId: c.accountId,
    });
    setModalMode('form');
    setModalOpen(true);
  };

  const openEditForm = (sub: (typeof subscriptions)[number]) => {
    setFormError(null);
    setForm({
      editId: sub.id,
      catalogSlug: sub.catalogSlug,
      name: sub.name,
      logoUrl: sub.logoUrl ?? '',
      brandColor: sub.brandColor,
      billingCycle: sub.billingCycle,
      amountText: (Number(sub.amountMinor) / 100).toFixed(2).replace('.', ','),
      currency: sub.currency,
      includeIof: sub.includeIof,
      status: sub.status,
      nextRenewalDate: sub.nextRenewalDate,
      trialEndsAt: sub.trialEndsAt ?? '',
      accountId: sub.accountId ?? '',
      categoryId: sub.categoryId ?? '',
      reminderEnabled: sub.reminderEnabled,
      reminderDaysBefore: String(sub.reminderDaysBefore),
      notes: sub.notes ?? '',
    });
    setModalMode('form');
    setModalOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const major = parseMajorText(form.amountText);
    if (major === null || major <= 0) {
      setFormError('Informe um valor válido maior que zero.');
      return;
    }
    const amountMinor = toMinorUnits(major, form.currency);

    const reminderDays = Math.min(30, Math.max(0, Number(form.reminderDaysBefore) || 0));

    if (form.editId) {
      updateSub.mutate({
        id: form.editId,
        name: form.name.trim(),
        logoUrl: form.logoUrl.trim() || null,
        brandColor: form.brandColor,
        billingCycle: form.billingCycle,
        amountMinor,
        currency: form.currency,
        includeIof: form.includeIof,
        status: form.status,
        nextRenewalDate: form.nextRenewalDate,
        trialEndsAt: form.status === 'trial' && form.trialEndsAt ? form.trialEndsAt : null,
        accountId: form.accountId || null,
        categoryId: form.categoryId || null,
        reminderEnabled: form.reminderEnabled,
        reminderDaysBefore: reminderDays,
        notes: form.notes.trim() || null,
      });
      return;
    }

    createSub.mutate({
      catalogSlug: form.catalogSlug,
      name: form.name.trim(),
      logoUrl: form.logoUrl.trim() || null,
      brandColor: form.brandColor,
      billingCycle: form.billingCycle,
      amountMinor,
      currency: form.currency,
      includeIof: form.includeIof,
      status: form.status,
      nextRenewalDate: form.nextRenewalDate,
      trialEndsAt: form.status === 'trial' && form.trialEndsAt ? form.trialEndsAt : null,
      accountId: form.accountId || null,
      categoryId: form.categoryId || null,
      reminderEnabled: form.reminderEnabled,
      reminderDaysBefore: reminderDays,
      notes: form.notes.trim() || null,
    });
  };

  const parsedFormPreviewMinor = (() => {
    const major = parseMajorText(form.amountText);
    if (major === null || major <= 0) return 0n;
    return applyIofMinor(toMinorUnits(major, form.currency), form.includeIof, 350);
  })();

  const baseCurr = insights?.spaceCurrency ?? 'BRL';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Assinaturas & Recorrências</h1>
          <p className="text-sm text-[var(--Upside-text-secondary)]">
            Controle de streaming, SaaS, testes grátis, IOF automático e previsões no fluxo de caixa.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="default" onClick={openCreateFromCatalog}>
            <Plus className="h-4 w-4" />
            Adicionar assinatura
          </Button>
        </div>
      </div>

      {/* Bento Overview */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="p-5 sm:p-6 lg:col-span-7 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-[var(--Upside-text-muted)]">
                Equivalente mensal ativo
              </span>
              <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                {formatMoney(insights?.monthlyTotalMinor ?? 0n, baseCurr)}
              </div>
              <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
                Inclui IOF nas assinaturas estrangeiras configuradas e conversão para {baseCurr}.
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-muted px-4 py-3 text-right">
              <div className="text-[11px] uppercase tracking-wider text-[var(--Upside-text-muted)]">
                Projeção anual
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums">
                {formatMoney(insights?.yearlyTotalMinor ?? 0n, baseCurr)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-border pt-4 text-sm">
            <div>
              <div className="text-xs text-[var(--Upside-text-muted)]">A cobrar este mês</div>
              <div className="mt-0.5 font-semibold tabular-nums">
                {formatMoney(insights?.dueThisMonthMinor ?? 0n, baseCurr)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--Upside-text-muted)]">Ativas</div>
              <div className="mt-0.5 font-semibold tabular-nums">
                {insights?.activeCount ?? 0}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--Upside-text-muted)]">Em teste grátis</div>
              <div className="mt-0.5 font-semibold tabular-nums text-[#FF9B5E]">
                {insights?.trialCount ?? 0}
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5 sm:p-6 lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[var(--Upside-text-muted)]">
              Suas marcas ativas
            </span>
            <Badge variant="accent">
              {(insights?.activeCount ?? 0) + (insights?.trialCount ?? 0)} serviços
            </Badge>
          </div>

          {iconCloudSubs.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border py-6 text-center text-xs text-[var(--Upside-text-muted)]">
              <Sparkles className="mb-2 h-5 w-5 text-[var(--text-accent)]" />
              Escolha entre mais de 60 serviços no catálogo com cores e logos prontos.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              {iconCloudSubs.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSubId(s.id)}
                  title={`${s.name} — ${formatMoney(s.effectiveAmountMinor, s.currency)}`}
                  className="group relative cursor-pointer transition hover:-translate-y-0.5"
                >
                  <ServiceLogoAvatar
                    name={s.name}
                    logoUrl={s.logoUrl}
                    brandColor={s.brandColor}
                    size="md"
                  />
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={openCreateFromCatalog}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-muted py-2.5 text-xs font-medium text-[var(--Upside-text-primary)] transition hover:bg-white/[0.1]"
          >
            <Plus className="h-3.5 w-3.5" />
            Explorar catálogo de 60+ serviços
          </button>
        </Card>
      </div>

      {/* Auto-detected candidates */}
      {candidates.length > 0 ? (
        <Card className="p-5 border-[#FF6A1A]/30 bg-[#FF6A1A]/[0.05]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--text-accent)]" />
              <h2 className="text-sm font-semibold">
                {candidates.length} cobrança{candidates.length > 1 ? 's' : ''} recorrente
                {candidates.length > 1 ? 's' : ''} detectada
                {candidates.length > 1 ? 's' : ''} nas transações
              </h2>
            </div>
            <span className="text-xs text-[var(--Upside-text-muted)]">
              Parcelamentos já são filtrados automaticamente
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {candidates.map((c) => (
              <div
                key={c.fingerprint}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-black/25 p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ServiceLogoAvatar
                    name={c.catalogMatch?.name ?? c.sampleDescription}
                    logoUrl={c.catalogMatch?.logoUrl}
                    brandColor={c.catalogMatch?.brandColor ?? '#FF6A1A'}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {c.catalogMatch?.name ?? c.sampleDescription}
                    </div>
                    <div className="text-[11px] text-[var(--Upside-text-secondary)]">
                      {CYCLE_LABELS[c.billingCycle]} · {formatMoney(c.amountMinor, c.currency)} ·{' '}
                      {c.occurrences}x
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openFromCandidate(c)}
                    className="cursor-pointer rounded-full bg-[#FF6A1A] px-3 py-1 text-xs font-medium text-white hover:bg-[#ff7d38]"
                  >
                    Adicionar
                  </button>
                  <button
                    type="button"
                    title="Ignorar sugestão"
                    onClick={() => dismissCandidate.mutate({ fingerprint: c.fingerprint })}
                    className="cursor-pointer rounded-full p-1 text-[var(--Upside-text-muted)] hover:bg-white/10 hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Expiring trials & price change alerts */}
      {(insights?.expiringTrials.length ?? 0) > 0 || priceChanges.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {insights?.expiringTrials.map((tr) => (
            <Card key={tr.id} className="border-amber-400/30 bg-amber-400/[0.06] py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
                  <div>
                    <div className="text-sm font-semibold">
                      Teste grátis terminando: {tr.name}
                    </div>
                    <div className="text-xs text-[var(--Upside-text-secondary)]">
                      {tr.daysUntilTrialEnd === 0
                        ? 'Termina hoje'
                        : `Termina em ${tr.daysUntilTrialEnd} dia(s)`}{' '}
                      · após o fim cobra {formatMoney(tr.amountMinor, tr.currency)}
                    </div>
                  </div>
                </div>
                <Button
                  variant="destructive"
                  className="px-3 py-1 text-xs"
                  onClick={() => markCancelled.mutate({ id: tr.id })}
                >
                  Cancelar antes
                </Button>
              </div>
            </Card>
          ))}

          {priceChanges.map((pc) => {
            const subObj = subscriptions.find((s) => s.id === pc.subscriptionId);
            return (
              <Card
                key={`${pc.subscriptionId}:${pc.detectedAmountMinor}`}
                className="border-[#FF5468]/30 bg-[#FF5468]/[0.06] py-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-[#FF8A98]" />
                    <div>
                      <div className="text-sm font-semibold">
                        Mudança de preço detectada: {pc.subscriptionName}
                      </div>
                      <div className="text-xs text-[var(--Upside-text-secondary)]">
                        Cadastrado: {formatMoney(pc.previousAmountMinor, pc.currency)} → Última
                        cobrança: {formatMoney(pc.detectedAmountMinor, pc.currency)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {subObj ? (
                      <Button
                        variant="secondary"
                        className="px-3 py-1 text-xs"
                        onClick={() => openEditForm(subObj)}
                      >
                        Atualizar
                      </Button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedPriceAlerts((prev) => {
                          const next = new Set(prev);
                          next.add(`${pc.subscriptionId}:${pc.detectedAmountMinor}`);
                          return next;
                        })
                      }
                      className="cursor-pointer rounded-full p-1 text-[var(--Upside-text-muted)] hover:bg-white/10"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {/* Up Next Strip (30 days) */}
      {(insights?.upNext.length ?? 0) > 0 ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--Upside-text-secondary)]">
              Próximas cobranças (30 dias)
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {insights?.upNext.slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedSubId(item.id)}
                className="cursor-pointer text-left transition hover:-translate-y-0.5"
              >
                <BrandHeroCard accentColor={item.brandColor} className="h-full p-4">
                  <div className="flex items-start justify-between gap-2">
                    <ServiceLogoAvatar
                      name={item.name}
                      logoUrl={item.logoUrl}
                      brandColor={item.brandColor}
                      size="sm"
                    />
                    <span className="brand-plus-lighter rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                      {formatRelativeRenewal(item.daysUntilRenewal, item.nextRenewalDate)}
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="truncate text-sm font-semibold text-foreground">{item.name}</div>
                    <div className="brand-plus-lighter mt-0.5 text-xs text-foreground tabular-nums">
                      {CYCLE_LABELS[item.billingCycle]} ·{' '}
                      {formatMoney(item.effectiveAmountMinor, item.currency)}
                    </div>
                  </div>
                </BrandHeroCard>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-border bg-muted p-1">
          {(
            [
              { id: 'active', label: 'Ativas' },
              { id: 'trial', label: 'Testes' },
              { id: 'cancelled', label: 'Canceladas' },
              { id: 'insights', label: 'Insights & Economia' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition ${
                tab === item.id
                  ? 'bg-[#FF6A1A] text-white shadow-sm'
                  : 'text-[var(--Upside-text-secondary)] hover:text-[var(--Upside-text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab !== 'insights' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--Upside-text-muted)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar assinatura..."
                className="rounded-full border border-border bg-muted py-1.5 pl-8 pr-4 text-xs text-[var(--Upside-text-primary)] placeholder:text-[var(--Upside-text-muted)] focus:border-[#FF6A1A]/60 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setSortMode((m) =>
                  m === 'next_renewal'
                    ? 'amount_desc'
                    : m === 'amount_desc'
                      ? 'name'
                      : 'next_renewal',
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1.5 text-xs text-[var(--Upside-text-secondary)] hover:bg-muted"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {sortMode === 'next_renewal'
                ? 'Próxima cobrança'
                : sortMode === 'amount_desc'
                  ? 'Maior valor'
                  : 'Nome A-Z'}
            </button>
          </div>
        ) : null}
      </div>

      {/* Main Content Area */}
      {tab === 'insights' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Categories breakdown */}
          <Card className="p-5 lg:col-span-6 space-y-4">
            <h3 className="text-sm font-semibold">Gasto mensal por categoria</h3>
            {(insights?.byCategory.length ?? 0) === 0 ? (
              <p className="text-xs text-[var(--Upside-text-muted)]">
                Nenhuma assinatura ativa para calcular distribuição por categoria.
              </p>
            ) : (
              <div className="space-y-3">
                {insights?.byCategory.map((cat) => {
                  const total = insights.monthlyTotalMinor || 1n;
                  const pct = Math.min(100, Number((cat.monthlyMinor * 100n) / total));
                  return (
                    <div key={cat.name} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{cat.name}</span>
                        <span className="tabular-nums text-[var(--Upside-text-secondary)]">
                          {formatMoney(cat.monthlyMinor, baseCurr)}/mês ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="border-t border-border pt-4">
              <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--Upside-text-muted)]">
                Maiores custos anuais
              </h4>
              <div className="space-y-2">
                {insights?.topExpensive.slice(0, 5).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedSubId(item.id)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-1.5 text-xs hover:bg-muted"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.brandColor }}
                      />
                      {item.name}
                    </span>
                    <span className="tabular-nums text-[var(--Upside-text-secondary)]">
                      {formatMoney(item.yearlySpaceMinor, baseCurr)}/ano
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Interactive savings simulator */}
          <Card className="p-5 lg:col-span-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <TrendingDown className="h-4 w-4 text-emerald-400" />
                  Simulador de economia
                </h3>
                <p className="text-xs text-[var(--Upside-text-secondary)]">
                  Marque assinaturas que você considera cancelar e veja o impacto anual.
                </p>
              </div>
              {simulatorIds.size > 0 ? (
                <button
                  type="button"
                  onClick={() => setSimulatorIds(new Set())}
                  className="cursor-pointer text-xs text-[var(--Upside-text-muted)] hover:text-foreground"
                >
                  Limpar
                </button>
              ) : null}
            </div>

            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
              <div className="text-xs text-emerald-300">Economia potencial estimada</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                <span className="text-2xl font-semibold text-foreground tabular-nums">
                  {formatMoney(simulatedSavings.yearly, baseCurr)}/ano
                </span>
                <span className="text-xs text-emerald-200 tabular-nums">
                  ({formatMoney(simulatedSavings.monthly, baseCurr)}/mês)
                </span>
              </div>
            </div>

            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {subscriptions
                .filter((s) => s.status === 'active')
                .map((sub) => {
                  const checked = simulatorIds.has(sub.id);
                  return (
                    <label
                      key={sub.id}
                      className={`flex cursor-pointer items-center justify-between rounded-2xl border px-3 py-2 text-xs transition ${
                        checked
                          ? 'border-emerald-400/40 bg-emerald-400/10'
                          : 'border-border bg-muted hover:bg-muted'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSimulatorIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(sub.id)) next.delete(sub.id);
                              else next.add(sub.id);
                              return next;
                            });
                          }}
                          className="accent-emerald-400"
                        />
                        <ServiceLogoAvatar
                          name={sub.name}
                          logoUrl={sub.logoUrl}
                          brandColor={sub.brandColor}
                          size="sm"
                        />
                        <span className="font-medium">{sub.name}</span>
                      </span>
                      <span className="tabular-nums text-[var(--Upside-text-secondary)]">
                        {formatMoney(sub.yearlyEquivalentSpaceMinor, baseCurr)}/ano
                      </span>
                    </label>
                  );
                })}
            </div>
          </Card>
        </div>
      ) : (
        <Card className="p-5">
          {listQuery.isLoading ? (
            <p className="py-8 text-center text-sm text-[var(--Upside-text-muted)]">
              Carregando assinaturas...
            </p>
          ) : filteredList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium">Nenhuma assinatura nesta aba.</p>
              <p className="mt-1 text-xs text-[var(--Upside-text-muted)]">
                Adicione um serviço do catálogo ou aguarde a detecção automática de recorrências.
              </p>
              <Button variant="default" className="mt-4" onClick={openCreateFromCatalog}>
                <Plus className="h-4 w-4" />
                Adicionar do catálogo
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredList.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubId(sub.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left transition hover:bg-muted px-2 rounded-xl"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <ServiceLogoAvatar
                      name={sub.name}
                      logoUrl={sub.logoUrl}
                      brandColor={sub.brandColor}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold">{sub.name}</span>
                        {sub.status !== 'active' ? (
                          <Badge variant={STATUS_META[sub.status].tone}>
                            {STATUS_META[sub.status].label}
                          </Badge>
                        ) : null}
                        {sub.includeIof ? (
                          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-[var(--Upside-text-muted)]">
                            +IOF
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--Upside-text-secondary)]">
                        {sub.status === 'cancelled'
                          ? `Cancelada${sub.cancelledAt ? '' : ''}`
                          : `${sub.lastPaidAt ? 'Paga em '+new Date(sub.lastPaidAt).toLocaleDateString('pt-BR',{timeZone:'UTC'})+' · ':''}Renova: ${formatRelativeRenewal(sub.daysUntilRenewal, sub.nextRenewalDate)}`}
                        {sub.accountName ? ` · ${sub.accountName}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold tabular-nums">
                      {formatMoney(sub.effectiveAmountMinor, sub.currency)}
                    </div>
                    <div className="text-[11px] text-[var(--Upside-text-muted)]">
                      {CYCLE_LABELS[sub.billingCycle]}
                      {sub.currency !== baseCurr
                        ? ` · ≈ ${formatMoney(sub.monthlyEquivalentSpaceMinor, baseCurr)}/mês`
                        : ''}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Detail Drawer / Modal */}
      {selectedSub ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          onClick={() => setSelectedSubId(null)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <BrandHeroCard accentColor={selectedSub.brandColor} className="p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => openEditForm(selectedSub)}
                  className="brand-plus-lighter inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-white/25"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    title="Excluir assinatura"
                    onClick={() => deleteSub.mutate({ id: selectedSub.id })}
                    className="brand-plus-lighter cursor-pointer rounded-full bg-white/15 p-2 text-white hover:bg-red-500/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSubId(null)}
                    className="brand-plus-lighter cursor-pointer rounded-full bg-white/15 p-2 text-foreground hover:bg-white/25"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-col items-center text-center">
                <ServiceLogoAvatar
                  name={selectedSub.name}
                  logoUrl={selectedSub.logoUrl}
                  brandColor={selectedSub.brandColor}
                  size="lg"
                />
                <h2 className="mt-3 text-2xl font-semibold text-foreground">{selectedSub.name}</h2>
                <p className="brand-plus-lighter mt-0.5 text-xs text-foreground">
                  {selectedSub.status === 'cancelled'
                    ? 'Assinatura encerrada'
                    : `Próxima cobrança: ${formatRelativeRenewal(
                        selectedSub.daysUntilRenewal,
                        selectedSub.nextRenewalDate,
                      )}`}
                </p>
              </div>

              {/* 3-col translucent pill */}
              <div className="mt-5 grid grid-cols-3 divide-x divide-white/15 rounded-2xl border border-border bg-white/10 py-3 text-center">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    {CYCLE_LABELS[selectedSub.billingCycle]}
                  </div>
                  <div className="brand-plus-lighter text-[11px] text-foreground">Ciclo</div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-foreground tabular-nums">
                    {formatMoney(selectedSub.effectiveAmountMinor, selectedSub.currency)}
                  </div>
                  <div className="brand-plus-lighter text-[11px] text-foreground">
                    {selectedSub.includeIof ? 'Inclui IOF' : 'Preço'}
                  </div>
                </div>
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    {STATUS_META[selectedSub.status].label}
                  </div>
                  <div className="brand-plus-lighter text-[11px] text-foreground">
                    {STATUS_META[selectedSub.status].sublabel}
                  </div>
                </div>
              </div>

              {selectedSub.lastPaidAt&&<Badge variant="success">Paga em {new Date(selectedSub.lastPaidAt).toLocaleDateString('pt-BR',{timeZone:'UTC'})}</Badge>}
              {/* Metadata rows */}
              <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card text-xs text-foreground">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="brand-plus-lighter flex items-center gap-2 text-foreground">
                    <CalendarClock className="h-4 w-4" />
                    Próxima renovação
                  </span>
                  <span className="font-medium tabular-nums">
                    {selectedSub.nextRenewalDate.split('-').reverse().join('/')}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="brand-plus-lighter flex items-center gap-2 text-foreground">
                    <Folder className="h-4 w-4" />
                    Categoria
                  </span>
                  <span className="font-medium">
                    {selectedSub.categoryName ?? 'Sem categoria'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="brand-plus-lighter flex items-center gap-2 text-foreground">
                    <Wallet className="h-4 w-4" />
                    Pagamento
                  </span>
                  <span className="font-medium">
                    {selectedSub.accountName ?? 'Não vinculada'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="brand-plus-lighter flex items-center gap-2 text-foreground">
                    {selectedSub.reminderEnabled ? (
                      <Bell className="h-4 w-4" />
                    ) : (
                      <BellOff className="h-4 w-4" />
                    )}
                    Lembrete ({selectedSub.reminderDaysBefore}d antes)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSub.mutate({
                        id: selectedSub.id,
                        reminderEnabled: !selectedSub.reminderEnabled,
                      })
                    }
                    className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium transition ${
                      selectedSub.reminderEnabled
                        ? 'bg-emerald-500 text-foreground'
                        : 'bg-white/15 text-foreground'
                    }`}
                  >
                    {selectedSub.reminderEnabled ? 'Ativo' : 'Desativado'}
                  </button>
                </div>
              </div>

              {selectedSub.priceHistory.length > 0 ? (
                <div className="mt-4 rounded-2xl border border-border bg-black/20 p-3.5 text-xs text-white">
                  <div className="mb-2 font-semibold">Histórico de reajustes</div>
                  <div className="space-y-1.5">
                    {selectedSub.priceHistory.slice(0, 4).map((h) => {
                      const detectedIso =
                        h.detectedAt instanceof Date
                          ? h.detectedAt.toISOString().slice(0, 10)
                          : String(h.detectedAt).slice(0, 10);
                      return (
                        <div key={h.id} className="flex justify-between text-foreground">
                          <span>{detectedIso.split('-').reverse().join('/')}</span>
                          <span className="tabular-nums">
                            {formatMoney(h.previousAmountMinor, h.currency as Currency)} →{' '}
                            {formatMoney(h.newAmountMinor, h.currency as Currency)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Actions */}
              <div className="mt-5 flex flex-wrap gap-2">
                {selectedSub.status !== 'cancelled' ? (
                  <>
                    <button
                      type="button"
                      disabled={renewNow.isPending}
                      onClick={() =>
                        renewNow.mutate({
                          id: selectedSub.id,
                          expectedRenewalDate:selectedSub.nextRenewalDate,
                          createTransaction: Boolean(selectedSub.accountId),
                        })
                      }
                      className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-full bg-white text-black px-4 py-2.5 text-xs font-semibold hover:bg-white/90 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Registrar renovação
                    </button>
                    <button
                      type="button"
                      disabled={markCancelled.isPending}
                      onClick={() => markCancelled.mutate({ id: selectedSub.id })}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-black/30 px-4 py-2.5 text-xs font-medium text-white hover:bg-black/45"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Marcar como cancelada
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      updateSub.mutate({ id: selectedSub.id, status: 'active' })
                    }
                    className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-white/90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Reativar assinatura
                  </button>
                )}
              </div>
            </BrandHeroCard>
          </div>
        </div>
      ) : null}

      {/* Catalog + Create/Edit Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="glass-card-lg max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold">
                  {form.editId
                    ? `Editar ${form.name}`
                    : modalMode === 'catalog'
                      ? 'Escolher serviço do catálogo'
                      : 'Configurar assinatura'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer rounded-full p-1.5 text-[var(--Upside-text-muted)] hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalMode === 'catalog' && !form.editId ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--Upside-text-muted)]" />
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="Buscar Netflix, ChatGPT, Duolingo, Spotify..."
                      className="w-full rounded-2xl border border-border bg-muted py-2.5 pl-9 pr-4 text-sm text-[var(--Upside-text-primary)] placeholder:text-[var(--Upside-text-muted)] focus:border-[#FF6A1A]/60 focus:outline-none"
                    />
                  </div>
                  <select
                    value={catalogCategory}
                    onChange={(e) => setCatalogCategory(e.target.value)}
                    className="rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                  >
                    <option value="">Todas categorias</option>
                    {Object.entries(SERVICE_CATEGORY_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {(catalogQuery.data ?? []).map((svc) => (
                    <button
                      key={svc.slug}
                      type="button"
                      onClick={() => selectCatalogService(svc)}
                      className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border bg-muted p-3 text-left transition hover:border-[#FF6A1A]/50 hover:bg-muted"
                    >
                      <ServiceLogoAvatar
                        name={svc.name}
                        logoUrl={svc.logoUrl}
                        brandColor={svc.brandColor}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{svc.name}</div>
                        <div className="truncate text-[11px] text-[var(--Upside-text-muted)]">
                          {
                            SERVICE_CATEGORY_LABELS[
                              svc.category as ServiceCatalogCategory
                            ]
                          }
                          {svc.suggestedPlans[0]
                            ? ` · ${formatMoney(
                                svc.suggestedPlans[0].amountMinor,
                                svc.suggestedPlans[0].currency,
                              )}`
                            : ''}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex justify-between border-t border-border pt-3">
                  <span className="text-xs text-[var(--Upside-text-muted)]">
                    Não encontrou o serviço?
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setForm(emptyFormState());
                      setModalMode('form');
                    }}
                  >
                    Criar personalizada
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitForm} className="space-y-4">
                {!form.editId ? (
                  <button
                    type="button"
                    onClick={() => setModalMode('catalog')}
                    className="cursor-pointer text-xs text-[#FF9B5E] hover:underline"
                  >
                    ← Voltar para o catálogo
                  </button>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <FormInput
                      label="Nome do serviço"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Ex: Netflix"
                    />
                  </div>
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Cor da marca
                    </span>
                    <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted px-3 py-2">
                      <input
                        type="color"
                        value={form.brandColor}
                        onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                        className="h-6 w-8 cursor-pointer rounded bg-transparent"
                      />
                      <span className="text-xs font-mono">{form.brandColor}</span>
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <FormInput
                    label="Valor"
                    required
                    value={form.amountText}
                    onChange={(e) => setForm({ ...form, amountText: e.target.value })}
                    placeholder="55,90"
                  />
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Moeda
                    </span>
                    <select
                      value={form.currency}
                      onChange={(e) => {
                        const c = e.target.value as Currency;
                        setForm({
                          ...form,
                          currency: c,
                          includeIof: c !== 'BRL',
                        });
                      }}
                      className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                    >
                      <option value="BRL">BRL (R$)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Ciclo
                    </span>
                    <select
                      value={form.billingCycle}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          billingCycle: e.target.value as SubscriptionCycle,
                        })
                      }
                      className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                    >
                      {Object.entries(CYCLE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-border bg-muted px-4 py-2.5 text-xs">
                  <span>
                    Incluir IOF de compra internacional (3,5%)
                    {form.includeIof && parsedFormPreviewMinor > 0n ? (
                      <span className="ml-2 text-[#FF9B5E]">
                        → Efetivo: {formatMoney(parsedFormPreviewMinor, form.currency)}
                      </span>
                    ) : null}
                  </span>
                  <input
                    type="checkbox"
                    checked={form.includeIof}
                    onChange={(e) => setForm({ ...form, includeIof: e.target.checked })}
                    className="accent-[#FF6A1A]"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Status
                    </span>
                    <select
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as SubscriptionStatus })
                      }
                      className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                    >
                      <option value="active">Ativa</option>
                      <option value="trial">Em teste grátis</option>
                      <option value="paused">Pausada</option>
                      <option value="cancelled">Cancelada</option>
                    </select>
                  </label>
                  <FormInput
                    label="Próxima cobrança"
                    type="date"
                    required
                    value={form.nextRenewalDate}
                    onChange={(e) =>
                      setForm({ ...form, nextRenewalDate: e.target.value })
                    }
                  />
                  {form.status === 'trial' ? (
                    <FormInput
                      label="Fim do teste grátis"
                      type="date"
                      value={form.trialEndsAt}
                      onChange={(e) => setForm({ ...form, trialEndsAt: e.target.value })}
                    />
                  ) : (
                    <FormInput
                      label="Avisar (dias antes)"
                      type="number"
                      min={0}
                      max={30}
                      value={form.reminderDaysBefore}
                      onChange={(e) =>
                        setForm({ ...form, reminderDaysBefore: e.target.value })
                      }
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Conta / Cartão de pagamento
                    </span>
                    <select
                      value={form.accountId}
                      onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                      className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                    >
                      <option value="">Sem conta vinculada</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.currency})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="block text-xs font-medium text-[var(--Upside-text-secondary)]">
                      Categoria
                    </span>
                    <select
                      value={form.categoryId}
                      onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                      className="w-full rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-[var(--Upside-text-primary)]"
                    >
                      <option value="">Sem categoria</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {formError ? (
                  <p className="text-xs text-[#FF5468]">{formError}</p>
                ) : null}

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    disabled={createSub.isPending || updateSub.isPending}
                  >
                    <Check className="h-4 w-4" />
                    {form.editId ? 'Salvar alterações' : 'Salvar assinatura'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
