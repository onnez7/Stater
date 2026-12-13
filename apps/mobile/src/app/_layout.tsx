import { TRPCProvider } from '@stater/api-client';
import { tokens } from '@stater/ui-tokens';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { BiometricGate } from '@/components/biometric-gate';
import { queryClient, trpcClient } from '@/lib/api';
import { authClient } from '@/lib/auth-client';

function AuthGate() {
  const { data: session, isPending } = authClient.useSession();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isPending) return;
    const inAuthGroup = segments[0] === '(auth)';
    if (!session?.user && !inAuthGroup) {
      router.replace('/(auth)/sign-in');
    } else if (session?.user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [isPending, router, segments, session]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tokens.dark.canvas },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <StatusBar style="light" />
        <BiometricGate>
          <AuthGate />
        </BiometricGate>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
