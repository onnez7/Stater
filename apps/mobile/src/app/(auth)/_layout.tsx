import { tokens } from '@stater/ui-tokens';
import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tokens.dark.canvas },
      }}
    />
  );
}
