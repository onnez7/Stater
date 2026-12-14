import { createStaterTRPCClient } from '@stater/api-client';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, type AppStateStatus } from 'react-native';
import { authClient, getMobileApiUrl } from './auth-client';

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
    handleFocus(state === 'active');
  });
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
      queryKeyHashFn: (queryKey) =>
        JSON.stringify(queryKey, (_key, value) =>
          typeof value === 'bigint' ? `${value.toString()}n` : value,
        ),
    },
  },
});

export const trpcClient = createStaterTRPCClient({
  apiUrl: getMobileApiUrl(),
  getHeaders: async (): Promise<Record<string, string>> => {
    const cookie = await authClient.getCookie();
    if (!cookie) return {};
    return { Cookie: cookie };
  },
});
