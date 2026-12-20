import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney, useMe, usePrivacyMode, useSpaces } from '@upside/shared-hooks';
import type { Currency } from '@upside/validators';
import {
  IconCalendarEvent,
  IconChevronDown,
  IconCreditCard,
  IconEye,
  IconEyeOff,
  IconPlus,
  IconRepeat,
  IconRobot,
  IconSettings,
  IconSparkles,
  IconTarget,
  IconTrendingUp,
} from '@tabler/icons-react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { InstitutionLogo } from '@/components/institution-logo';
import { MoneyText } from '@/components/money-text';
import { SpaceSwitcherModal } from '@/components/space-switcher-modal';
import { saveOfflineCache } from '@/lib/offline-cache';
import { useAppTheme } from '@/lib/theme';
import { syncWidgetSnapshot } from '@/lib/widget-sync';

export function OverviewScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const { palette } = useAppTheme();
  const { data: me } = useMe();
  const { activeSpace } = useSpaces();
  const formatMoney = useFormatMoney();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const [switcherVisible, setSwitcherVisible] = useState(false);

  const summaryQuery = useQuery(trpc.overview.summary.queryOptions());
  const accounts = useQuery(trpc.accounts.list.queryOptions());
  const cardsQuery = useQuery(trpc.cards.list.queryOptions());
  const widgetQuery = useQuery(trpc.overview.widgetSnapshot.queryOptions());
  const data = summaryQuery.data;
  const currency = (data?.spaceCurrency ?? activeSpace?.baseCurrency ?? 'BRL') as Currency;
  const currentInvoiceTotal = (cardsQuery.data ?? []).reduce(
    (acc, c) => acc + (c.currentStatement?.remainingDueMinor ?? 0n),
    0n,
  );

  useEffect(() => {
    if (widgetQuery.data) {
      void syncWidgetSnapshot(widgetQuery.data);
      void saveOfflineCache('overview_widget', widgetQuery.data);
    }
  }, [widgetQuery.data]);

  const initials = (me?.user.name || 'US')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.surfacePage }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.push('/settings')}
            style={styles.profileRow}
            accessibilityLabel="Abrir configurações e perfil"
          >
            {me?.user.image ? (
              <Image
                source={{ uri: me.user.image }}
                style={[styles.avatar, { borderColor: palette.borderDefault }]}
              />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: palette.actionPrimary }]}>
                <Text style={[styles.avatarText, { color: palette.textOnAccent }]}>{initials}</Text>
              </View>
            )}
            <Text style={[styles.pageTitle, { color: palette.textPrimary }]}>Início</Text>
          </Pressable>

          <View style={styles.topActions}>
            <Pressable
              onPress={() => setSwitcherVisible(true)}
              style={[
                styles.spacePill,
                {
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.borderDefault,
                },
              ]}
            >
              <View
                style={[
                  styles.spaceDot,
                  { backgroundColor: activeSpace?.accentColor ?? palette.actionPrimary },
                ]}
              />
              <Text style={[styles.spacePillText, { color: palette.textPrimary }]} numberOfLines={1}>
                {activeSpace?.name ?? 'Pessoal'}
              </Text>
              <IconChevronDown size={14} color={palette.textSecondary} />
            </Pressable>

            <Pressable
              onPress={togglePrivacy}
              accessibilityLabel="Alternar modo privacidade"
              style={[
                styles.iconPill,
                {
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.borderDefault,
                },
              ]}
            >
              {privacyMode ? (
                <IconEyeOff size={18} color={palette.textSecondary} />
              ) : (
                <IconEye size={18} color={palette.textSecondary} />
              )}
            </Pressable>

            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="Configurações"
              style={[
                styles.iconPill,
                {
                  backgroundColor: palette.surfaceCard,
                  borderColor: palette.borderDefault,
                },
              ]}
            >
              <IconSettings size={18} color={palette.textSecondary} />
            </Pressable>
          </View>
        </View>

        {accounts.data?.length === 0 && (
          <View
            style={{ padding: 18, gap: 10, borderRadius: 22, backgroundColor: palette.surfaceCard }}
          >
            <Text style={{ fontFamily: 'OpenRundeBold', fontSize: 20, color: palette.textPrimary }}>
              Vamos começar?
            </Text>
            <Text style={{ fontFamily: 'OpenRunde', lineHeight: 21, color: palette.textSecondary }}>
              Adicione sua primeira conta. Depois, use o botão + para registrar uma receita ou despesa.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/accounts')}
              style={{
                alignSelf: 'flex-start',
                borderRadius: 24,
                paddingHorizontal: 18,
                paddingVertical: 12,
                backgroundColor: palette.actionPrimary,
              }}
            >
              <Text style={{ fontFamily: 'OpenRundeBold', color: palette.textOnAccent }}>
                Adicionar conta
              </Text>
            </Pressable>
          </View>
        )}
        {/* Hero Balance Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: palette.surfaceHeroSolid,
              borderColor: palette.borderDefault,
            },
          ]}
        >
          <Text style={[styles.cardLabel, { color: palette.heroTextSecondary }]}>
            PATRIMÔNIO LÍQUIDO · {currency}
          </Text>
          <MoneyText
            minorAmount={data?.netWorthMinor ?? 0n}
            currency={currency}
            hidden={privacyMode}
            hero
            style={styles.bigAmount}
          />
          <View style={[styles.splitRow, { borderTopColor: 'rgba(128,128,128,0.22)' }]}>
            <View style={styles.splitCol}>
              <Text style={[styles.cardSub, { color: palette.heroTextSecondary }]}>Receitas (mês)</Text>
              <MoneyText
                minorAmount={data?.monthlyIncomeMinor ?? 0n}
                currency={currency}
                hidden={privacyMode}
                style={{
                  fontSize: 15,
                  fontWeight: '600',
                  color: palette.heroTextPrimary,
                  marginTop: 2,
                }}
              />
            </View>
            <View style={styles.splitCol}>
              <Text style={[styles.cardSub, { color: palette.heroTextSecondary }]}>Gastos (mês)</Text>
              <MoneyText
                minorAmount={data?.monthlyExpenseMinor ?? 0n}
                currency={currency}
                hidden={privacyMode}
                style={{
                  fontSize: 15,
                  fontWeight: '600',
                  color: palette.heroTextPrimary,
                  marginTop: 2,
                }}
              />
            </View>
          </View>
        </View>

        {/* 4 Quick Action Tiles */}
        <View style={styles.actionGrid}>
          <Pressable
            onPress={() =>
              router.navigate({ pathname: '/(tabs)/transactions', params: { add: String(Date.now()) } })
            }
            style={[styles.actionTile, { backgroundColor: palette.actionPrimary }]}
          >
            <IconPlus size={18} color={palette.textOnAccent} />
            <Text style={[styles.actionTileText, { color: palette.textOnAccent }]}>Lançar</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/investments')}
            style={[
              styles.actionTile,
              {
                backgroundColor: palette.surfaceCard,
                borderWidth: 1,
                borderColor: palette.borderDefault,
              },
            ]}
          >
            <IconTrendingUp size={18} color={palette.actionPrimary} />
            <Text style={[styles.actionTileText, { color: palette.textPrimary }]}>Carteira</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/ai')}
            style={[
              styles.actionTile,
              {
                backgroundColor: palette.surfaceCard,
                borderWidth: 1,
                borderColor: palette.borderDefault,
              },
            ]}
          >
            <IconRobot size={18} color={palette.actionPrimary} />
            <Text style={[styles.actionTileText, { color: palette.textPrimary }]}>Assistente</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/year-in-review')}
            style={[
              styles.actionTile,
              {
                backgroundColor: palette.surfaceCard,
                borderWidth: 1,
                borderColor: palette.borderDefault,
              },
            ]}
          >
            <IconSparkles size={18} color={palette.actionPrimary} />
            <Text style={[styles.actionTileText, { color: palette.textPrimary }]}>Resumo</Text>
          </Pressable>
        </View>

        {!!cardsQuery.data?.length && (
          <View style={{ gap: 10 }}>
            <Text style={{ fontFamily: 'OpenRundeBold', fontSize: 18, color: palette.textPrimary }}>
              Meus cartões
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={268}
              decelerationRate="fast"
              contentContainerStyle={{ gap: 12 }}
            >
              {cardsQuery.data.map((card) => (
                <Pressable
                  accessibilityRole="button"
                  key={card.id}
                  onPress={() => router.push('/cards')}
                  style={{
                    width: 256,
                    padding: 18,
                    gap: 12,
                    borderRadius: 22,
                    backgroundColor: palette.surfaceHeroSolid,
                    borderWidth: 1,
                    borderColor: palette.borderDefault,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <IconCreditCard size={22} color={palette.heroTextPrimary} />
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, fontFamily: 'OpenRundeBold', color: palette.heroTextPrimary }}
                    >
                      {card.name}
                    </Text>
                  </View>
                  <View style={{ gap: 4 }}>
                    <Text style={{ color: palette.heroTextSecondary }}>
                      Fatura atual · vence dia {card.dueDay}
                    </Text>
                    <Text
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      style={{
                        fontSize: 24,
                        fontFamily: 'OpenRundeBold',
                        color: palette.heroTextPrimary,
                      }}
                    >
                      {formatMoney(card.currentStatement?.remainingDueMinor ?? 0n, card.currency)}
                    </Text>
                  </View>
                  <Text style={{ color: palette.heroTextSecondary }}>
                    Disponível {formatMoney(card.availableLimitMinor, card.currency)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/accounts')}
          style={[
            styles.quickCard,
            { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
          ]}
        >
          <Text style={[styles.quickVal, { color: palette.textPrimary }]}>Minhas contas</Text>
        </Pressable>
        <View style={styles.quickRow}>
          <Pressable
            onPress={() => router.push('/cards')}
            style={[
              styles.quickCard,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <IconCreditCard size={18} color={palette.actionPrimary} />
            <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>Fatura atual</Text>
            <Text style={[styles.quickVal, { color: palette.textPrimary }]}>
              {formatMoney(currentInvoiceTotal, currency)}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/bills')}
            style={[
              styles.quickCard,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <IconCalendarEvent size={18} color={palette.actionPrimary} />
            <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>Contas & Agenda</Text>
            <Text style={[styles.quickVal, { color: palette.textPrimary }]}>Ver próximas</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/subscriptions')}
          style={[
            styles.quickCard,
            { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconRepeat size={18} color={palette.actionPrimary} />
              <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>
                Assinaturas ({data?.activeSubscriptionsCount ?? 0} ativas)
              </Text>
            </View>
            <Text style={[styles.quickVal, { color: palette.textPrimary }]}>
              {formatMoney(data?.monthlySubscriptionsMinor ?? 0n, currency)}/mês
            </Text>
          </View>
        </Pressable>

        <View style={styles.quickRow}>
          <Pressable
            onPress={() => router.push('/investments')}
            style={[
              styles.quickCard,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <IconTrendingUp size={18} color={palette.statusSuccess} />
            <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>Investimentos</Text>
            <Text style={[styles.quickVal, { color: palette.textPrimary }]}>
              {formatMoney(data?.investmentsTotalMinor ?? 0n, currency)}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/budgets')}
            style={[
              styles.quickCard,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <IconTarget size={18} color={palette.actionPrimary} />
            <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>Orçamentos</Text>
            <Text style={[styles.quickVal, { color: palette.textPrimary }]}>
              {(data?.budgetsAlertCount ?? 0) > 0 ? `${data?.budgetsAlertCount} alerta(s)` : 'Em dia'}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Últimos lançamentos</Text>
        <GlassCard>
          {data && data.recentTransactions.length > 0 ? (
            <View style={styles.txList}>
              {data.recentTransactions.map((tx) => (
                <View key={tx.id} style={styles.txRow}>
                  <InstitutionLogo
                    name={tx.accountName}
                    logoUrl={tx.accountLogoUrl}
                    color={tx.accountColor}
                    size={36}
                  />
                  <View style={styles.txLeft}>
                    <Text style={[styles.txTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                      {tx.description}
                    </Text>
                    <Text style={[styles.txMeta, { color: palette.textMuted }]} numberOfLines={1}>
                      {tx.date} · {tx.accountName}
                      {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    </Text>
                  </View>
                  <MoneyText
                    minorAmount={tx.amountMinor}
                    currency={tx.currency}
                    hidden={privacyMode}
                    transaction={tx.kind !== 'transfer'}
                    style={styles.txAmount}
                  />
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.emptyText, { color: palette.textMuted }]}>
              Crie uma conta em Minhas contas para começar a lançar.
            </Text>
          )}
        </GlassCard>
      </ScrollView>

      <SpaceSwitcherModal visible={switcherVisible} onClose={() => setSwitcherVisible(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 115, gap: 14 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 1 },
  avatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '700' },
  pageTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spacePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 11,
    borderRadius: 9999,
    borderWidth: 1,
    maxWidth: 120,
  },
  spaceDot: { width: 8, height: 8, borderRadius: 4 },
  spacePillText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
  },
  cardLabel: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6 },
  bigAmount: {
    marginTop: 8,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  splitRow: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 16,
  },
  splitCol: { flex: 1 },
  cardSub: { fontSize: 11 },
  actionGrid: { flexDirection: 'row', gap: 8 },
  actionTile: {
    flex: 1,
    minHeight: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
  },
  actionTileText: { fontSize: 11, fontWeight: '600' },
  quickRow: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickCard: {
    flex: 1,
    borderRadius: 20,
    padding: 14,
    gap: 6,
    borderWidth: 1,
  },
  quickLabel: { fontSize: 11 },
  quickVal: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sectionTitle: { marginTop: 4, fontSize: 17, fontWeight: '600' },
  txList: { gap: 12 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  txLeft: { flex: 1 },
  txTitle: { fontSize: 14, fontWeight: '600' },
  txMeta: { fontSize: 11, marginTop: 2 },
  txAmount: { fontSize: 14, fontWeight: '600' },
  emptyText: { fontSize: 13 },
});
