import { createStaterTRPCClient } from '@stater/api-client';
import { QueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from './auth-client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export const trpcClient = createStaterTRPCClient({
  apiUrl: getApiBaseUrl(),
});
