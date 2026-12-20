import type { AppRouter } from '@upside/api';
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import superjson from 'superjson';

export const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>();

export interface CreateUpsideClientOptions {
  apiUrl: string;
  getHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  fetchImpl?: typeof fetch;
}

export function createUpsideTRPCClient(options: CreateUpsideClientOptions) {
  const baseUrl = options.apiUrl.replace(/\/$/, '');

  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: `${baseUrl}/api/trpc`,
        transformer: superjson,
        headers: options.getHeaders,
        fetch(url, init) {
          const impl = options.fetchImpl ?? fetch;
          return impl(url, {
            ...init,
            credentials: 'include',
          });
        },
      }),
    ],
  });
}

export type { AppRouter };
