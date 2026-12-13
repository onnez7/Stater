import { createStaterTRPCClient } from '@stater/api-client';
import { QueryClient } from '@tanstack/react-query';
import { authClient, getMobileApiUrl } from './auth-client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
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
