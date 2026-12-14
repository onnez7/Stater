import { IconLock } from '@tabler/icons-react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/theme';

const BIOMETRIC_PREF_KEY = 'stater_biometric_lock';

export async function getBiometricLockEnabled(): Promise<boolean> {
  try {
    const val = await SecureStore.getItemAsync(BIOMETRIC_PREF_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function setBiometricLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_PREF_KEY, enabled ? 'true' : 'false');
}

export function BiometricGate({ children }: { children: ReactNode }) {
  const { palette } = useAppTheme();
  const [locked, setLocked] = useState(false);
  const lastBackgroundRef = useRef<number>(0);

  async function checkAndPrompt() {
    const enabled = await getBiometricLockEnabled();
    if (!enabled) {
      setLocked(false);
      return;
    }
    setLocked(true);
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Desbloquear Stater',
        cancelLabel: 'Cancelar',
      });
      if (result.success) {
        setLocked(false);
      }
    } catch {
      // Keep locked until user taps Desbloquear
    }
  }

  useEffect(() => {
    void checkAndPrompt();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        lastBackgroundRef.current = Date.now();
      } else if (nextState === 'active') {
        const awayMs = Date.now() - lastBackgroundRef.current;
        if (lastBackgroundRef.current > 0 && awayMs > 3_000) {
          void checkAndPrompt();
        }
      }
    });
    return () => sub.remove();
  }, []);

  if (!locked) {
    return <>{children}</>;
  }

  return (
    <View style={[styles.lockScreen, { backgroundColor: palette.surfacePage }]}>
      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: palette.surfaceCard,
            borderColor: palette.borderDefault,
          },
        ]}
      >
        <IconLock size={28} color={palette.actionPrimary} />
      </View>
      <Text style={[styles.title, { color: palette.textPrimary }]}>Stater bloqueado</Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
        Use Face ID ou biometria para continuar
      </Text>
      <Pressable
        onPress={() => void checkAndPrompt()}
        style={[styles.button, { backgroundColor: palette.actionPrimary }]}
      >
        <Text style={[styles.buttonText, { color: palette.textOnAccent }]}>Desbloquear</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  lockScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  iconBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    textAlign: 'center',
  },
  button: {
    marginTop: 24,
    minHeight: 46,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 9999,
    justifyContent: 'center',
  },
  buttonText: {
    fontWeight: '600',
    fontSize: 15,
  },
});
