import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney } from '@upside/shared-hooks';
import { tokens } from '@upside/ui-tokens';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Target } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';

export function MobileBudgetsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const formatMoney = useFormatMoney();

  const budgetsQuery = useQuery(trpc.budgets.summary.queryOptions());
  const goalsQuery = useQuery(trpc.budgets.listGoals.queryOptions());

  const summary = budgetsQuery.data;
  const baseCurr = summary?.spaceCurrency ?? 'BRL';
  const goals = goalsQuery.data ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>Voltar</Text>
        </Pressable>
        <Text style={styles.title}>Orçamentos & Metas</Text>

        <GlassCard>
          <Text style={styles.sectionTitle}>Orçamentos ({summary?.yearMonth ?? ''})</Text>
          {(summary?.items.length ?? 0) === 0 ? (
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Nenhum orçamento definido ainda. Configure limites por categoria no app Web.
            </Text>
          ) : (
            <View style={{ gap: 12, marginTop: 10 }}>
              {summary?.items.map((item) => (
                <View key={item.id} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.rowTitle}>{item.categoryName}</Text>
                    <Text style={styles.mutedSmall}>
                      {formatMoney(item.spentMinor, baseCurr)} /{' '}
                      {formatMoney(item.effectiveLimitMinor, baseCurr)} ({item.percentUsed}%)
                    </Text>
                  </View>
                  <View style={styles.progressBg}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${Math.min(100, item.percentUsed)}%`,
                          backgroundColor:
                            item.status === 'exceeded'
                              ? '#FF5468'
                              : item.status === 'warning'
                                ? '#F59E0B'
                                : '#2BD97C',
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </GlassCard>

        <GlassCard>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Metas ({goals.length})</Text>
            <Target size={15} color={tokens.dark.accent} />
          </View>
          {goals.length === 0 ? (
            <Text style={[styles.muted, { marginTop: 8 }]}>Nenhuma meta cadastrada ainda.</Text>
          ) : (
            <View style={{ gap: 12, marginTop: 10 }}>
              {goals.map((g) => (
                <View key={g.id} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.rowTitle}>{g.name}</Text>
                    <Text style={styles.mutedSmall}>{g.progressPct}%</Text>
                  </View>
                  <View style={styles.progressBg}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${g.progressPct}%`, backgroundColor: g.color },
                      ]}
                    />
                  </View>
                  <Text style={styles.mutedSmall}>
                    {formatMoney(g.effectiveCurrentMinor, g.currency)} de{' '}
                    {formatMoney(g.targetAmountMinor, g.currency)}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tokens.dark.canvas },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  backText: { color: tokens.dark.accent, fontSize: 15, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700', color: tokens.dark.textPrimary },
  sectionTitle: { color: tokens.dark.textPrimary, fontSize: 15, fontWeight: '600' },
  muted: { color: tokens.dark.textSecondary, fontSize: 13 },
  mutedSmall: { color: tokens.dark.textMuted, fontSize: 11, fontVariant: ['tabular-nums'] },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: { color: tokens.dark.textPrimary, fontSize: 14, fontWeight: '600' },
  progressBg: {
    height: 7,
    borderRadius: 9999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 9999 },
});
