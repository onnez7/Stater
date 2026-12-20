import { useFonts } from 'expo-font';
import { TRPCProvider } from '@upside/api-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { BiometricGate } from '@/components/biometric-gate';
import { queryClient, trpcClient } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { useMobileLiveSync } from '@/lib/live-sync';
import { AppThemeProvider, useAppTheme } from '@/lib/theme';

function AuthGate() {
  const { data: session, isPending } = authClient.useSession();
  const segments = useSegments();
  const router = useRouter();
  const { palette } = useAppTheme();

  useMobileLiveSync(Boolean(session?.user));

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
    <>
      <StatusBar style={palette.isLight ? 'dark' : 'light'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.surfacePage },
        }}
      />
    </>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    OpenRunde: require('../../assets/fonts/OpenRunde-400.otf'),
    OpenRundeBold: require('../../assets/fonts/OpenRunde-700.otf'),
  });
  if (!loaded && !error) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <AppThemeProvider>
          <BiometricGate>
            <AuthGate />
          </BiometricGate>
        </AppThemeProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
