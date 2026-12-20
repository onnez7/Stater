import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthProviders } from '@upside/shared-hooks';
import type { SemanticThemePalette } from '@upside/ui-tokens';
import { useAppTheme } from '@/lib/theme';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react-native';
import {
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { authClient } from '@/lib/auth-client';

export function SignInScreen() {
  const { palette } = useAppTheme();
  const styles = makeStyles(palette);
  const router = useRouter();
  const { data: providers } = useAuthProviders();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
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
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}
      >
        <Image
          source={
            palette.isLight
              ? require('../../../assets/brand/upside___Blue.png')
              : require('../../../assets/brand/upside___White.png')
          }
          accessibilityLabel="Upside"
          resizeMode="contain"
          style={{ width: 130, height: 45, marginBottom: 20 }}
        />
        <Text style={styles.title}>Entrar no Upside</Text>
        <Text style={styles.subtitle}>Suas finanças pessoais e PJ no seu bolso</Text>

        <GlassCard style={styles.card}>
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

          <Text style={styles.label}>Senha</Text>
          <View>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={palette.textMuted}
              secureTextEntry={!visible}
              style={[styles.input, { paddingRight: 52 }]}
            />
            <Pressable
              accessibilityLabel={visible ? 'Ocultar senha' : 'Mostrar senha'}
              accessibilityRole="button"
              onPress={() => setVisible((v) => !v)}
              style={{ position: 'absolute', right: 0, top: 0, padding: 12 }}
            >
              {visible ? (
                <IconEyeOff color={palette.textPrimary} size={20} />
              ) : (
                <IconEye color={palette.textPrimary} size={20} />
              )}
            </Pressable>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable onPress={handleSignIn} disabled={loading} style={styles.primaryBtn}>
            <Text style={styles.primaryText}>{loading ? 'Entrando...' : 'Entrar'}</Text>
          </Pressable>

          {providers?.apple ? (
            <Pressable
              onPress={() =>
                void authClient.signIn.social({ provider: 'apple', callbackURL: 'upside://' })
              }
              style={styles.socialBtn}
            >
              <Text style={styles.socialText}>Continuar com Apple</Text>
            </Pressable>
          ) : null}

          {providers?.google ? (
            <Pressable
              onPress={() =>
                void authClient.signIn.social({ provider: 'google', callbackURL: 'upside://' })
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
    socialBtn: {
      marginTop: 10,
      borderRadius: 9999,
      paddingVertical: 12,
      alignItems: 'center',
      backgroundColor: 'rgba(255,255,255,0.08)',
      borderWidth: 1,
      borderColor: palette.borderDefault,
    },
    socialText: {
      color: palette.textPrimary,
      fontWeight: '500',
    },
    link: {
      marginTop: 18,
      color: palette.actionPrimary,
      fontSize: 13,
      fontWeight: '500',
    },
  });
