import { useTRPC } from '@stater/api-client';
import { useFormatMoney, usePrivacyMode, useSpaces } from '@stater/shared-hooks';
import { tokens } from '@stater/ui-tokens';
import type { Currency } from '@stater/validators';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  Bot,
  CalendarDays,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  Plus,
  Repeat,
  Settings,
  Target,
  TrendingUp,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { SpaceSwitcherModal } from '@/components/space-switcher-modal';

export function OverviewScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const { activeSpace } = useSpaces();
  const formatMoney = useFormatMoney();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const [switcherVisible, setSwitcherVisible] = useState(false);

  const summaryQuery = useQuery(trpc.overview.summary.queryOptions());
  const cardsQuery = useQuery(trpc.cards.list.queryOptions());
  const data = summaryQuery.data;
  const currency = (data?.spaceCurrency ?? activeSpace?.baseCurrency ?? 'BRL') as Currency;
  const currentInvoiceTotal = (cardsQuery.data ?? []).reduce(
    (acc, c) => acc + (c.currentStatement?.remainingDueMinor ?? 0n),
    0n,
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topRow}>
          <Text style={styles.pageTitle}>Overview</Text>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => setSwitcherVisible(true)}
              style={styles.spacePill}
            >
              <View
                style={[
                  styles.spaceDot,
                  { backgroundColor: activeSpace?.accentColor ?? tokens.dark.accent },
                ]}
              />
              <Text style={styles.spacePillText}>{activeSpace?.name ?? 'Pessoal'}</Text>
              <ChevronDown size={14} color={tokens.dark.textSecondary} />
            </Pressable>

            <Pressable onPress={togglePrivacy} style={styles.iconPill}>
              {privacyMode ? (
                <EyeOff size={16} color={tokens.dark.textSecondary} />
              ) : (
                <Eye size={16} color={tokens.dark.textSecondary} />
              )}
            </Pressable>

            <Pressable onPress={() => router.push('/settings')} style={styles.iconPill}>
              <Settings size={16} color={tokens.dark.textSecondary} />
            </Pressable>
          </View>
        </View>

        <GlassCard>
          <Text style={styles.cardLabel}>Patrimônio líquido · {currency}</Text>
          <Text style={styles.bigAmount}>
            {formatMoney(data?.netWorthMinor ?? 0n, currency)}
          </Text>
          <View style={styles.splitRow}>
            <View style={styles.splitCol}>
              <Text style={styles.cardSub}>Receitas (mês)</Text>
              <Text style={styles.incomeText}>
                {formatMoney(data?.monthlyIncomeMinor ?? 0n, currency)}
              </Text>
            </View>
            <View style={styles.splitCol}>
              <Text style={styles.cardSub}>Gastos (mês)</Text>
              <Text style={styles.expenseText}>
                {formatMoney(data?.monthlyExpenseMinor ?? 0n, currency)}
              </Text>
            </View>
          </View>
        </GlassCard>

        <View style={styles.quickRow}>
          <Pressable onPress={() => router.push('/cards')} style={styles.quickCard}>
            <CreditCard size={16} color={tokens.dark.accent} />
            <Text style={styles.quickLabel}>Fatura atual</Text>
            <Text style={styles.quickVal}>{formatMoney(currentInvoiceTotal, currency)}</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/bills')} style={styles.quickCard}>
            <CalendarDays size={16} color={tokens.dark.accent} />
            <Text style={styles.quickLabel}>Contas & Agenda</Text>
            <Text style={styles.quickVal}>Ver próximas</Text>
          </Pressable>
        </View>

        <Pressable onPress={() => router.push('/subscriptions')} style={styles.quickCard}>
          <View style={styles.topRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Repeat size={16} color={tokens.dark.accent} />
              <Text style={styles.quickLabel}>
                Assinaturas ({data?.activeSubscriptionsCount ?? 0} ativas)
              </Text>
            </View>
            <Text style={styles.quickVal}>
              {formatMoney(data?.monthlySubscriptionsMinor ?? 0n, currency)}/mês
            </Text>
          </View>
        </Pressable>

        <View style={styles.quickRow}>
          <Pressable onPress={() => router.push('/investments')} style={styles.quickCard}>
            <TrendingUp size={16} color={tokens.dark.accent} />
            <Text style={styles.quickLabel}>Investimentos</Text>
            <Text style={styles.quickVal}>
              {formatMoney(data?.investmentsTotalMinor ?? 0n, currency)}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.push('/budgets')} style={styles.quickCard}>
            <Target size={16} color={tokens.dark.accent} />
            <Text style={styles.quickLabel}>Orçamentos & Metas</Text>
            <Text style={styles.quickVal}>
              {(data?.budgetsAlertCount ?? 0) > 0
                ? `${data?.budgetsAlertCount} alerta(s)`
                : 'Em dia'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.quickRow}>
          <Pressable onPress={() => router.push('/(tabs)/transactions')} style={[styles.addBar, { flex: 1 }]}>
            <Plus size={16} color={tokens.dark.textPrimary} />
            <Text style={styles.addBarText}>Lançar</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/ai')} style={[styles.addBar, { flex: 1 }]}>
            <Bot size={16} color={tokens.dark.accent} />
            <Text style={styles.addBarText}>Perguntar à IA</Text>
          </Pressable>
        </View>

        <Text style={styles.sectionTitle}>Últimos lançamentos</Text>
        <GlassCard>
          {data && data.recentTransactions.length > 0 ? (
            <View style={styles.txList}>
              {data.recentTransactions.map((tx) => (
                <View key={tx.id} style={styles.txRow}>
                  <View style={styles.txLeft}>
                    <Text style={styles.txTitle} numberOfLines={1}>
                      {tx.description}
                    </Text>
                    <Text style={styles.txMeta}>
                      {tx.date} · {tx.accountName}
                      {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.txAmount,
                      tx.amountMinor >= 0n && tx.kind !== 'transfer' && styles.incomeText,
                    ]}
                  >
                    {formatMoney(tx.amountMinor, tx.currency)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyText}>
              Crie uma conta na aba Contas para começar a lançar.
            </Text>
          )}
        </GlassCard>
      </ScrollView>

      <SpaceSwitcherModal
        visible={switcherVisible}
        onClose={() => setSwitcherVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.dark.canvas,
  },
  scroll: {
    padding: 16,
    paddingBottom: 110,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
    letterSpacing: -0.5,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  spacePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9999,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  spaceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  spacePillText: {
    color: tokens.dark.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  iconPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  cardLabel: {
    fontSize: 12,
    color: tokens.dark.textSecondary,
    fontWeight: '500',
  },
  bigAmount: {
    marginTop: 8,
    fontSize: 32,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.dark.borderGlass,
    flexDirection: 'row',
    gap: 16,
  },
  splitCol: {
    flex: 1,
  },
  cardSub: {
    fontSize: 11,
    color: tokens.dark.textMuted,
  },
  incomeText: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '600',
    color: tokens.dark.success,
    fontVariant: ['tabular-nums'],
  },
  expenseText: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '600',
    color: tokens.dark.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  addBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 20,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  addBarText: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickCard: {
    flex: 1,
    borderRadius: 20,
    padding: 14,
    gap: 6,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  quickLabel: {
    color: tokens.dark.textSecondary,
    fontSize: 11,
  },
  quickVal: {
    color: tokens.dark.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    marginTop: 4,
    fontSize: 17,
    fontWeight: '600',
    color: tokens.dark.textPrimary,
  },
  txList: {
    gap: 12,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  txLeft: {
    flex: 1,
  },
  txTitle: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  txMeta: {
    color: tokens.dark.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  txAmount: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  emptyText: {
    color: tokens.dark.textMuted,
    fontSize: 13,
  },
});
