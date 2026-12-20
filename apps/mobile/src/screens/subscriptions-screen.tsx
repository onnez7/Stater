import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import { buildBrandGradient, tokens } from '@upside/ui-tokens';
import type {
  Currency,
  SubscriptionCycle,
  SubscriptionStatus,
} from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Bell,
  CalendarClock,
  Check,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';

const CYCLE_LABELS: Record<SubscriptionCycle, string> = {
  weekly: 'Semanal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  yearly: 'Anual',
};

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'Ativa',
  trial: 'Teste grátis',
  paused: 'Pausada',
  cancelled: 'Cancelada',
};

function ServiceLogo({
  name,
  logoUrl,
  brandColor,
  size = 42,
}: {
  name: string;
  logoUrl?: string | null;
  brandColor: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    return (
      <View
        style={[
          styles.logoBox,
          { width: size, height: size, borderRadius: size * 0.3, backgroundColor: '#FFFFFF' },
        ]}
      >
        <Image
          source={{ uri: logoUrl }}
          style={{ width: size * 0.72, height: size * 0.72 }}
          resizeMode="contain"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.logoBox,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: brandColor || tokens.dark.accent,
        },
      ]}
    >
      <Text style={[styles.logoFallbackText, { fontSize: size * 0.34 }]}>
        {name.slice(0, 2).toUpperCase()}
      </Text>
    </View>
  );
}

function defaultNextDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

