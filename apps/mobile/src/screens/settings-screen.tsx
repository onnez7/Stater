import { SafeAreaView } from 'react-native-safe-area-context';
import { useTRPC } from '@upside/api-client';
import { useMe, usePrivacyMode } from '@upside/shared-hooks';
import type { ThemeId } from '@upside/ui-tokens';
import { IconMail, IconPalette } from '@tabler/icons-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { getBiometricLockEnabled, setBiometricLockEnabled } from '@/components/biometric-gate';
import { GlassCard } from '@/components/glass-card';
import { authClient, getMobileApiUrl, isExpoGo } from '@/lib/auth-client';
import { useAppTheme } from '@/lib/theme';

export function SettingsScreen() {
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const { themeId, palette, presets, setTheme } = useAppTheme();
  const [biometric, setBiometric] = useState(false);

  const pluggyConfigQuery = useQuery(trpc.pluggy.getConfig.queryOptions());
  const createConnectToken = useMutation(trpc.pluggy.createConnectToken.mutationOptions());
  const sendTestEmail = useMutation(trpc.me.sendTestEmail.mutationOptions());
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
        err instanceof Error
          ? err.message
          : 'Configure suas chaves da Pluggy na aba Conexões do Web.',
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

  async function handleSendTestEmail() {
    try {
      const res = await sendTestEmail.mutateAsync();
      Alert.alert(
        'Resend E-mail',
        res.delivered
          ? `E-mail de teste enviado via Resend (ID: ${res.id}).`
          : 'RESEND_API_KEY ausente — e-mail registrado no log local da API.',
      );
    } catch (err) {
      Alert.alert('Resend E-mail', err instanceof Error ? err.message : 'Falha ao enviar teste.');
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
    queryClient.clear();
    router.replace('/(auth)/sign-in');
  }

  function handleDeleteAccount() {
    Alert.alert(
      'Excluir conta',
      'Para confirmar a exclusão definitiva da sua conta, acesse Configurações no app Web ou confirme sua senha.',
      [{ text: 'Entendi' }],
    );
  }

  const initials = (me?.user.name || 'US')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.surfacePage }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}>
            <Text style={[styles.backText, { color: palette.textAccent }]}>Voltar</Text>
          </Pressable>
          <Text style={[styles.title, { color: palette.textPrimary }]}>Configurações</Text>
        </View>

        <GlassCard style={styles.card}>
          <View style={styles.profileRow}>
            {me?.user.image ? (
              <Image
                source={{ uri: me.user.image }}
                style={[styles.avatar, { borderColor: palette.borderDefault }]}
              />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: palette.actionPrimary }]}>
                <Text style={[styles.avatarText, { color: palette.textOnAccent }]}>{initials}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemSub, { color: palette.textPrimary }]}>
                {me?.user.name ?? 'Usuário'}
              </Text>
              <Text style={[styles.itemMuted, { color: palette.textMuted }]}>
                {me?.user.email ?? ''}
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* 5-Theme Switcher */}
        <GlassCard style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconPalette size={16} color={palette.actionPrimary} />
            <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
              Tema visual (5 paletas)
            </Text>
          </View>
          <View style={styles.themeGrid}>
            {presets.map((preset) => {
              const active = themeId === preset.id;
              return (
                <Pressable
                  key={preset.id}
                  onPress={() => setTheme(preset.id as ThemeId)}
                  style={[
                    styles.themeChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surfaceElevated,
                      borderColor: active ? palette.actionPrimary : palette.borderDefault,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.swatchOuter,
                      { backgroundColor: preset.surfacePage, borderColor: palette.borderDefault },
                    ]}
                  >
                    <View
                      style={[styles.swatchDot, { backgroundColor: preset.actionPrimary }]}
                    />
                  </View>
                  <Text
                    style={[styles.themeLabel, { color: palette.textPrimary }]}
                    numberOfLines={1}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GlassCard>

        <GlassCard style={styles.card}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: palette.textPrimary }]}>
                Modo privacidade
              </Text>
              <Text style={[styles.itemMuted, { color: palette.textMuted }]}>
                Esconder valores (R$ •••••)
              </Text>
            </View>
            <Switch value={privacyMode} onValueChange={togglePrivacy} />
          </View>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: palette.textPrimary }]}>
                Bloqueio por Face ID / Biometria
              </Text>
              <Text style={[styles.itemMuted, { color: palette.textMuted }]}>
                Pedir autenticação ao retornar ao app
              </Text>
            </View>
            <Switch value={biometric} onValueChange={(v) => void handleBiometricToggle(v)} />
          </View>
        </GlassCard>

        <GlassCard style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <IconMail size={16} color={palette.actionPrimary} />
            <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
              E-mail (Resend) & Servidor
            </Text>
          </View>
          <Text style={[styles.itemMuted, { color: palette.textMuted }]}>
            API conectada: {getMobileApiUrl()} {isExpoGo() ? '(Expo Go)' : '(Native Build)'}
          </Text>
          <Pressable
            onPress={() => void handleSendTestEmail()}
            disabled={sendTestEmail.isPending}
            style={[
              styles.signOutBtn,
              {
                backgroundColor: palette.surfaceElevated,
                borderColor: palette.borderDefault,
              },
            ]}
          >
            <Text style={[styles.signOutText, { color: palette.textPrimary }]}>
              {sendTestEmail.isPending ? 'Enviando...' : 'Enviar e-mail de teste (Resend)'}
            </Text>
          </Pressable>
        </GlassCard>

        <GlassCard style={styles.card}>
          <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
            Open Finance (Pluggy)
          </Text>
          <Text style={[styles.itemMuted, { color: palette.textMuted }]}>
            {pluggyConfigQuery.data?.configured
              ? `${pluggyConfigQuery.data.connections.length} banco(s) conectado(s) neste espaço.`
              : 'Configure Client ID e Secret na aba Conexões do app Web para habilitar.'}
          </Text>
          {pluggyConfigQuery.data?.configured && pluggyConfigQuery.data.canManage ? (
            <View style={{ gap: 8, marginTop: 4 }}>
              <Pressable
                onPress={() => void handleConnectBank()}
                disabled={createConnectToken.isPending}
                style={[styles.pluggyPrimaryBtn, { backgroundColor: palette.actionPrimary }]}
              >
                <Text style={[styles.pluggyPrimaryText, { color: palette.textOnAccent }]}>
                  {createConnectToken.isPending ? 'Abrindo Pluggy...' : 'Conectar banco'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSyncBanks()}
                disabled={syncAll.isPending}
                style={[
                  styles.signOutBtn,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.borderDefault,
                  },
                ]}
              >
                <Text style={[styles.signOutText, { color: palette.textPrimary }]}>
                  {syncAll.isPending ? 'Sincronizando...' : 'Sincronizar bancos'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </GlassCard>

        <Pressable
          onPress={handleSignOut}
          style={[
            styles.signOutBtn,
            { backgroundColor: palette.surfaceCard, borderColor: palette.borderDefault },
          ]}
        >
          <Text style={[styles.signOutText, { color: palette.textPrimary }]}>Sair da conta</Text>
        </Pressable>

        <Pressable
          onPress={handleDeleteAccount}
          style={[
            styles.deleteBtn,
            { borderColor: palette.statusError, backgroundColor: `${palette.statusError}1F` },
          ]}
        >
          <Text style={[styles.deleteText, { color: palette.statusError }]}>
            Excluir minha conta
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 60 },
  header: { gap: 8 },
  backText: { fontSize: 14, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700' },
  card: { gap: 10 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, borderWidth: 1 },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '700' },
  sectionTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  themeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    width: '48%',
  },
  swatchOuter: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: { width: 12, height: 12, borderRadius: 6 },
  themeLabel: { fontSize: 12, fontWeight: '600', flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 10,
  },
  divider: { height: 1, marginVertical: 4 },
  itemTitle: { fontSize: 15, fontWeight: '600' },
  itemSub: { fontSize: 16, fontWeight: '600' },
  itemMuted: { fontSize: 12 },
  signOutBtn: {
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: { fontWeight: '600' },
  pluggyPrimaryBtn: {
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pluggyPrimaryText: { fontWeight: '700' },
  deleteBtn: {
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: { fontWeight: '600' },
});
