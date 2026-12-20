import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import { tokens } from '@upside/ui-tokens';
import type { TransactionKind } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';

export function TransactionsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const [search, setSearch] = useState('');
  const [addVisible, setAddVisible] = useState(false);

  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const txQuery = useQuery(
    trpc.transactions.list.queryOptions({
      search: search || undefined,
      limit: 50,
      offset: 0,
    }),
  );

  const createTx = useMutation(
    trpc.transactions.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const accounts = accountsQuery.data ?? [];
  const [kind, setKind] = useState<TransactionKind>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');

  async function handleSave() {
    const firstAcc = accounts[0];
    if (!firstAcc || !description.trim()) return;
    const num = Number.parseFloat(amount.replace(',', '.')) || 0;
    await createTx.mutateAsync({
      accountId: firstAcc.id,
      kind,
      date: new Date().toISOString().slice(0, 10),
      description: description.trim(),
      amountMinor: toMinorUnits(Math.abs(num), firstAcc.currency),
    });
    setDescription('');
    setAmount('');
    setAddVisible(false);
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.title}>Lançamentos</Text>
          <Pressable onPress={() => setAddVisible(true)} style={styles.addBtn}>
            <Plus size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Search size={16} color={tokens.dark.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar descrição..."
            placeholderTextColor={tokens.dark.textMuted}
            style={styles.searchInput}
          />
        </View>

        <GlassCard>
          {(txQuery.data?.items ?? []).length === 0 ? (
            <Text style={styles.empty}>Nenhum lançamento encontrado.</Text>
          ) : (
            <View style={styles.list}>
              {(txQuery.data?.items ?? []).map((tx) => (
                <View key={tx.id} style={styles.row}>
                  <View style={styles.left}>
                    <Text style={styles.txDesc}>{tx.description}</Text>
                    <Text style={styles.txMeta}>
                      {tx.date} · {tx.accountName}
                      {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.amount,
                      tx.amountMinor >= 0n && tx.kind !== 'transfer' && styles.income,
                    ]}
                  >
                    {formatMoney(tx.amountMinor, tx.currency)}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </GlassCard>
      </ScrollView>

      <Modal visible={addVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Novo lançamento</Text>
              <Pressable onPress={() => setAddVisible(false)}>
                <X size={20} color={tokens.dark.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.kindRow}>
              {(['expense', 'income'] as const).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => setKind(k)}
                  style={[styles.kindPill, kind === k && styles.kindPillActive]}
                >
                  <Text style={styles.kindText}>{k === 'expense' ? 'Despesa' : 'Receita'}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              placeholder="Descrição (ex.: Uber)"
              placeholderTextColor={tokens.dark.textMuted}
              value={description}
              onChangeText={setDescription}
              style={styles.input}
            />
            <TextInput
              placeholder="Valor (ex.: 45.90)"
              placeholderTextColor={tokens.dark.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              style={styles.input}
            />

            <Pressable onPress={() => void handleSave()} style={styles.saveBtn}>
              <Text style={styles.saveText}>Salvar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tokens.dark.canvas },
  scroll: { padding: 16, paddingBottom: 110, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: tokens.dark.textPrimary },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: tokens.dark.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  searchInput: { flex: 1, color: tokens.dark.textPrimary, fontSize: 14 },
  list: { gap: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  left: { flex: 1 },
  txDesc: { color: tokens.dark.textPrimary, fontSize: 14, fontWeight: '600' },
  txMeta: { color: tokens.dark.textMuted, fontSize: 11, marginTop: 2 },
  amount: {
    color: tokens.dark.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  income: { color: tokens.dark.success },
  empty: { color: tokens.dark.textMuted, fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end', padding: 16 },
  modalSheet: {
    backgroundColor: '#141418',
    borderRadius: 28,
    padding: 20,
    gap: 12,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: tokens.dark.textPrimary, fontSize: 18, fontWeight: '600' },
  kindRow: { flexDirection: 'row', gap: 8 },
  kindPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9999,
    alignItems: 'center',
    backgroundColor: tokens.dark.surfaceGlass,
  },
  kindPillActive: { backgroundColor: tokens.dark.accentSoft },
  kindText: { color: tokens.dark.textPrimary, fontSize: 13, fontWeight: '600' },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: tokens.dark.textPrimary,
  },
  saveBtn: {
    backgroundColor: tokens.dark.accent,
    borderRadius: 9999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveText: { color: '#FFFFFF', fontWeight: '600' },
});
