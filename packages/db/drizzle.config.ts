import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'drizzle-kit';

for (const candidate of ['.env', '../../.env']) {
  const fullPath = resolve(process.cwd(), candidate);
  if (existsSync(fullPath)) {
    try {
      process.loadEnvFile?.(fullPath);
    } catch {
      // Ignore unreadable env file
    }
  }
}

export default defineConfig({
  schema: './src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://Upside:Upside_dev@localhost:5432/Upside',
  },
  verbose: true,
  strict: true,
});
