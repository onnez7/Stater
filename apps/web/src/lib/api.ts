import { createStaterTRPCClient } from '@stater/api-client';
import { QueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from './auth-client';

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
  apiUrl: getApiBaseUrl(),
});
