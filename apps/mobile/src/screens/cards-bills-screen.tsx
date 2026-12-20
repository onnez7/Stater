import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import { tokens } from '@upside/ui-tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Check, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';

export function MobileCardsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const cardsQuery = useQuery(trpc.cards.list.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const payStmt = useMutation(
    trpc.cards.payStatement.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const createPurchase = useMutation(
    trpc.cards.createInstallmentPurchase.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const cards = cardsQuery.data ?? [];
  const checkingAcc = (accountsQuery.data ?? []).find((a) => a.classification === 'asset');

  const [purchaseCardId, setPurchaseCardId] = useState<string | null>(null);
  const [desc, setDesc] = useState('');
  const [total, setTotal] = useState('');
  const [slices, setSlices] = useState('1');

  async function handleAddPurchase() {
    if (!purchaseCardId || !desc.trim()) return;
    const num = Number.parseFloat(total.replace(',', '.')) || 0;
    await createPurchase.mutateAsync({
      accountId: purchaseCardId,
      description: desc.trim(),
      totalAmountMinor: toMinorUnits(Math.abs(num), 'BRL'),
      installmentCount: Math.max(1, Number(slices) || 1),
      firstDate: new Date().toISOString().slice(0, 10),
    });
    setDesc('');
    setTotal('');
    setSlices('1');
    setPurchaseCardId(null);
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>Voltar</Text>
        </Pressable>
        <Text style={styles.title}>Cartões & Faturas</Text>

        {cards.length === 0 ? (
          <GlassCard>
            <Text style={styles.muted}>
              Nenhum cartão cadastrado ainda. Crie na aba Contas ou no Web.
            </Text>
          </GlassCard>
        ) : (
          cards.map((card) => (
            <GlassCard key={card.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{card.name}</Text>
                <Text style={styles.muted}>
                  Fecha {card.closingDay} · Vence {card.dueDay}
                </Text>
              </View>
              <Text style={styles.bigAmount}>
                {formatMoney(card.currentStatement?.remainingDueMinor ?? 0n, card.currency)}
              </Text>
              <Text style={styles.muted}>
                Disponível: {formatMoney(card.availableLimitMinor, card.currency)} de{' '}
                {formatMoney(card.creditLimitMinor, card.currency)}
              </Text>

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => setPurchaseCardId(card.id)}
                  style={styles.secondaryBtn}
                >
                  <Plus size={14} color={tokens.dark.textPrimary} />
                  <Text style={styles.secondaryText}>Compra / Parcelar</Text>
                </Pressable>
                {card.currentStatement &&
                card.currentStatement.status !== 'paid' &&
                card.currentStatement.remainingDueMinor > 0n &&
                checkingAcc ? (
                  <Pressable
                    onPress={() =>
                      payStmt.mutate({
                        cardAccountId: card.id,
                        referenceMonth: card.currentStatement!.referenceMonth,
                        fromAccountId: checkingAcc.id,
                      })
                    }
                    style={styles.primaryBtn}
                  >
                    <Check size={14} color="#FFFFFF" />
                    <Text style={styles.primaryText}>Pagar fatura</Text>
                  </Pressable>
                ) : null}
              </View>
            </GlassCard>
          ))
        )}
      </ScrollView>

      <Modal visible={Boolean(purchaseCardId)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Compra parcelada</Text>
              <Pressable onPress={() => setPurchaseCardId(null)}>
                <X size={20} color={tokens.dark.textSecondary} />
              </Pressable>
            </View>
            <TextInput
              placeholder="Descrição"
              placeholderTextColor={tokens.dark.textMuted}
              value={desc}
              onChangeText={setDesc}
              style={styles.input}
            />
            <TextInput
              placeholder="Valor total (ex.: 600.00)"
              placeholderTextColor={tokens.dark.textMuted}
              keyboardType="decimal-pad"
              value={total}
              onChangeText={setTotal}
              style={styles.input}
            />
            <TextInput
              placeholder="Parcelas (ex.: 3)"
              placeholderTextColor={tokens.dark.textMuted}
              keyboardType="number-pad"
              value={slices}
              onChangeText={setSlices}
              style={styles.input}
            />
            <Pressable onPress={() => void handleAddPurchase()} style={styles.saveBtn}>
              <Text style={styles.saveText}>Lançar compra</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export function MobileBillsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const billsQuery = useQuery(trpc.bills.list.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const markPaid = useMutation(
    trpc.bills.markPaid.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const checkingAcc = (accountsQuery.data ?? []).find((a) => a.classification === 'asset');

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>Voltar</Text>
        </Pressable>
        <Text style={styles.title}>Contas a Pagar & Receber</Text>

        <GlassCard style={styles.card}>
          {(billsQuery.data ?? []).length === 0 ? (
            <Text style={styles.muted}>Nenhuma conta agendada.</Text>
          ) : (
            (billsQuery.data ?? []).map((bill) => (
              <View key={bill.id} style={styles.billRow}>
                <View style={styles.billLeft}>
                  <Text style={styles.cardTitle}>{bill.title}</Text>
                  <Text style={styles.muted}>
                    {bill.dueDate} · {bill.status}
                  </Text>
                </View>
                <View style={styles.billRight}>
                  <Text style={styles.billAmount}>
                    {formatMoney(
                      bill.kind === 'payable' ? -bill.amountMinor : bill.amountMinor,
                      bill.currency,
                    )}
                  </Text>
                  {bill.status !== 'paid' ? (
                    <Pressable
                      onPress={() =>
                        markPaid.mutate({
                          id: bill.id,
                          accountId: bill.accountId ?? checkingAcc?.id,
                          createTransaction: Boolean(bill.accountId ?? checkingAcc?.id),
                        })
                      }
                      style={styles.payMini}
                    >
                      <Check size={14} color="#FFFFFF" />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tokens.dark.canvas },
  scroll: { padding: 16, gap: 14 },
  backText: { color: tokens.dark.accent, fontSize: 14, fontWeight: '600' },
  title: { fontSize: 26, fontWeight: '700', color: tokens.dark.textPrimary },
  card: { gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: tokens.dark.textPrimary, fontSize: 15, fontWeight: '600' },
  muted: { color: tokens.dark.textMuted, fontSize: 12 },
  bigAmount: {
    fontSize: 26,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  secondaryText: { color: tokens.dark.textPrimary, fontSize: 12, fontWeight: '600' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9999,
    backgroundColor: tokens.dark.accent,
  },
  primaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  billLeft: { flex: 1 },
  billRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  billAmount: { color: tokens.dark.textPrimary, fontWeight: '600', fontVariant: ['tabular-nums'] },
  payMini: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.dark.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end', padding: 16 },
  modalSheet: {
    backgroundColor: '#141418',
    borderRadius: 28,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
  },
  modalTitle: { color: tokens.dark.textPrimary, fontSize: 18, fontWeight: '600' },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: tokens.dark.textPrimary,
  },
  saveBtn: { backgroundColor: tokens.dark.accent, borderRadius: 9999, paddingVertical: 13, alignItems: 'center' },
  saveText: { color: '#FFFFFF', fontWeight: '600' },
});
