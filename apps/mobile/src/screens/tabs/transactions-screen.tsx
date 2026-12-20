import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type { SemanticThemePalette } from '@upside/ui-tokens';
import { useAppTheme } from '@/lib/theme';
import type { TransactionKind } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react-native';
import { Fragment, useState, useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { usePrivacyMode } from '@upside/shared-hooks';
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

export function TransactionsScreen() {
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const [search, setSearch] = useState('');
  const [addVisible, setAddVisible] = useState(false);

  const { add } = useLocalSearchParams<{ add?: string }>();
  const { privacyMode } = usePrivacyMode();
  const [filter, setFilter] = useState('Todas');
  const [accountId, setAccountId] = useState('');
  useEffect(() => {
    if (add) setAddVisible(true);
  }, [add]);
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const txQuery = useQuery(
    trpc.transactions.list.queryOptions({
      search: search || undefined,
      kind:
        filter === 'Entradas'
          ? 'income'
          : filter === 'Saídas'
            ? 'expense'
            : filter === 'Transferências'
              ? 'transfer'
              : undefined,
      limit: 100,
      offset: 0,
    }),
  );

  const createTx = useMutation(
    trpc.transactions.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const items = (txQuery.data?.items ?? []).filter((t) => filter !== 'Assinaturas' || t.subscriptionId);
  const accounts = accountsQuery.data ?? [];
  const [kind, setKind] = useState<TransactionKind>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');

  async function handleSave() {
    const firstAcc = accounts.find((acc) => acc.id === accountId) ?? accounts[0];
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
          <Text style={styles.title}>Transações</Text>
          <Pressable onPress={() => setAddVisible(true)} style={styles.addBtn}>
            <Plus size={18} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Search size={16} color={palette.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar descrição..."
            placeholderTextColor={palette.textMuted}
            style={styles.searchInput}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {['Todas', 'Entradas', 'Saídas', 'Transferências', 'Assinaturas'].map((label) => (
            <Pressable
              key={label}
              onPress={() => setFilter(label)}
              style={[styles.kindPill, filter === label && styles.kindPillActive]}
            >
              <Text style={styles.kindText}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <GlassCard>
          {txQuery.isPending ? (
            <Text style={styles.empty}>Carregando…</Text>
          ) : txQuery.isError ? (
            <Pressable onPress={() => void txQuery.refetch()}>
              <Text style={styles.empty}>Tentar novamente</Text>
            </Pressable>
          ) : items.length === 0 ? (
            <Text style={styles.empty}>Nenhum lançamento encontrado.</Text>
          ) : (
            <View style={styles.list}>
              {items.map((tx, index) => (
                <Fragment key={tx.id}>
                  {items[index - 1]?.date !== tx.date && (
                    <Text style={styles.txMeta}>{tx.date.split('-').reverse().join('/')}</Text>
                  )}
                  <View style={styles.row}>
                    <InstitutionLogo size={24} name={tx.accountName} logoUrl={tx.accountLogoUrl} />
                    <View style={styles.left}>
                      <Text style={styles.txDesc}>{tx.description}</Text>
                      <Text style={styles.txMeta}>
                        {tx.subscriptionId&&tx.status==='posted'?'Assinatura paga · ':''}{tx.accountName}
                        {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.amount,
                        tx.amountMinor >= 0n && tx.kind !== 'transfer' && styles.income,
                      ]}
                    >
                      {privacyMode ? '••••' : formatMoney(tx.amountMinor, tx.currency)}
                    </Text>
                  </View>
                </Fragment>
              ))}
            </View>
          )}
        </GlassCard>
      </ScrollView>

      <Modal
        onRequestClose={() => setAddVisible(false)}
        visible={addVisible}
        transparent
        animationType="slide"
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Novo lançamento</Text>
              <Pressable onPress={() => setAddVisible(false)}>
                <X size={20} color={palette.textSecondary} />
              </Pressable>
            </View>

            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {accounts.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => setAccountId(a.id)}
                  style={[
                    styles.kindPill,
                    (accountId || accounts[0]?.id) === a.id && styles.kindPillActive,
                  ]}
                >
                  <Text style={styles.kindText}>{a.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {!accounts.length && <Text style={styles.empty}>Cadastre uma conta antes de lançar.</Text>}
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
              placeholderTextColor={palette.textMuted}
              value={description}
              onChangeText={setDescription}
              style={styles.input}
            />
            <TextInput
              placeholder="Valor (ex.: 45.90)"
              placeholderTextColor={palette.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
              style={styles.input}
            />

            {createTx.isError && (
              <Text style={styles.empty}>Não foi possível salvar. Confira os dados.</Text>
            )}
            <Pressable
              disabled={
                createTx.isPending ||
                !accounts.length ||
                !description.trim() ||
                !(Number(amount.replace(',', '.')) > 0)
              }
              onPress={() => void handleSave().catch(() => undefined)}
              style={styles.saveBtn}
            >
              <Text style={styles.saveText}>{createTx.isPending ? 'Salvando…' : 'Salvar'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (palette: SemanticThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.surfacePage },
    scroll: { padding: 16, paddingBottom: 110, gap: 14 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    title: { fontSize: 28, fontWeight: '700', color: palette.textPrimary },
    addBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: palette.actionPrimary,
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
      backgroundColor: palette.surfaceElevated,
      borderWidth: 1,
      borderColor: palette.borderDefault,
    },
    searchInput: { flex: 1, color: palette.textPrimary, fontSize: 14 },
    list: { gap: 14 },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    left: { flex: 1 },
    txDesc: { color: palette.textPrimary, fontSize: 14, fontWeight: '600' },
    txMeta: { color: palette.textMuted, fontSize: 11, marginTop: 2 },
    amount: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: '600',
      fontVariant: ['tabular-nums'],
    },
    income: { color: palette.statusSuccess },
    empty: { color: palette.textMuted, fontSize: 13 },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.75)',
      justifyContent: 'flex-end',
      padding: 16,
    },
    modalSheet: {
      backgroundColor: palette.surfaceCard,
      borderRadius: 28,
      padding: 20,
      gap: 12,
      borderWidth: 1,
      borderColor: palette.borderDefault,
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    modalTitle: { color: palette.textPrimary, fontSize: 18, fontWeight: '600' },
    kindRow: { flexDirection: 'row', gap: 8 },
    kindPill: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 9999,
      alignItems: 'center',
      backgroundColor: palette.surfaceElevated,
    },
    kindPillActive: { backgroundColor: palette.accentSoft },
    kindText: { color: palette.textPrimary, fontSize: 13, fontWeight: '600' },
    input: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.borderDefault,
      backgroundColor: 'rgba(255,255,255,0.05)',
      paddingHorizontal: 14,
      paddingVertical: 11,
      color: palette.textPrimary,
    },
    saveBtn: {
      backgroundColor: palette.actionPrimary,
      borderRadius: 9999,
      paddingVertical: 13,
      alignItems: 'center',
    },
    saveText: { color: '#FFFFFF', fontWeight: '600' },
  });
