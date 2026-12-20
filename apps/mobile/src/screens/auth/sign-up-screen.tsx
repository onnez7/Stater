import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthProviders } from '@upside/shared-hooks';
import type { SemanticThemePalette } from '@upside/ui-tokens';
import { useAppTheme } from '@/lib/theme';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { authClient } from '@/lib/auth-client';

export function SignUpScreen() {
  const router = useRouter();
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  const { data: providers } = useAuthProviders();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignUp() {
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signUp.email(
        { name, email, password },
        inviteCode.trim() ? { headers: { 'x-invite-code': inviteCode.trim() } } : undefined,
      );
      if (res.error) {
        setError(res.error.message ?? 'Não foi possível criar a conta');
        return;
      }
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}
      >
        <Text style={styles.title}>Criar conta</Text>
        <Text style={styles.subtitle}>Seu espaço Pessoal é criado automaticamente</Text>

        <GlassCard style={styles.card}>
          <Text style={styles.label}>Nome</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Seu nome"
            placeholderTextColor={palette.textMuted}
            style={styles.input}
          />
          <Text style={styles.label}>E-mail</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="voce@dominio.com"
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
          <Text style={styles.label}>Senha (mínimo 8 caracteres)</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={palette.textMuted}
            secureTextEntry={!visible}
            style={styles.input}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setVisible(!visible)}
            style={{ alignSelf: 'flex-end', paddingVertical: 10 }}
          >
            <Text style={{ color: palette.textPrimary }}>
              {visible ? 'Ocultar senha' : 'Mostrar senha'}
            </Text>
          </Pressable>
          {providers?.inviteOnly ? (
            <>
              <Text style={styles.label}>Código de convite</Text>
              <TextInput
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder="ABCD1234"
                placeholderTextColor={palette.textMuted}
                autoCapitalize="characters"
                style={styles.input}
              />
            </>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable onPress={handleSignUp} disabled={loading} style={styles.primaryBtn}>
            <Text style={styles.primaryText}>{loading ? 'Criando...' : 'Criar conta'}</Text>
          </Pressable>
        </GlassCard>

        <Link href="/(auth)/sign-in" style={styles.link}>
          Já tenho conta · Entrar
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (palette: SemanticThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.surfacePage,
      justifyContent: 'center',
    },
    content: {
      padding: 20,
      alignItems: 'center',
    },
    title: {
      fontFamily: 'OpenRundeBold',
      fontSize: 24,
      fontWeight: '700',
      color: palette.textPrimary,
    },
    subtitle: {
      fontFamily: 'OpenRunde',
      marginTop: 4,
      marginBottom: 20,
      fontSize: 13,
      color: palette.textSecondary,
    },
    card: {
      width: '100%',
    },
    label: {
      fontSize: 12,
      color: palette.textSecondary,
      marginBottom: 6,
      marginTop: 10,
    },
    input: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.borderDefault,
      backgroundColor: 'rgba(255,255,255,0.05)',
      paddingHorizontal: 14,
      paddingVertical: 11,
      color: palette.textPrimary,
    },
    error: {
      marginTop: 10,
      fontSize: 12,
      color: palette.statusError,
    },
    primaryBtn: {
      marginTop: 18,
      backgroundColor: palette.actionPrimary,
      borderRadius: 9999,
      paddingVertical: 13,
      alignItems: 'center',
    },
    primaryText: {
      color: '#FFFFFF',
      fontWeight: '600',
      fontSize: 15,
    },
    link: {
      marginTop: 18,
      color: palette.actionPrimary,
      fontSize: 13,
      fontWeight: '500',
    },
  });
