import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type { AccountType } from '@upside/validators';
import { IconArrowUpRight, IconPlus, IconX } from '@tabler/icons-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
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
import { InstitutionLogo } from '@/components/institution-logo';
import { useAppTheme } from '@/lib/theme';

export function AccountsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const { palette } = useAppTheme();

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
  const banking = accounts.filter(
    (a) => a.classification === 'asset' && a.type !== 'investment' && a.type !== 'crypto',
  );
  const investments = accounts.filter((a) => a.type === 'investment' || a.type === 'crypto');
  const liabilities = accounts.filter((a) => a.classification === 'liability');

  function renderList(items: typeof accounts) {
    return (
      <View style={styles.list}>
        {items.map((acc) => (
          <View key={acc.id} style={styles.row}>
            <View style={styles.left}>
              <InstitutionLogo
                name={acc.institution || acc.name}
                logoUrl={acc.logoUrl}
                color={acc.color}
                size={38}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.accName, { color: palette.textPrimary }]} numberOfLines={1}>
                  {acc.name}
                </Text>
                <Text style={[styles.accMeta, { color: palette.textMuted }]}>
                  {acc.type} · {acc.currency}
                  {acc.institution ? ` · ${acc.institution}` : ''}
                </Text>
              </View>
            </View>
            <Text style={[styles.amount, { color: palette.textPrimary }]}>
              {formatMoney(acc.balanceMinor, acc.currency)}
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.surfacePage }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Contas</Text>
          <Pressable
            onPress={() => setAddVisible(true)}
            accessibilityLabel="Adicionar conta"
            style={[styles.addBtn, { backgroundColor: palette.actionPrimary }]}
          >
            <IconPlus size={20} color={palette.textOnAccent} />
          </Pressable>
        </View>

        <GlassCard>
          <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
            Contas Bancárias ({banking.length})
          </Text>
          {banking.length === 0 ? (
            <Text style={[styles.empty, { color: palette.textMuted }]}>
              Nenhuma conta bancária cadastrada ainda.
            </Text>
          ) : (
            renderList(banking)
          )}
        </GlassCard>

        <GlassCard>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
              Investimentos & Corretoras ({investments.length})
            </Text>
            <Pressable
              onPress={() => router.push('/investments')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <Text style={{ color: palette.textAccent, fontSize: 12, fontWeight: '600' }}>
                Abrir
              </Text>
              <IconArrowUpRight size={14} color={palette.textAccent} />
            </Pressable>
          </View>
          {investments.length === 0 ? (
            <Text style={[styles.empty, { color: palette.textMuted }]}>
              BTG Investimentos, C6 Investimentos e Avenue aparecem aqui.
            </Text>
          ) : (
            renderList(investments)
          )}
        </GlassCard>

        {liabilities.length > 0 ? (
          <GlassCard>
            <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
              Cartões & Passivos ({liabilities.length})
            </Text>
            {renderList(liabilities)}
          </GlassCard>
        ) : null}
      </ScrollView>

      <Modal visible={addVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Nova conta</Text>
              <Pressable onPress={() => setAddVisible(false)}>
                <IconX size={20} color={palette.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.typeRow}>
              {(['checking', 'credit_card', 'investment'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setType(t)}
                  style={[
                    styles.typePill,
                    { backgroundColor: type === t ? palette.actionPrimary : palette.surfaceElevated },
                  ]}
                >
                  <Text
                    style={[
                      styles.typeText,
                      { color: type === t ? palette.textOnAccent : palette.textPrimary },
                    ]}
                  >
                    {t === 'checking' ? 'Conta' : t === 'credit_card' ? 'Cartão' : 'Invest.'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              placeholder="Nome (ex.: Nubank, BTG Investimentos)"
              placeholderTextColor={palette.textMuted}
              value={name}
              onChangeText={setName}
              style={[
                styles.input,
                {
                  borderColor: palette.borderDefault,
                  backgroundColor: palette.surfaceElevated,
                  color: palette.textPrimary,
                },
              ]}
            />
            <TextInput
              placeholder="Saldo inicial (ex.: 1500.00)"
              placeholderTextColor={palette.textMuted}
              keyboardType="numbers-and-punctuation"
              value={balance}
              onChangeText={setBalance}
              style={[
                styles.input,
                {
                  borderColor: palette.borderDefault,
                  backgroundColor: palette.surfaceElevated,
                  color: palette.textPrimary,
                },
              ]}
            />

            <Pressable
              onPress={() => void handleCreate()}
              style={[styles.saveBtn, { backgroundColor: palette.actionPrimary }]}
            >
              <Text style={[styles.saveText, { color: palette.textOnAccent }]}>Criar conta</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 115, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '700' },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', marginBottom: 12 },
  list: { gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  accName: { fontSize: 15, fontWeight: '600' },
  accMeta: { fontSize: 11, marginTop: 1 },
  amount: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end', padding: 16 },
  modalSheet: { borderRadius: 24, padding: 20, gap: 12, borderWidth: 1 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 18, fontWeight: '600' },
  typeRow: { flexDirection: 'row', gap: 8 },
  typePill: { flex: 1, minHeight: 40, borderRadius: 9999, alignItems: 'center', justifyContent: 'center' },
  typeText: { fontSize: 12, fontWeight: '600' },
  input: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12 },
  saveBtn: { minHeight: 46, borderRadius: 9999, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontWeight: '600', fontSize: 15 },
});
