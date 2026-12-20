import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/scripts/seed-admin.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  noExternal: [/^@upside\//],
  outExtension: () => ({ js: '.js' }),
});
