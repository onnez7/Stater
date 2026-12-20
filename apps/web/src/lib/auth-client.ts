import { passkeyClient } from '@better-auth/passkey/client';
import { organizationClient, twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

import { getUpsideDesktop } from './desktop-bridge';

export function getApiBaseUrl(): string {
  const desktop = getUpsideDesktop();
  if (desktop?.apiBaseUrl && desktop.apiBaseUrl.trim().length > 0) {
    return desktop.apiBaseUrl.trim().replace(/\/$/, '');
  }
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://localhost:3001';
}

export const authClient = createAuthClient({
  baseURL: getApiBaseUrl(),
  fetchOptions: {
    credentials: 'include',
  },
  plugins: [organizationClient(), twoFactorClient(), passkeyClient()],
});
