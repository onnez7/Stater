import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { tokens } from '@stater/ui-tokens';
import { BlurView } from 'expo-blur';
import { ArrowLeftRight, Landmark, LayoutGrid, Sparkles } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ICONS: Record<string, typeof LayoutGrid> = {
  index: LayoutGrid,
  transactions: ArrowLeftRight,
  accounts: Landmark,
  insights: Sparkles,
};

const LABELS: Record<string, string> = {
  index: 'Overview',
  transactions: 'Lançamentos',
  accounts: 'Contas',
  insights: 'Insights',
};

export function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.pill}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const Icon = ICONS[route.name] ?? LayoutGrid;
            const label = LABELS[route.name] ?? route.name;

            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    navigation.navigate(route.name);
                  }
                }}
                style={[styles.tabButton, focused && styles.tabButtonActive]}
              >
                <Icon
                  size={18}
                  color={focused ? tokens.dark.accent : tokens.dark.textSecondary}
                />
                <Text style={[styles.label, focused && styles.labelActive]} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  pill: {
    width: '100%',
    borderRadius: 9999,
    overflow: 'hidden',
    backgroundColor: 'rgba(18, 18, 21, 0.78)',
    borderWidth: 1,
    borderColor: tokens.dark.borderGlassStrong,
  },
  row: {
    flexDirection: 'row',
    padding: 6,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9999,
    gap: 3,
  },
  tabButtonActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  label: {
    fontSize: 10,
    color: tokens.dark.textSecondary,
    fontWeight: '500',
  },
  labelActive: {
    color: tokens.dark.textPrimary,
    fontWeight: '600',
  },
});
