import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney } from '@upside/shared-hooks';
import { IconRefresh, IconTrendingUp } from '@tabler/icons-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { InstitutionLogo } from '@/components/institution-logo';
import { useAppTheme } from '@/lib/theme';

export function MobileInvestmentsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const { palette } = useAppTheme();

  const portfolioQuery = useQuery(trpc.investments.portfolio.queryOptions());
  const connectionsQuery = useQuery(trpc.investments.listConnections.queryOptions());
  const refreshQuotes = useMutation(
    trpc.investments.refreshQuotes.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const portfolio = portfolioQuery.data;
  const baseCurr = portfolio?.spaceCurrency ?? 'BRL';
  const positions = portfolio?.positions ?? [];
  const investmentAccounts = portfolio?.investmentAccounts ?? [];
  const connections = connectionsQuery.data ?? [];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.surfacePage }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={[styles.backText, { color: palette.textAccent }]}>Voltar</Text>
          </Pressable>
          <Pressable
            onPress={() => refreshQuotes.mutate()}
            disabled={refreshQuotes.isPending}
            style={[
              styles.pillBtn,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <IconRefresh size={14} color={palette.textPrimary} />
            <Text style={[styles.pillBtnText, { color: palette.textPrimary }]}>
              {refreshQuotes.isPending ? 'Atualizando...' : 'Cotações'}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.title, { color: palette.textPrimary }]}>Investimentos & Cripto</Text>

        <GlassCard>
          <Text style={[styles.muted, { color: palette.textSecondary }]}>Patrimônio investido</Text>
          <Text style={[styles.bigAmount, { color: palette.textPrimary }]}>
            {formatMoney(
              portfolio?.totalWithBrokerageCashMinor ?? portfolio?.totalValueMinor ?? 0n,
              baseCurr,
            )}
          </Text>
          <View style={[styles.splitRow, { borderTopColor: palette.borderSubtle }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.mutedSmall, { color: palette.textMuted }]}>Resultado</Text>
              <Text
                style={[
                  styles.subVal,
                  {
                    color:
                      (portfolio?.unrealizedGainMinor ?? 0n) >= 0n
                        ? palette.statusSuccess
                        : palette.statusError,
                  },
                ]}
              >
                {formatMoney(portfolio?.unrealizedGainMinor ?? 0n, baseCurr)} (
                {portfolio?.unrealizedGainPct ?? 0}%)
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.mutedSmall, { color: palette.textMuted }]}>Cripto</Text>
              <Text style={[styles.subVal, { color: palette.textPrimary }]}>
                {formatMoney(portfolio?.cryptoTotalMinor ?? 0n, baseCurr)}
              </Text>
            </View>
          </View>
        </GlassCard>

        {investmentAccounts.length > 0 ? (
          <GlassCard>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              Contas & Corretoras ({investmentAccounts.length})
            </Text>
            <View style={{ gap: 10, marginTop: 10 }}>
              {investmentAccounts.map((acc) => (
                <View key={acc.id} style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                    <InstitutionLogo
                      name={acc.institution || acc.name}
                      logoUrl={acc.logoUrl}
                      color={acc.color}
                      size={34}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: palette.textPrimary }]} numberOfLines={1}>
                        {acc.name}
                      </Text>
                      <Text style={[styles.mutedSmall, { color: palette.textMuted }]}>
                        {acc.institution || 'Corretora'} · {acc.currency}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>
                    {formatMoney(acc.balanceMinor, acc.currency)}
                  </Text>
                </View>
              ))}
            </View>
          </GlassCard>
        ) : null}

        {connections.length > 0 ? (
          <GlassCard>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              Exchanges conectadas
            </Text>
            <View style={{ gap: 8, marginTop: 8 }}>
              {connections.map((c) => (
                <View key={c.id} style={styles.rowBetween}>
                  <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>{c.label}</Text>
                  <Text style={[styles.mutedSmall, { color: palette.textMuted }]}>
                    {c.readOnlyVerified ? 'Somente leitura ✓' : c.status}
                  </Text>
                </View>
              ))}
            </View>
          </GlassCard>
        ) : null}

        <GlassCard>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              Carteira ({positions.length})
            </Text>
            <IconTrendingUp size={16} color={palette.actionPrimary} />
          </View>
          {positions.length === 0 ? (
            <Text style={[styles.muted, { color: palette.textSecondary, marginTop: 8 }]}>
              Conecte BTG, C6, Avenue (Pluggy), Binance ou Mercado Bitcoin para ver seus ativos aqui.
            </Text>
          ) : (
            <View style={{ gap: 12, marginTop: 10 }}>
              {positions.map((pos) => (
                <View key={pos.id} style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>
                      {pos.ticker}
                    </Text>
                    <Text style={[styles.mutedSmall, { color: palette.textMuted }]} numberOfLines={1}>
                      {pos.name} · Qtd {pos.quantity}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.rowTitle, { color: palette.textPrimary }]}>
                      {formatMoney(pos.valueSpaceMinor, baseCurr)}
                    </Text>
                    <Text
                      style={[
                        styles.mutedSmall,
                        { color: pos.gainPct >= 0 ? palette.statusSuccess : palette.statusError },
                      ]}
                    >
                      {pos.gainPct >= 0 ? '+' : ''}
                      {pos.gainPct}%
                    </Text>
                  </View>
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
  container: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backText: { fontSize: 15, fontWeight: '600' },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pillBtnText: { fontSize: 12, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700' },
  muted: { fontSize: 13 },
  mutedSmall: { fontSize: 11 },
  bigAmount: {
    fontSize: 30,
    fontWeight: '700',
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  subVal: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rowTitle: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
