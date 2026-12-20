import { useTheme } from '@upside/shared-hooks';
import { BlurView } from 'expo-blur';
import Constants from 'expo-constants';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type ViewStyle } from 'react-native';

export const IS_EXPO_GO = Constants.appOwnership === 'expo';

/**
 * Componente Glass universal do Upside (somente em controles flutuantes: tab bar, barra IA, headers em scroll).
 * - Nivel B (Frost): BlurView no iOS (quando Reduzir Transparencia esta desligado)
 * - Nivel C (Solid): padrao no Android (blur e caro) e quando Reduzir Transparencia esta ativo
 */
export function Glass({
  children,
  style,
  intensity = 45,
  borderRadius = 9999,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
  intensity?: number;
  borderRadius?: number;
}) {
  const { palette } = useTheme(false);
  const [reduceTransparency, setReduceTransparency] = useState(Platform.OS === 'android');

  useEffect(() => {
    if (Platform.OS === 'android') {
      setReduceTransparency(true);
      return;
    }
    let mounted = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) setReduceTransparency(enabled);
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
      setReduceTransparency(enabled);
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  if (reduceTransparency || Platform.OS === 'android') {
    return (
      <View
        style={[
          styles.base,
          {
            borderRadius,
            backgroundColor: palette.surfaceCard,
            borderColor: palette.borderDefault,
          },
          style,
        ]}
      >
        {children}
      </View>
    );
  }

  return (
    <BlurView
      intensity={intensity}
      tint={palette.isLight ? 'light' : 'dark'}
      style={[
        styles.base,
        {
          borderRadius,
          borderColor: palette.borderGlassTop,
          backgroundColor: palette.isLight ? 'rgba(255,255,255,0.65)' : 'rgba(28,28,30,0.60)',
        },
        style,
      ]}
    >
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    borderWidth: 1,
  },
});
