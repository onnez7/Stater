import { useTRPC } from '@stater/api-client';
import { useMe, usePrivacyMode } from '@stater/shared-hooks';
import { tokens } from '@stater/ui-tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { getBiometricLockEnabled, setBiometricLockEnabled } from '@/components/biometric-gate';
import { GlassCard } from '@/components/glass-card';
import { authClient } from '@/lib/auth-client';

export function SettingsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const [biometric, setBiometric] = useState(false);

  const pluggyConfigQuery = useQuery(trpc.pluggy.getConfig.queryOptions());
  const createConnectToken = useMutation(trpc.pluggy.createConnectToken.mutationOptions());
  const syncAll = useMutation(
    trpc.pluggy.syncAll.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  async function handleConnectBank() {
    try {
      const { accessToken } = await createConnectToken.mutateAsync();
      const url = `https://connect.pluggy.ai/?connect_token=${encodeURIComponent(accessToken)}&theme=dark`;
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert(
        'Open Finance (Pluggy)',
        err instanceof Error ? err.message : 'Configure suas chaves da Pluggy na aba Conexões do Web.',
      );
    }
  }

  async function handleSyncBanks() {
    try {
      const res = await syncAll.mutateAsync();
      Alert.alert(
        'Sincronização concluída',
        `${res.synced} banco(s), ${res.accountsSynced} conta(s) e ${res.transactionsImported} nova(s) transação(ões).`,
      );
    } catch (err) {
      Alert.alert(
        'Erro ao sincronizar',
        err instanceof Error ? err.message : 'Não foi possível sincronizar os bancos.',
      );
    }
  }

  useEffect(() => {
    void getBiometricLockEnabled().then(setBiometric);
  }, []);

  async function handleBiometricToggle(value: boolean) {
    setBiometric(value);
    await setBiometricLockEnabled(value);
  }

  async function handleSignOut() {
    await authClient.signOut();
    router.replace('/(auth)/sign-in');
  }

  function handleDeleteAccount() {
    Alert.alert(
      'Excluir conta',
      'Para confirmar a exclusão definitiva da sua conta, acesse Configurações no app Web ou confirme sua senha.',
      [{ text: 'Entendi' }],
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>
          <Text style={styles.title}>Configurações</Text>
        </View>

        <GlassCard style={styles.card}>
          <Text style={styles.sectionTitle}>Conta</Text>
          <Text style={styles.itemSub}>{me?.user.name ?? 'Usuário'}</Text>
          <Text style={styles.itemMuted}>{me?.user.email ?? ''}</Text>
        </GlassCard>

        <GlassCard style={styles.card}>
          <View style={styles.row}>
            <View>
              <Text style={styles.itemTitle}>Modo privacidade</Text>
              <Text style={styles.itemMuted}>Esconder valores (R$ •••••)</Text>
            </View>
            <Switch value={privacyMode} onValueChange={togglePrivacy} />
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <View>
              <Text style={styles.itemTitle}>Bloqueio por Face ID / Biometria</Text>
              <Text style={styles.itemMuted}>Pedir autenticação ao abrir o app</Text>
            </View>
            <Switch value={biometric} onValueChange={(v) => void handleBiometricToggle(v)} />
          </View>
        </GlassCard>

        <GlassCard style={styles.card}>
          <Text style={styles.sectionTitle}>Open Finance (Pluggy)</Text>
          <Text style={styles.itemMuted}>
            {pluggyConfigQuery.data?.configured
              ? `${pluggyConfigQuery.data.connections.length} banco(s) conectado(s) neste espaço.`
              : 'Configure Client ID e Secret na aba Conexões do app Web para habilitar.'}
          </Text>
          {pluggyConfigQuery.data?.configured ? (
            <View style={{ gap: 8, marginTop: 4 }}>
              <Pressable
                onPress={() => void handleConnectBank()}
                disabled={createConnectToken.isPending}
                style={styles.pluggyPrimaryBtn}
              >
                <Text style={styles.pluggyPrimaryText}>
                  {createConnectToken.isPending ? 'Abrindo Pluggy...' : 'Conectar banco'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSyncBanks()}
                disabled={syncAll.isPending}
                style={styles.signOutBtn}
              >
                <Text style={styles.signOutText}>
                  {syncAll.isPending ? 'Sincronizando...' : 'Sincronizar bancos'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </GlassCard>

        <Pressable onPress={handleSignOut} style={styles.signOutBtn}>
          <Text style={styles.signOutText}>Sair da conta</Text>
        </Pressable>

        <Pressable onPress={handleDeleteAccount} style={styles.deleteBtn}>
          <Text style={styles.deleteText}>Excluir minha conta</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.dark.canvas,
  },
  scroll: {
    padding: 16,
    gap: 14,
  },
  header: {
    gap: 8,
  },
  backText: {
    color: tokens.dark.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
  },
  card: {
    gap: 8,
  },
  sectionTitle: {
    color: tokens.dark.textSecondary,
    fontSize: 12,
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  divider: {
    height: 1,
    backgroundColor: tokens.dark.borderGlass,
    marginVertical: 6,
  },
  itemTitle: {
    color: tokens.dark.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  itemSub: {
    color: tokens.dark.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  itemMuted: {
    color: tokens.dark.textMuted,
    fontSize: 12,
  },
  signOutBtn: {
    paddingVertical: 14,
    borderRadius: 9999,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
    alignItems: 'center',
  },
  signOutText: {
    color: tokens.dark.textPrimary,
    fontWeight: '600',
  },
  pluggyPrimaryBtn: {
    paddingVertical: 13,
    borderRadius: 9999,
    backgroundColor: tokens.dark.accent,
    alignItems: 'center',
  },
  pluggyPrimaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  deleteBtn: {
    paddingVertical: 14,
    borderRadius: 9999,
    backgroundColor: 'rgba(255, 84, 104, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 84, 104, 0.30)',
    alignItems: 'center',
  },
  deleteText: {
    color: '#FF8A98',
    fontWeight: '600',
  },
});
