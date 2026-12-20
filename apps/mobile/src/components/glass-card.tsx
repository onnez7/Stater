import { tokens } from '@upside/ui-tokens';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/lib/theme';

export function GlassCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
  intensity?: number;
}) {
  const { palette } = useAppTheme();

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: palette.surfaceCard,
          borderColor: palette.borderDefault,
        },
        style,
      ]}
    >
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: tokens.radii.card,
    overflow: 'hidden',
    borderWidth: 1,
  },
  inner: {
    padding: 18,
  },
});
