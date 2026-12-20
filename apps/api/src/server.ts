import { serve } from '@hono/node-server';
import { closeDb } from './db';
import { env } from './env';
import { app } from './index';

const server = serve(
  {
    fetch: app.fetch,
    hostname: '0.0.0.0',
    port: env.PORT,
  },
  (info) => {
    console.log(`[upside-api] listening on http://0.0.0.0:${info.port}`);
  },
);

const shutdown = async () => {
  console.log('[upside-api] shutting down...');
  server.close();
  await closeDb();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
