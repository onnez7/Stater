import { expoClient } from '@better-auth/expo/client';
import { organizationClient, twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export function getMobileApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().replace(/\/$/, '');
  }
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host) {
      return `http://${host}:3001`;
    }
  }
  return 'http://localhost:3001';
}

export const authClient = createAuthClient({
  baseURL: getMobileApiUrl(),
  plugins: [
    expoClient({
      scheme: 'stater',
      storagePrefix: 'stater',
      storage: SecureStore,
    }),
    organizationClient(),
    twoFactorClient(),
  ],
});
