import { createStaterTRPCClient } from '@stater/api-client';
import { QueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from './auth-client';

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
  apiUrl: getApiBaseUrl(),
});
