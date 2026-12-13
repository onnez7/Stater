import { tokens } from '@stater/ui-tokens';
import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

export function GlassCard({
  children,
  style,
  intensity = 28,
}: {
  children: ReactNode;
  style?: ViewStyle;
  intensity?: number;
}) {
  return (
    <View style={[styles.wrapper, style]}>
      <BlurView intensity={intensity} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: tokens.radii.card,
    overflow: 'hidden',
    backgroundColor: tokens.dark.surfaceGlass,
    borderWidth: 1,
    borderColor: tokens.dark.borderGlass,
  },
  inner: {
    padding: 18,
  },
});
