import { sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index';

export type Database = PostgresJsDatabase<typeof schema>;

export interface DbConnection {
  db: Database;
  client: postgres.Sql;
}

export function createDb(databaseUrl: string): DbConnection {
  const client = postgres(databaseUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  const db = drizzle(client, { schema });
  return { db, client };
}

export async function withSpaceContext<T>(
  db: Database,
  spaceId: string,
  fn: (tx: Database) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_space_id', ${spaceId}, true)`);
    return fn(tx as unknown as Database);
  });
}
