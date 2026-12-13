import { existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { dirname, extname, join } from 'node:path';

export interface OfflineTransactionDraft {
  id: string;
  description: string;
  amountMinor: string;
  currency: string;
  date: string;
  kind: 'expense' | 'income';
  createdAt: string;
  syncedAt?: string | null;
}

interface OfflineStoreFile {
  snapshots: Record<string, { dataJson: string; updatedAt: string }>;
  pendingTransactions: OfflineTransactionDraft[];
}

export class OfflineStore {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private readState(): OfflineStoreFile {
    if (!existsSync(this.filePath)) {
      return { snapshots: {}, pendingTransactions: [] };
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<OfflineStoreFile>;
      return {
        snapshots: parsed.snapshots ?? {},
        pendingTransactions: Array.isArray(parsed.pendingTransactions)
          ? parsed.pendingTransactions
          : [],
      };
    } catch {
      return { snapshots: {}, pendingTransactions: [] };
    }
  }

  private writeState(state: OfflineStoreFile): void {
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    renameSync(tmpPath, this.filePath);
  }

  saveSnapshot(key: string, dataJson: string): void {
    const state = this.readState();
    state.snapshots[key] = {
      dataJson,
      updatedAt: new Date().toISOString(),
    };
    this.writeState(state);
  }

  loadSnapshot(key: string): string | null {
    const state = this.readState();
    return state.snapshots[key]?.dataJson ?? null;
  }

  enqueueTransaction(draft: OfflineTransactionDraft): void {
    const state = this.readState();
    state.pendingTransactions.push({ ...draft, syncedAt: null });
    this.writeState(state);
  }

  listPendingTransactions(): OfflineTransactionDraft[] {
    const state = this.readState();
    return state.pendingTransactions.filter((t) => !t.syncedAt);
  }

  markSynced(id: string): boolean {
    const state = this.readState();
    const target = state.pendingTransactions.find((t) => t.id === id && !t.syncedAt);
    if (!target) return false;
    target.syncedAt = new Date().toISOString();
    this.writeState(state);
    return true;
  }
}

export interface WatchedStatementEvent {
  filename: string;
  fullPath: string;
  extension: '.csv' | '.ofx';
  content: string;
}

export function watchStatementsFolder(
  folderPath: string,
  onNewStatement: (event: WatchedStatementEvent) => void,
): { close: () => void } {
  if (!existsSync(folderPath)) {
    mkdirSync(folderPath, { recursive: true });
  }

  const seen = new Set<string>();
  const watcher: FSWatcher = watch(folderPath, (_eventType, filename) => {
    if (!filename) return;
    const ext = extname(filename).toLowerCase();
    if (ext !== '.csv' && ext !== '.ofx') return;

    const fullPath = join(folderPath, filename);
    if (seen.has(fullPath) || !existsSync(fullPath)) return;
    seen.add(fullPath);

    try {
      const content = readFileSync(fullPath, 'utf8');
      onNewStatement({
        filename,
        fullPath,
        extension: ext,
        content,
      });
    } catch {
      seen.delete(fullPath);
    }
  });

  return {
    close: () => watcher.close(),
  };
}
