import {
  IconArrowsLeftRight,
  IconBuildingBank,
  IconLayoutGrid,
  IconSparkles,
} from '@tabler/icons-react-native';
import { BlurView } from 'expo-blur';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/theme';

interface TabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  navigation?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented?: boolean };
    navigate: (name: string) => void;
  };
  emitter?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented?: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

const ICONS = {
  index: IconLayoutGrid,
  transactions: IconArrowsLeftRight,
  accounts: IconBuildingBank,
  insights: IconSparkles,
};

const LABELS: Record<string, string> = {
  index: 'Início',
  transactions: 'Transações',
  accounts: 'Contas',
  insights: 'Assistente',
};

export function FloatingTabBar({ state, navigation, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { palette } = useAppTheme();

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View
        style={[
          styles.pill,
          {
            backgroundColor: palette.surfaceNav,
            borderColor: palette.borderDefault,
          },
        ]}
      >
        <BlurView
          intensity={32}
          tint={palette.isLight ? 'light' : 'dark'}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const Icon = ICONS[route.name as keyof typeof ICONS] ?? IconLayoutGrid;
            const label = LABELS[route.name] ?? route.name;

            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                onPress={() => {
                  const event = (navigation?.emit ?? emitter?.emit)?.({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event?.defaultPrevented) {
                    if (navigation?.navigate) {
                      navigation.navigate(route.name);
                    } else if (navigateToTab) {
                      navigateToTab(route.key);
                    }
                  }
                }}
                style={[
                  styles.tabButton,
                  focused && { backgroundColor: palette.accentSoft },
                ]}
              >
                <Icon
                  size={20}
                  strokeWidth={focused ? 2 : 1.75}
                  color={
                    focused
                      ? palette.isLight
                        ? palette.actionPrimary
                        : palette.actionSignal
                      : palette.navTextInactive
                  }
                />
                <Text
                  style={[
                    styles.label,
                    { color: focused ? palette.navTextActive : palette.navTextInactive },
                    focused && styles.labelActive,
                  ]}
                  numberOfLines={1}
                >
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
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    padding: 6,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9999,
    gap: 3,
  },
  label: {
    fontSize: 10,
    fontWeight: '500',
  },
  labelActive: {
    fontWeight: '700',
  },
});
