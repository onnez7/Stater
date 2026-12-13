import { useAuthProviders } from '@stater/shared-hooks';
import { tokens } from '@stater/ui-tokens';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { authClient } from '@/lib/auth-client';

export function SignInScreen() {
  const router = useRouter();
  const { data: providers } = useAuthProviders();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn() {
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signIn.email({ email, password });
      if (res.error) {
        setError(res.error.message ?? 'E-mail ou senha inválidos');
        return;
      }
      if ((res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        router.push('/(auth)/two-factor');
        return;
      }
      router.replace('/(tabs)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoText}>S</Text>
        </View>
        <Text style={styles.title}>Entrar no Stater</Text>
        <Text style={styles.subtitle}>Suas finanças pessoais e PJ no seu bolso</Text>

        <GlassCard style={styles.card}>
          <Text style={styles.label}>E-mail</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="voce@dominio.com"
            placeholderTextColor={tokens.dark.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />

          <Text style={styles.label}>Senha</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={tokens.dark.textMuted}
            secureTextEntry
            style={styles.input}
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable onPress={handleSignIn} disabled={loading} style={styles.primaryBtn}>
            <Text style={styles.primaryText}>{loading ? 'Entrando...' : 'Entrar'}</Text>
          </Pressable>

          {providers?.apple ? (
            <Pressable
              onPress={() =>
                void authClient.signIn.social({ provider: 'apple', callbackURL: 'stater://' })
              }
              style={styles.socialBtn}
            >
              <Text style={styles.socialText}>Continuar com Apple</Text>
            </Pressable>
          ) : null}

          {providers?.google ? (
            <Pressable
              onPress={() =>
                void authClient.signIn.social({ provider: 'google', callbackURL: 'stater://' })
              }
              style={styles.socialBtn}
            >
              <Text style={styles.socialText}>Continuar com Google</Text>
            </Pressable>
          ) : null}
        </GlassCard>

        <Link href="/(auth)/sign-up" style={styles.link}>
          Ainda não tem conta? Criar agora
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.dark.canvas,
    justifyContent: 'center',
  },
  content: {
    padding: 20,
    alignItems: 'center',
  },
  logoBadge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: tokens.dark.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 20,
    fontSize: 13,
    color: tokens.dark.textSecondary,
  },
  card: {
    width: '100%',
  },
  label: {
    fontSize: 12,
    color: tokens.dark.textSecondary,
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: tokens.dark.textPrimary,
  },
  error: {
    marginTop: 10,
    fontSize: 12,
    color: tokens.dark.danger,
  },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: tokens.dark.accent,
    borderRadius: 9999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  socialBtn: {
    marginTop: 10,
    borderRadius: 9999,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  socialText: {
    color: tokens.dark.textPrimary,
    fontWeight: '500',
  },
  link: {
    marginTop: 18,
    color: '#FF8E52',
    fontSize: 13,
    fontWeight: '500',
  },
});
