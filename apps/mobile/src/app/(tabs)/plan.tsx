import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, Text } from 'react-native';
import { IconCalendarEvent, IconTarget, IconRepeat } from '@tabler/icons-react-native';
import { useAppTheme } from '@/lib/theme';

const destinations = [
  {
    href: '/bills',
    label: 'Calendário e contas',
    hint: 'Confira pagamentos e recebimentos.',
    Icon: IconCalendarEvent,
  },
  {
    href: '/budgets',
    label: 'Orçamentos e metas',
    hint: 'Acompanhe seus limites e objetivos.',
    Icon: IconTarget,
  },
  {
    href: '/subscriptions',
    label: 'Assinaturas',
    hint: 'Revise cobranças recorrentes.',
    Icon: IconRepeat,
  },
] as const;

export default function PlanRoute() {
  const { palette } = useAppTheme();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.surfacePage }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 120 }}>
        <Text style={{ fontSize: 30, fontWeight: '700', color: palette.textPrimary }}>Planejar</Text>
        {destinations.map(({ href, label, hint, Icon }) => (
          <Pressable
            key={href}
            accessibilityRole="button"
            onPress={() => router.push(href)}
            style={{
              padding: 20,
              gap: 8,
              borderRadius: 22,
              borderWidth: 1,
              backgroundColor: palette.surfaceCard,
              borderColor: palette.borderDefault,
            }}
          >
            <Icon size={23} color={palette.actionPrimary} />
            <Text style={{ fontSize: 18, fontWeight: '600', color: palette.textPrimary }}>{label}</Text>
            <Text style={{ color: palette.textSecondary }}>{hint}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
