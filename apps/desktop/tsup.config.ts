import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts', 'src/preload.ts'],
  format: ['cjs'],
  target: 'node22',
  clean: true,
  external: ['electron', 'electron-updater'],
  outExtension: () => ({ js: '.js' }),
});
