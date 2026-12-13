import { useTRPC } from '@stater/api-client';
import { toMinorUnits } from '@stater/core';
import { useFormatMoney } from '@stater/shared-hooks';
import { tokens } from '@stater/ui-tokens';
import type { AccountType } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react-native';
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

export function AccountsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const createAccount = useMutation(
    trpc.accounts.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [addVisible, setAddVisible] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [balance, setBalance] = useState('0');

  async function handleCreate() {
    if (!name.trim()) return;
    const num = Number.parseFloat(balance.replace(',', '.')) || 0;
    await createAccount.mutateAsync({
      name: name.trim(),
      type,
      currency: 'BRL',
      balanceMinor: toMinorUnits(num, 'BRL'),
    });
    setName('');
    setBalance('0');
    setAddVisible(false);
  }

  const accounts = accountsQuery.data ?? [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.title}>Contas</Text>
          <Pressable onPress={() => setAddVisible(true)} style={styles.addBtn}>
            <Plus size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <GlassCard>
          {accounts.length === 0 ? (
            <Text style={styles.empty}>Nenhuma conta cadastrada ainda.</Text>
          ) : (
            <View style={styles.list}>
              {accounts.map((acc) => (
                <View key={acc.id} style={styles.row}>
                  <View style={styles.left}>
                    <View style={[styles.dot, { backgroundColor: acc.color }]} />
                    <View>
                      <Text style={styles.accName}>{acc.name}</Text>
                      <Text style={styles.accMeta}>
                        {acc.type} · {acc.currency}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.amount,
                      acc.classification === 'liability' && styles.liability,
                    ]}
                  >
                    {formatMoney(acc.balanceMinor, acc.currency)}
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
              <Text style={styles.modalTitle}>Nova conta</Text>
              <Pressable onPress={() => setAddVisible(false)}>
                <X size={20} color={tokens.dark.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.typeRow}>
              {(['checking', 'credit_card', 'investment'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setType(t)}
                  style={[styles.typePill, type === t && styles.typePillActive]}
                >
                  <Text style={styles.typeText}>
                    {t === 'checking' ? 'Conta' : t === 'credit_card' ? 'Cartão' : 'Invest.'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              placeholder="Nome (ex.: Nubank)"
              placeholderTextColor={tokens.dark.textMuted}
              value={name}
              onChangeText={setName}
              style={styles.input}
            />
            <TextInput
              placeholder="Saldo inicial (ex.: 1500.00)"
              placeholderTextColor={tokens.dark.textMuted}
              keyboardType="numbers-and-punctuation"
              value={balance}
              onChangeText={setBalance}
              style={styles.input}
            />

            <Pressable onPress={() => void handleCreate()} style={styles.saveBtn}>
              <Text style={styles.saveText}>Criar conta</Text>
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
  list: { gap: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  accName: { color: tokens.dark.textPrimary, fontSize: 15, fontWeight: '600' },
  accMeta: { color: tokens.dark.textMuted, fontSize: 11 },
  amount: {
    color: tokens.dark.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  liability: { color: tokens.dark.danger },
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
  typeRow: { flexDirection: 'row', gap: 8 },
  typePill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9999,
    alignItems: 'center',
    backgroundColor: tokens.dark.surfaceGlass,
  },
  typePillActive: { backgroundColor: tokens.dark.accentSoft },
  typeText: { color: tokens.dark.textPrimary, fontSize: 12, fontWeight: '600' },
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
