import { SafeAreaView } from 'react-native-safe-area-context';
import { tokens } from '@upside/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '@/components/glass-card';

export function PlaceholderScreen({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>{title}</Text>
        <GlassCard style={styles.card}>
          <Text style={styles.phase}>{phase}</Text>
          <Text style={styles.desc}>{description}</Text>
        </GlassCard>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.dark.canvas,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: tokens.dark.textPrimary,
  },
  card: {
    gap: 8,
  },
  phase: {
    fontSize: 12,
    fontWeight: '600',
    color: tokens.dark.accent,
  },
  desc: {
    fontSize: 14,
    lineHeight: 20,
    color: tokens.dark.textSecondary,
  },
});
