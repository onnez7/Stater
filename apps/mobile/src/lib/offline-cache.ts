import * as SecureStore from 'expo-secure-store';

const CACHE_PREFIX = 'stater_cache_';

export async function saveOfflineCache<T>(key: string, value: T): Promise<void> {
  try {
    const payload = JSON.stringify(
      { savedAt: Date.now(), data: value },
      (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
    );
    if (payload.length <= 1900) {
      await SecureStore.setItemAsync(`${CACHE_PREFIX}${key}`, payload);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadOfflineCache<T>(key: string): Promise<{ savedAt: number; data: T } | null> {
  try {
    const raw = await SecureStore.getItemAsync(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as { savedAt: number; data: T };
  } catch {
    return null;
  }
}
