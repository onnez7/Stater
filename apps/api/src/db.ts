import { createDb, type Database } from '@stater/db';
import { env } from './env';

let singleton: ReturnType<typeof createDb> | null = null;

export function getDb(): Database {
  if (!singleton) {
    singleton = createDb(env.DATABASE_URL);
  }
  return singleton.db;
}

export async function closeDb(): Promise<void> {
  if (singleton) {
    await singleton.client.end({ timeout: 5 });
    singleton = null;
  }
}
