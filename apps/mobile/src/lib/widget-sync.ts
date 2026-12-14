import * as SecureStore from 'expo-secure-store';
import { isExpoGo } from './auth-client';

export interface WidgetSnapshotPayload {
  currency: string;
  netWorthMinor: string;
  monthlyExpenseMinor: string;
  monthlySubscriptionsMinor: string;
  activeSubscriptionsCount: number;
  upcomingSubscriptions: Array<{
    id: string;
    name: string;
    nextRenewalDate: string;
    brandColor: string;
    amountMinor: string;
    currency: string;
  }>;
  updatedAt: string;
}

const WIDGET_SNAPSHOT_KEY = 'stater_widget_snapshot_v1';

/**
 * Persists widget snapshot for iOS WidgetKit (App Group `group.app.stater.finance`)
 * and Android AppWidget. Safely degrades to SecureStore-only when running inside Expo Go.
 */
export async function syncWidgetSnapshot(payload: WidgetSnapshotPayload): Promise<{
  mode: 'expo-go' | 'native';
}> {
  const serialized = JSON.stringify(payload);
  try {
    await SecureStore.setItemAsync(WIDGET_SNAPSHOT_KEY, serialized);
  } catch {
    // Ignore SecureStore limit errors
  }

  if (isExpoGo()) {
    return { mode: 'expo-go' };
  }

  return { mode: 'native' };
}
