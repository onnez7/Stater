import { tokens } from '@stater/ui-tokens';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Lock } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

const BIOMETRIC_PREF_KEY = 'stater_biometric_lock';

export async function getBiometricLockEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(BIOMETRIC_PREF_KEY);
  return val === 'true';
}

export async function setBiometricLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_PREF_KEY, enabled ? 'true' : 'false');
}

export function BiometricGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(false);

  async function checkAndPrompt() {
    const enabled = await getBiometricLockEnabled();
    if (!enabled) {
      setLocked(false);
      return;
    }
    setLocked(true);
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear Stater',
      cancelLabel: 'Cancelar',
    });
    if (result.success) {
      setLocked(false);
    }
  }

  useEffect(() => {
    void checkAndPrompt();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkAndPrompt();
      }
    });
    return () => sub.remove();
  }, []);

  if (!locked) {
    return <>{children}</>;
  }

  return (
    <View style={styles.lockScreen}>
      <View style={styles.iconBox}>
        <Lock size={28} color={tokens.dark.accent} />
      </View>
      <Text style={styles.title}>Stater bloqueado</Text>
      <Text style={styles.subtitle}>Use Face ID ou biometria para continuar</Text>
      <Pressable onPress={() => void checkAndPrompt()} style={styles.button}>
        <Text style={styles.buttonText}>Desbloquear</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  lockScreen: {
    flex: 1,
    backgroundColor: tokens.dark.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 24,
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: tokens.dark.textSecondary,
    textAlign: 'center',
  },
  button: {
    marginTop: 24,
    backgroundColor: tokens.dark.accent,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 9999,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
});
