import { describe, expect, it } from 'vitest';
import { syncBus } from './sync-bus';

describe('SyncEventBus cross-device propagation', () => {
  it('delivers updates to another device of the same user and bumps version', () => {
    const received: Array<{ version: number; source: string }> = [];
    const unsub = syncBus.subscribe('user-a', ['space-1'], (evt) => {
      received.push({ version: evt.version, source: evt.source });
    });

    const v0 = syncBus.getVersion('user-a', ['space-1']);
    const emitted = syncBus.publish({
      userId: 'user-a',
      spaceId: 'space-1',
      source: 'transactions.create',
    });

    expect(emitted.version).toBeGreaterThan(v0);
    expect(syncBus.getVersion('user-a', ['space-1'])).toBe(emitted.version);
    expect(received).toHaveLength(1);
    expect(received[0]?.source).toBe('transactions.create');

    unsub();
  });

  it('propagates space updates to another member sharing the same space', () => {
    const received: string[] = [];
    const unsub = syncBus.subscribe('user-b', ['shared-space'], (evt) => {
      received.push(evt.source);
    });

    syncBus.publish({
      userId: 'user-a',
      spaceId: 'shared-space',
      source: 'bills.create',
    });

    expect(received).toEqual(['bills.create']);
    unsub();
  });
});
