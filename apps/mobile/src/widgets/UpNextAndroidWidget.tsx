import { formatMoney } from '@upside/core';
import type { Currency } from '@upside/validators';
import { StyleSheet, Text, View } from 'react-native';
import type { WidgetSnapshotPayload } from '@/lib/widget-sync';

/**
 * Shared layout preview / Android AppWidget renderer for Upside "Patrimônio & Próximas Assinaturas".
 */
export function UpNextAndroidWidget({ snapshot }: { snapshot: WidgetSnapshotPayload | null }) {
  const currency = (snapshot?.currency ?? 'BRL') as Currency;
  const netWorth = BigInt(snapshot?.netWorthMinor ?? '0');

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>Upside</Text>
        <Text style={styles.badge}>{snapshot?.activeSubscriptionsCount ?? 0} assinaturas</Text>
      </View>

      <Text style={styles.amount}>{formatMoney(netWorth, currency)}</Text>

      <View style={styles.divider} />

      {(snapshot?.upcomingSubscriptions ?? []).slice(0, 3).map((sub) => (
        <View key={sub.id} style={styles.row}>
          <Text style={styles.subName} numberOfLines={1}>
            {sub.name}
          </Text>
          <Text style={styles.subVal}>
            {formatMoney(BigInt(sub.amountMinor), sub.currency as Currency)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#121212',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    padding: 16,
    gap: 8,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: '#F26B21', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  badge: { color: '#A6A6A6', fontSize: 11 },
  amount: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  subName: { color: '#FFFFFF', fontSize: 12, fontWeight: '500', flex: 1 },
  subVal: { color: '#A6A6A6', fontSize: 12, fontVariant: ['tabular-nums'] },
});
