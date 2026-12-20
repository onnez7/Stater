import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney } from '@upside/shared-hooks';
import { IconSparkles } from '@tabler/icons-react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { useAppTheme } from '@/lib/theme';

export function YearInReviewScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const formatMoney = useFormatMoney();
  const { palette } = useAppTheme();
  const [year, setYear] = useState(() => new Date().getFullYear());

  const reviewQuery = useQuery(trpc.reports.yearInReview.queryOptions({ year }));
  const data = reviewQuery.data;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.surfacePage }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={[styles.backText, { color: palette.textAccent }]}>Voltar</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[year - 1, year, year + 1].map((yr) => (
              <Pressable
                key={yr}
                onPress={() => setYear(yr)}
                style={[
                  styles.yearPill,
                  {
                    backgroundColor: yr === year ? palette.actionPrimary : palette.surfaceCard,
                    borderColor: palette.borderDefault,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: yr === year ? palette.textOnAccent : palette.textPrimary,
                  }}
                >
                  {yr}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View
          style={[
            styles.heroCard,
            { backgroundColor: palette.surfaceHeroSolid, borderColor: palette.borderDefault },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <IconSparkles size={16} color={palette.heroTextPrimary} />
            <Text style={[styles.heroEyebrow, { color: palette.heroTextSecondary }]}>
              RETROSPECTIVA {year}
            </Text>
          </View>
          <Text style={[styles.heroTitle, { color: palette.heroTextPrimary }]}>
            {data
              ? `Taxa de economia: ${data.savingsRatePct}%`
              : 'Carregando seu resumo anual...'}
          </Text>
          {data ? (
            <Text style={[styles.heroSub, { color: palette.heroTextSecondary }]}>
              {data.transactionsCount} lançamentos registrados · Patrimônio atual:{' '}
              {formatMoney(data.netWorthMinor, data.currency)}
            </Text>
          ) : null}
        </View>

        {data ? (
          <>
            <View style={styles.gridRow}>
              <GlassCard style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.textMuted }]}>Receitas</Text>
                <Text style={[styles.val, { color: palette.statusSuccess }]}>
                  {formatMoney(data.totalIncomeMinor, data.currency)}
                </Text>
              </GlassCard>
              <GlassCard style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.textMuted }]}>Despesas</Text>
                <Text style={[styles.val, { color: palette.textPrimary }]}>
                  {formatMoney(data.totalExpenseMinor, data.currency)}
                </Text>
              </GlassCard>
            </View>

            <GlassCard>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                Top Categorias de {year}
              </Text>
              <View style={{ gap: 10, marginTop: 10 }}>
                {data.topCategories.length === 0 ? (
                  <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                    Nenhuma despesa encontrada neste ano.
                  </Text>
                ) : (
                  data.topCategories.map((c) => (
                    <View key={c.categoryName} style={{ gap: 4 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                          {c.categoryName}
                        </Text>
                        <Text
                          style={{
                            color: palette.textSecondary,
                            fontSize: 12,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {formatMoney(c.amountMinor, data.currency)} ({c.sharePct}%)
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.barBg,
                          { backgroundColor: palette.surfaceElevated },
                        ]}
                      >
                        <View
                          style={[
                            styles.barFill,
                            { width: `${Math.max(4, c.sharePct)}%`, backgroundColor: c.color },
                          ]}
                        />
                      </View>
                    </View>
                  ))
                )}
              </View>
            </GlassCard>

            <GlassCard>
              <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
                Destaques do Ano
              </Text>
              <View style={{ gap: 8, marginTop: 10 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>Melhor mês</Text>
                  <Text style={{ color: palette.statusSuccess, fontSize: 13, fontWeight: '600' }}>
                    {data.bestSavingMonth
                      ? `${data.bestSavingMonth.month} · ${formatMoney(data.bestSavingMonth.netMinor, data.currency)}`
                      : '—'}
                  </Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>Assinaturas / ano</Text>
                  <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    {formatMoney(data.activeSubscriptionsAnnualMinor, data.currency)}
                  </Text>
                </View>
                {data.biggestExpense ? (
                  <View style={styles.rowBetween}>
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>Maior gasto</Text>
                    <Text
                      style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}
                      numberOfLines={1}
                    >
                      {data.biggestExpense.description}
                    </Text>
                  </View>
                ) : null}
              </View>
            </GlassCard>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backText: { fontSize: 15, fontWeight: '600' },
  yearPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9999,
    borderWidth: 1,
  },
  heroCard: { borderRadius: 24, borderWidth: 1, padding: 20, gap: 8 },
  heroEyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  heroTitle: { fontSize: 26, fontWeight: '700' },
  heroSub: { fontSize: 13 },
  gridRow: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 11 },
  val: { fontSize: 17, fontWeight: '700', marginTop: 4, fontVariant: ['tabular-nums'] },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  barBg: { height: 7, borderRadius: 9999, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 9999 },
});
