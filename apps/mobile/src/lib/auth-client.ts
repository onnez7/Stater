import { expoClient } from '@better-auth/expo/client';
import { organizationClient, twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const API_URL_OVERRIDE_KEY = 'upside_api_url_override';

export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

export async function getStoredApiUrlOverride(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(API_URL_OVERRIDE_KEY);
  } catch {
    return null;
  }
}

export async function setStoredApiUrlOverride(url: string | null): Promise<void> {
  const clean = url?.trim().replace(/\/$/, '') ?? '';
  if (!clean) {
    await SecureStore.deleteItemAsync(API_URL_OVERRIDE_KEY);
  } else {
    await SecureStore.setItemAsync(API_URL_OVERRIDE_KEY, clean);
  }
}

export function getMobileApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().replace(/\/$/, '');
  }
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants.expoGoConfig as { debuggerHost?: string } | null)?.debuggerHost;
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
      scheme: 'Upside',
      storagePrefix: 'Upside',
      storage: SecureStore,
    }),
    organizationClient(),
    twoFactorClient(),
  ],
});
