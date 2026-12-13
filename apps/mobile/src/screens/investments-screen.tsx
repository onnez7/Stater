import { useTRPC } from '@stater/api-client';
import { useFormatMoney } from '@stater/shared-hooks';
import { tokens } from '@stater/ui-tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { RefreshCw, TrendingUp } from 'lucide-react-native';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';

export function MobileInvestmentsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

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
  const connections = connectionsQuery.data ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>
          <Pressable
            onPress={() => refreshQuotes.mutate()}
            disabled={refreshQuotes.isPending}
            style={styles.pillBtn}
          >
            <RefreshCw size={14} color="#FFF" />
            <Text style={styles.pillBtnText}>
              {refreshQuotes.isPending ? 'Atualizando...' : 'Cotações'}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.title}>Investimentos & Cripto</Text>

        <GlassCard>
          <Text style={styles.muted}>Patrimônio investido</Text>
          <Text style={styles.bigAmount}>
            {formatMoney(portfolio?.totalValueMinor ?? 0n, baseCurr)}
          </Text>
          <View style={styles.splitRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mutedSmall}>Resultado</Text>
              <Text
                style={[
                  styles.subVal,
                  {
                    color:
                      (portfolio?.unrealizedGainMinor ?? 0n) >= 0n ? '#2BD97C' : '#FF8A98',
                  },
                ]}
              >
                {formatMoney(portfolio?.unrealizedGainMinor ?? 0n, baseCurr)} (
                {portfolio?.unrealizedGainPct ?? 0}%)
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.mutedSmall}>Cripto</Text>
              <Text style={styles.subVal}>
                {formatMoney(portfolio?.cryptoTotalMinor ?? 0n, baseCurr)}
              </Text>
            </View>
          </View>
        </GlassCard>

        {connections.length > 0 ? (
          <GlassCard>
            <Text style={styles.sectionTitle}>Corretoras & Exterior</Text>
            <View style={{ gap: 8, marginTop: 8 }}>
              {connections.map((c) => (
                <View key={c.id} style={styles.rowBetween}>
                  <Text style={styles.rowTitle}>{c.label}</Text>
                  <Text style={styles.mutedSmall}>
                    {c.readOnlyVerified ? 'Somente leitura ✓' : c.status}
                  </Text>
                </View>
              ))}
            </View>
          </GlassCard>
        ) : null}

        <GlassCard>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Carteira ({positions.length})</Text>
            <TrendingUp size={15} color={tokens.dark.accent} />
          </View>
          {positions.length === 0 ? (
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Cadastre ativos ou conecte Binance / Mercado Bitcoin / Wise pelo app Web.
            </Text>
          ) : (
            <View style={{ gap: 12, marginTop: 10 }}>
              {positions.map((pos) => (
                <View key={pos.id} style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{pos.ticker}</Text>
                    <Text style={styles.mutedSmall} numberOfLines={1}>
                      {pos.name} · Qtd {pos.quantity}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.rowTitle}>
                      {formatMoney(pos.valueSpaceMinor, baseCurr)}
                    </Text>
                    <Text
                      style={[
                        styles.mutedSmall,
                        { color: pos.gainPct >= 0 ? '#2BD97C' : '#FF8A98' },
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
  container: { flex: 1, backgroundColor: tokens.dark.canvas },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backText: { color: tokens.dark.accent, fontSize: 15, fontWeight: '600' },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pillBtnText: { color: '#FFF', fontSize: 12, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700', color: tokens.dark.textPrimary },
  muted: { color: tokens.dark.textSecondary, fontSize: 13 },
  mutedSmall: { color: tokens.dark.textMuted, fontSize: 11 },
  bigAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
    marginTop: 6,
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: tokens.dark.borderGlass,
  },
  subVal: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: { color: tokens.dark.textPrimary, fontSize: 15, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