export function MobileSubscriptionsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const listQuery = useQuery(trpc.subscriptions.list.queryOptions());
  const insightsQuery = useQuery(trpc.subscriptions.insights.queryOptions());
  const detectQuery = useQuery(trpc.subscriptions.detectRecurring.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());

  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogQuery = useQuery(
    trpc.subscriptions.catalog.queryOptions({
      search: catalogSearch.trim() || undefined,
    }),
  );

  const [tab, setTab] = useState<'active' | 'trial' | 'cancelled'>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [step, setStep] = useState<'catalog' | 'form'>('catalog');

  const [catalogSlug, setCatalogSlug] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [brandColor, setBrandColor] = useState('#FF6A1A');
  const [amountText, setAmountText] = useState('');
  const [currency, setCurrency] = useState<Currency>('BRL');
  const [billingCycle, setBillingCycle] = useState<SubscriptionCycle>('monthly');
  const [includeIof, setIncludeIof] = useState(false);
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [nextRenewalDate, setNextRenewalDate] = useState(defaultNextDate);
  const [accountId, setAccountId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const invalidateAll = () => {
    void queryClient.invalidateQueries();
  };

  const createSub = useMutation(
    trpc.subscriptions.create.mutationOptions({
      onSuccess: () => {
        invalidateAll();
        setCreateVisible(false);
      },
      onError: (err) => setFormError(err.message),
    }),
  );

  const renewNow = useMutation(
    trpc.subscriptions.renewNow.mutationOptions({ onSuccess: invalidateAll }),
  );
  const markCancelled = useMutation(
    trpc.subscriptions.markCancelled.mutationOptions({ onSuccess: invalidateAll }),
  );
  const updateSub = useMutation(
    trpc.subscriptions.update.mutationOptions({ onSuccess: invalidateAll }),
  );
  const deleteSub = useMutation(
    trpc.subscriptions.delete.mutationOptions({
      onSuccess: () => {
        setSelectedId(null);
        invalidateAll();
      },
    }),
  );
  const dismissCandidate = useMutation(
    trpc.subscriptions.dismissCandidate.mutationOptions({ onSuccess: invalidateAll }),
  );

  const subscriptions = listQuery.data ?? [];
  const insights = insightsQuery.data;
  const baseCurr = (insights?.spaceCurrency ?? 'BRL') as Currency;
  const candidates = detectQuery.data?.candidates ?? [];
  const accounts = (accountsQuery.data ?? []).filter((a) => !a.archivedAt);
  const selectedSub = subscriptions.find((s) => s.id === selectedId) ?? null;

  const filtered = subscriptions.filter((s) => {
    if (tab === 'active') return s.status === 'active' || s.status === 'paused';
    if (tab === 'trial') return s.status === 'trial';
    return s.status === 'cancelled';
  });

  function openNewModal() {
    setFormError(null);
    setCatalogSlug(null);
    setName('');
    setLogoUrl('');
    setBrandColor('#FF6A1A');
    setAmountText('');
    setCurrency('BRL');
    setBillingCycle('monthly');
    setIncludeIof(false);
    setStatus('active');
    setNextRenewalDate(defaultNextDate());
    setAccountId(accounts[0]?.id ?? '');
    setStep('catalog');
    setCreateVisible(true);
  }

  function pickCatalogItem(svc: NonNullable<typeof catalogQuery.data>[number]) {
    const plan = svc.suggestedPlans[0];
    const curr = plan?.currency ?? svc.suggestedCurrency;
    setCatalogSlug(svc.slug);
    setName(svc.name);
    setLogoUrl(svc.logoUrl);
    setBrandColor(svc.brandColor);
    setAmountText(plan ? (plan.amountMinor / 100).toFixed(2).replace('.', ',') : '');
    setCurrency(curr);
    setBillingCycle(plan?.cycle ?? svc.suggestedCycle);
    setIncludeIof(curr !== 'BRL');
    setStatus('active');
    setStep('form');
  }

  function pickCandidate(c: (typeof candidates)[number]) {
    const m = c.catalogMatch;
    setFormError(null);
    setCatalogSlug(m?.slug ?? null);
    setName(m?.name ?? c.sampleDescription);
    setLogoUrl(m?.logoUrl ?? '');
    setBrandColor(m?.brandColor ?? '#FF6A1A');
    setAmountText((Number(c.amountMinor) / 100).toFixed(2).replace('.', ','));
    setCurrency(c.currency);
    setBillingCycle(c.billingCycle);
    setIncludeIof(c.currency !== 'BRL');
    setStatus('active');
    setNextRenewalDate(c.nextEstimatedDate);
    setAccountId(c.accountId);
    setStep('form');
    setCreateVisible(true);
  }

  function handleSave() {
    setFormError(null);
    const num = Number.parseFloat(amountText.trim().replace(',', '.'));
    if (!name.trim()) {
      setFormError('Informe o nome do serviço.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setFormError('Informe um valor válido.');
      return;
    }
    createSub.mutate({
      catalogSlug,
      name: name.trim(),
      logoUrl: logoUrl.trim() || null,
      brandColor,
      billingCycle,
      amountMinor: toMinorUnits(num, currency),
      currency,
      includeIof,
      status,
      nextRenewalDate,
      accountId: accountId || null,
      reminderEnabled: true,
      reminderDaysBefore: 3,
    });
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>
          <Pressable onPress={openNewModal} style={styles.addBtn}>
            <Plus size={15} color="#FFF" />
            <Text style={styles.addBtnText}>Adicionar</Text>
          </Pressable>
        </View>

        <Text style={styles.title}>Assinaturas</Text>

        {/* Summary Card */}
        <GlassCard>
          <Text style={styles.muted}>Equivalente mensal ativo</Text>
          <Text style={styles.heroAmount}>
            {formatMoney(insights?.monthlyTotalMinor ?? 0n, baseCurr)}
          </Text>
          <View style={styles.summaryRow}>
            <View style={styles.summaryCol}>
              <Text style={styles.mutedSmall}>Anual</Text>
              <Text style={styles.summaryVal}>
                {formatMoney(insights?.yearlyTotalMinor ?? 0n, baseCurr)}
              </Text>
            </View>
            <View style={styles.summaryCol}>
              <Text style={styles.mutedSmall}>Ativas</Text>
              <Text style={styles.summaryVal}>{insights?.activeCount ?? 0}</Text>
            </View>
            <View style={styles.summaryCol}>
              <Text style={styles.mutedSmall}>Testes</Text>
              <Text style={[styles.summaryVal, { color: '#FF9B5E' }]}>
                {insights?.trialCount ?? 0}
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Auto-detected candidates */}
        {candidates.length > 0 ? (
          <GlassCard style={styles.candidateBanner}>
            <View style={styles.rowGap}>
              <Sparkles size={15} color="#FF6A1A" />
              <Text style={styles.sectionTitleSmall}>
                {candidates.length} recorrência(s) detectada(s)
              </Text>
            </View>
            {candidates.slice(0, 3).map((c) => (
              <View key={c.fingerprint} style={styles.candidateRow}>
                <ServiceLogo
                  name={c.catalogMatch?.name ?? c.sampleDescription}
                  logoUrl={c.catalogMatch?.logoUrl}
                  brandColor={c.catalogMatch?.brandColor ?? '#FF6A1A'}
                  size={34}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {c.catalogMatch?.name ?? c.sampleDescription}
                  </Text>
                  <Text style={styles.mutedSmall}>
                    {CYCLE_LABELS[c.billingCycle]} · {formatMoney(c.amountMinor, c.currency)}
                  </Text>
                </View>
                <Pressable onPress={() => pickCandidate(c)} style={styles.miniAddBtn}>
                  <Text style={styles.miniAddText}>Adicionar</Text>
                </Pressable>
                <Pressable
                  onPress={() => dismissCandidate.mutate({ fingerprint: c.fingerprint })}
                  style={{ padding: 4 }}
                >
                  <X size={15} color={tokens.dark.textMuted} />
                </Pressable>
              </View>
            ))}
          </GlassCard>
        ) : null}

        {/* Up Next Strip */}
        {(insights?.upNext.length ?? 0) > 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.sectionTitleSmall}>Próximas cobranças</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.upNextRow}>
                {insights?.upNext.slice(0, 6).map((item) => {
                  const g = buildBrandGradient(item.brandColor);
                  return (
                    <Pressable key={item.id} onPress={() => setSelectedId(item.id)}>
                      <LinearGradient
                        colors={[g.top, g.middle, g.bottom] as const}
                        style={styles.upNextCard}
                      >
                        <View style={styles.rowBetween}>
                          <ServiceLogo
                            name={item.name}
                            logoUrl={item.logoUrl}
                            brandColor={item.brandColor}
                            size={32}
                          />
                          <View style={styles.daysBadge}>
                            <Text style={styles.daysBadgeText}>
                              {item.daysUntilRenewal === 0
                                ? 'Hoje'
                                : item.daysUntilRenewal === 1
                                  ? 'Amanhã'
                                  : `${item.daysUntilRenewal}d`}
                            </Text>
                          </View>
                        </View>
                        <View style={{ marginTop: 14 }}>
                          <Text style={styles.upNextName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text style={styles.upNextSub}>
                            {formatMoney(item.effectiveAmountMinor, item.currency)}
                          </Text>
                        </View>
                      </LinearGradient>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : null}

        {/* Filter Tabs */}
        <View style={styles.tabBar}>
          {(
            [
              { id: 'active', label: 'Ativas' },
              { id: 'trial', label: 'Testes' },
              { id: 'cancelled', label: 'Canceladas' },
            ] as const
          ).map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.tabPill, tab === t.id && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Subscription List */}
        {filtered.length === 0 ? (
          <GlassCard>
            <Text style={styles.muted}>Nenhuma assinatura nesta aba.</Text>
          </GlassCard>
        ) : (
          <GlassCard>
            <View style={{ gap: 12 }}>
              {filtered.map((sub) => (
                <Pressable
                  key={sub.id}
                  onPress={() => setSelectedId(sub.id)}
                  style={styles.subRow}
                >
                  <ServiceLogo
                    name={sub.name}
                    logoUrl={sub.logoUrl}
                    brandColor={sub.brandColor}
                    size={40}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {sub.name}
                    </Text>
                    <Text style={styles.mutedSmall}>
                      {sub.lastPaidAt && 'Paga em '+new Date(sub.lastPaidAt).toLocaleDateString('pt-BR',{timeZone:'UTC'})+' · '}{CYCLE_LABELS[sub.billingCycle]} · Renova {sub.nextRenewalDate}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.rowAmount}>
                      {formatMoney(sub.effectiveAmountMinor, sub.currency)}
                    </Text>
                    {sub.includeIof ? (
                      <Text style={styles.mutedSmall}>+IOF</Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          </GlassCard>
        )}
      </ScrollView>

      {/* Detail Modal */}
      <Modal visible={Boolean(selectedSub)} transparent animationType="slide">
        {selectedSub ? (
          <View style={styles.modalBg}>
            {(() => {
              const g = buildBrandGradient(selectedSub.brandColor);
              return (
                <LinearGradient
                  colors={[g.top, g.middle, g.bottom] as const}
                  style={styles.detailSheet}
                >
                  <View style={styles.rowBetween}>
                    <Pressable
                      onPress={() => deleteSub.mutate({ id: selectedSub.id })}
                      style={styles.circleBtn}
                    >
                      <Trash2 size={16} color="#FFF" />
                    </Pressable>
                    <Pressable
                      onPress={() => setSelectedId(null)}
                      style={styles.circleBtn}
                    >
                      <X size={18} color="#FFF" />
                    </Pressable>
                  </View>

                  <View style={styles.detailHero}>
                    <ServiceLogo
                      name={selectedSub.name}
                      logoUrl={selectedSub.logoUrl}
                      brandColor={selectedSub.brandColor}
                      size={60}
                    />
                    <Text style={styles.detailTitle}>{selectedSub.name}</Text>
                    <Text style={styles.detailSubtitle}>
                      Próxima cobrança: {selectedSub.nextRenewalDate}
                    </Text>
                  </View>

                  <View style={styles.detailPillGrid}>
                    <View style={styles.detailPillCell}>
                      <Text style={styles.detailPillVal}>
                        {CYCLE_LABELS[selectedSub.billingCycle]}
                      </Text>
                      <Text style={styles.detailPillLbl}>Ciclo</Text>
                    </View>
                    <View style={styles.detailPillCell}>
                      <Text style={styles.detailPillVal}>
                        {formatMoney(selectedSub.effectiveAmountMinor, selectedSub.currency)}
                      </Text>
                      <Text style={styles.detailPillLbl}>
                        {selectedSub.includeIof ? 'Inclui IOF' : 'Preço'}
                      </Text>
                    </View>
                    <View style={styles.detailPillCell}>
                      <Text style={styles.detailPillVal}>
                        {STATUS_LABELS[selectedSub.status]}
                      </Text>
                      <Text style={styles.detailPillLbl}>Status</Text>
                    </View>
                  </View>

                  <View style={styles.detailMetaBox}>
                    <View style={styles.detailMetaRow}>
                      <View style={styles.rowGap}>
                        <CalendarClock size={14} color="rgba(255,255,255,0.75)" />
                        <Text style={styles.detailMetaLabel}>Pagamento</Text>
                      </View>
                      <Text style={styles.detailMetaValue}>
                        {selectedSub.accountName ?? 'Sem conta'}
                      </Text>
                    </View>
                    <View style={styles.detailMetaRow}>
                      <View style={styles.rowGap}>
                        <Bell size={14} color="rgba(255,255,255,0.75)" />
                        <Text style={styles.detailMetaLabel}>Lembrete</Text>
                      </View>
                      <Pressable
                        onPress={() =>
                          updateSub.mutate({
                            id: selectedSub.id,
                            reminderEnabled: !selectedSub.reminderEnabled,
                          })
                        }
                      >
                        <Text style={styles.detailMetaValue}>
                          {selectedSub.reminderEnabled
                            ? `Ativo (${selectedSub.reminderDaysBefore}d)`
                            : 'Desativado'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.detailActions}>
                    {selectedSub.status !== 'cancelled' ? (
                      <>
                        <Pressable
                          onPress={() =>
                            renewNow.mutate({
                              id: selectedSub.id,
                              expectedRenewalDate:selectedSub.nextRenewalDate,
                          createTransaction: Boolean(selectedSub.accountId),
                            })
                          }
                          style={styles.whiteBtn}
                        >
                          <RefreshCw size={14} color="#000" />
                          <Text style={styles.whiteBtnText}>Renovar agora</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => markCancelled.mutate({ id: selectedSub.id })}
                          style={styles.darkBtn}
                        >
                          <XCircle size={14} color="#FFF" />
                          <Text style={styles.darkBtnText}>Cancelar</Text>
                        </Pressable>
                      </>
                    ) : (
                      <Pressable
                        onPress={() =>
                          updateSub.mutate({ id: selectedSub.id, status: 'active' })
                        }
                        style={styles.whiteBtn}
                      >
                        <Check size={14} color="#000" />
                        <Text style={styles.whiteBtnText}>Reativar</Text>
                      </Pressable>
                    )}
                  </View>
                </LinearGradient>
              );
            })()}
          </View>
        ) : null}
      </Modal>

      {/* Create Modal */}
      <Modal visible={createVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.createSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {step === 'catalog' ? 'Escolher do catálogo' : 'Nova assinatura'}
              </Text>
              <Pressable onPress={() => setCreateVisible(false)}>
                <X size={20} color={tokens.dark.textSecondary} />
              </Pressable>
            </View>

            {step === 'catalog' ? (
              <>
                <TextInput
                  placeholder="Buscar Netflix, Spotify, ChatGPT..."
                  placeholderTextColor={tokens.dark.textMuted}
                  value={catalogSearch}
                  onChangeText={setCatalogSearch}
                  style={styles.input}
                />
                <ScrollView style={{ maxHeight: 320 }}>
                  <View style={{ gap: 8 }}>
                    {(catalogQuery.data ?? []).map((svc) => (
                      <Pressable
                        key={svc.slug}
                        onPress={() => pickCatalogItem(svc)}
                        style={styles.catalogRow}
                      >
                        <ServiceLogo
                          name={svc.name}
                          logoUrl={svc.logoUrl}
                          brandColor={svc.brandColor}
                          size={36}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>{svc.name}</Text>
                          <Text style={styles.mutedSmall}>
                            {svc.suggestedPlans[0]
                              ? formatMoney(
                                  svc.suggestedPlans[0].amountMinor,
                                  svc.suggestedPlans[0].currency,
                                )
                              : svc.suggestedCurrency}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
                <Pressable onPress={() => setStep('form')} style={styles.darkBtn}>
                  <Text style={styles.darkBtnText}>Criar personalizada</Text>
                </Pressable>
              </>
            ) : (
              <>
                <TextInput
                  placeholder="Nome (ex: Netflix)"
                  placeholderTextColor={tokens.dark.textMuted}
                  value={name}
                  onChangeText={setName}
                  style={styles.input}
                />
                <TextInput
                  placeholder="Valor (ex: 55,90)"
                  placeholderTextColor={tokens.dark.textMuted}
                  keyboardType="decimal-pad"
                  value={amountText}
                  onChangeText={setAmountText}
                  style={styles.input}
                />
                <View style={styles.chipRow}>
                  {(['BRL', 'USD', 'EUR'] as const).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => {
                        setCurrency(c);
                        setIncludeIof(c !== 'BRL');
                      }}
                      style={[styles.chip, currency === c && styles.chipActive]}
                    >
                      <Text style={styles.chipText}>{c}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setIncludeIof((v) => !v)}
                    style={[styles.chip, includeIof && styles.chipActive]}
                  >
                    <Text style={styles.chipText}>IOF 3,5%</Text>
                  </Pressable>
                </View>

                <View style={styles.chipRow}>
                  {(['monthly', 'yearly'] as const).map((cy) => (
                    <Pressable
                      key={cy}
                      onPress={() => setBillingCycle(cy)}
                      style={[styles.chip, billingCycle === cy && styles.chipActive]}
                    >
                      <Text style={styles.chipText}>{CYCLE_LABELS[cy]}</Text>
                    </Pressable>
                  ))}
                  {(['active', 'trial'] as const).map((st) => (
                    <Pressable
                      key={st}
                      onPress={() => setStatus(st)}
                      style={[styles.chip, status === st && styles.chipActive]}
                    >
                      <Text style={styles.chipText}>{STATUS_LABELS[st]}</Text>
                    </Pressable>
                  ))}
                </View>

                <TextInput
                  placeholder="Próxima cobrança (YYYY-MM-DD)"
                  placeholderTextColor={tokens.dark.textMuted}
                  value={nextRenewalDate}
                  onChangeText={setNextRenewalDate}
                  style={styles.input}
                />

                {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

                <Pressable
                  onPress={handleSave}
                  disabled={createSub.isPending}
                  style={styles.primaryBtn}
                >
                  <Check size={16} color="#FFF" />
                  <Text style={styles.primaryBtnText}>
                    {createSub.isPending ? 'Salvando...' : 'Salvar assinatura'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tokens.dark.canvas },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backText: { color: tokens.dark.accent, fontSize: 15, fontWeight: '600' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: tokens.dark.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  addBtnText: { color: '#FFF', fontSize: 13, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700', color: tokens.dark.textPrimary },
  muted: { color: tokens.dark.textSecondary, fontSize: 13 },
  mutedSmall: { color: tokens.dark.textMuted, fontSize: 11 },
  heroAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  summaryRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.dark.borderGlass,
  },
  summaryCol: { flex: 1 },
  summaryVal: {
    color: tokens.dark.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  candidateBanner: { borderColor: 'rgba(255,106,26,0.35)' },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  miniAddBtn: {
    backgroundColor: tokens.dark.accent,
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  miniAddText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleSmall: {
    fontSize: 14,
    fontWeight: '600',
    color: tokens.dark.textPrimary,
  },
  upNextRow: { flexDirection: 'row', gap: 10 },
  upNextCard: {
    width: 156,
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  daysBadge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 9999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  daysBadgeText: { color: '#FFF', fontSize: 11, fontWeight: '600' },
  upNextName: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  upNextSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  tabBar: { flexDirection: 'row', gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  tabPillActive: {
    backgroundColor: tokens.dark.accent,
    borderColor: tokens.dark.accent,
  },
  tabText: { color: tokens.dark.textSecondary, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#FFF' },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  logoBox: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  logoFallbackText: { color: '#FFF', fontWeight: '700' },
  rowTitle: { color: tokens.dark.textPrimary, fontSize: 14, fontWeight: '600' },
  rowAmount: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  detailSheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 20,
    paddingBottom: 34,
    gap: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHero: { alignItems: 'center', gap: 6 },
  detailTitle: { color: '#FFF', fontSize: 22, fontWeight: '700', marginTop: 4 },
  detailSubtitle: { color: 'rgba(255,255,255,0.82)', fontSize: 12 },
  detailPillGrid: {
    flexDirection: 'row',
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    paddingVertical: 12,
  },
  detailPillCell: { flex: 1, alignItems: 'center' },
  detailPillVal: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  detailPillLbl: { color: 'rgba(255,255,255,0.72)', fontSize: 11, marginTop: 2 },
  detailMetaBox: {
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  detailMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  detailMetaLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  detailMetaValue: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  detailActions: { flexDirection: 'row', gap: 10 },
  whiteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFF',
    borderRadius: 9999,
    paddingVertical: 13,
  },
  whiteBtnText: { color: '#000', fontSize: 13, fontWeight: '700' },
  darkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 9999,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  darkBtnText: { color: '#FFF', fontSize: 13, fontWeight: '600' },
  createSheet: {
    backgroundColor: tokens.dark.canvasElevated,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    gap: 12,
    borderTopWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  cardTitle: { color: tokens.dark.textPrimary, fontSize: 17, fontWeight: '700' },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
    backgroundColor: 'rgba(255,255,255,0.05)',
    color: tokens.dark.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  chipActive: {
    backgroundColor: tokens.dark.accent,
    borderColor: tokens.dark.accent,
  },
  chipText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  errorText: { color: '#FF5468', fontSize: 12 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: tokens.dark.accent,
    borderRadius: 9999,
    paddingVertical: 14,
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
});
