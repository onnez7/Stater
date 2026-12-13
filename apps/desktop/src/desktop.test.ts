import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { OfflineStore, watchStatementsFolder, type WatchedStatementEvent } from './offline-store';

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'stater-desktop-test-'));
  tempDirs.push(dir);
  return dir;
}

describe('Desktop OfflineStore & Statement Watcher', () => {
  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists snapshots and offline transaction queue atomically', () => {
    const dir = makeTempDir();
    const store = new OfflineStore(join(dir, 'offline.json'));

    store.saveSnapshot('overview:space1', JSON.stringify({ netWorthMinor: '150000' }));
    expect(store.loadSnapshot('overview:space1')).toBe('{"netWorthMinor":"150000"}');
    expect(store.loadSnapshot('missing')).toBeNull();

    store.enqueueTransaction({
      id: 'tx-off-1',
      description: 'Café offline',
      amountMinor: '-1250',
      currency: 'BRL',
      date: '2026-12-13',
      kind: 'expense',
      createdAt: '2026-12-13T12:00:00Z',
    });

    expect(store.listPendingTransactions()).toHaveLength(1);
    expect(store.markSynced('tx-off-1')).toBe(true);
    expect(store.listPendingTransactions()).toHaveLength(0);
  });

  it('watches a folder and detects new CSV/OFX statements while ignoring unrelated files', async () => {
    const dir = makeTempDir();
    const detected: WatchedStatementEvent[] = [];

    const watcher = watchStatementsFolder(dir, (evt) => {
      detected.push(evt);
    });

    writeFileSync(join(dir, 'notes.txt'), 'ignore me', 'utf8');
    writeFileSync(join(dir, 'extrato-dez.csv'), 'data;valor\n2026-12-13;-45.00', 'utf8');

    await new Promise((r) => setTimeout(r, 250));
    watcher.close();

    expect(detected.some((e) => e.filename === 'extrato-dez.csv' && e.extension === '.csv')).toBe(
      true,
    );
    expect(detected.some((e) => e.filename === 'notes.txt')).toBe(false);
  });
});
