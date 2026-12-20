import { SafeAreaView } from 'react-native-safe-area-context';
import { tokens } from '@upside/ui-tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';
import { authClient } from '@/lib/auth-client';

export function TwoFactorScreen() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleVerify() {
    setError(null);
    const res = await authClient.twoFactor.verifyTotp({ code });
    if (res.error) {
      setError(res.error.message ?? 'Código inválido');
      return;
    }
    router.replace('/(tabs)');
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Código 2FA</Text>
        <Text style={styles.subtitle}>Informe os 6 dígitos do seu autenticador</Text>
        <GlassCard style={styles.card}>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="000000"
            placeholderTextColor={tokens.dark.textMuted}
            keyboardType="number-pad"
            maxLength={6}
            style={styles.input}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable onPress={handleVerify} style={styles.btn}>
            <Text style={styles.btnText}>Verificar</Text>
          </Pressable>
        </GlassCard>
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
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 18,
    fontSize: 13,
    color: tokens.dark.textSecondary,
  },
  card: {
    width: '100%',
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
    backgroundColor: 'rgba(255,255,255,0.05)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 20,
    textAlign: 'center',
    letterSpacing: 6,
    color: tokens.dark.textPrimary,
  },
  error: {
    marginTop: 10,
    fontSize: 12,
    color: tokens.dark.danger,
  },
  btn: {
    marginTop: 16,
    backgroundColor: tokens.dark.accent,
    borderRadius: 9999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
});
