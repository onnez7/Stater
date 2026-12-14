export interface SyncEventPayload {
  version: number;
  userId: string;
  spaceId: string | null;
  source: string;
  ts: string;
}

type SyncListener = (event: SyncEventPayload) => void;

interface Subscriber {
  id: string;
  userId: string;
  spaceIds: Set<string>;
  listener: SyncListener;
}

class SyncEventBus {
  private globalVersion = 1;
  private readonly userVersions = new Map<string, number>();
  private readonly spaceVersions = new Map<string, number>();
  private readonly subscribers = new Map<string, Subscriber>();
  private nextSubId = 1;

  publish(input: { userId: string; spaceId?: string | null; source?: string }): SyncEventPayload {
    this.globalVersion += 1;
    const version = this.globalVersion;
    const spaceId = input.spaceId ?? null;

    this.userVersions.set(input.userId, version);
    if (spaceId) {
      this.spaceVersions.set(spaceId, version);
    }

    const payload: SyncEventPayload = {
      version,
      userId: input.userId,
      spaceId,
      source: input.source ?? 'mutation',
      ts: new Date().toISOString(),
    };

    for (const sub of this.subscribers.values()) {
      const matchesUser = sub.userId === input.userId;
      const matchesSpace = spaceId !== null && sub.spaceIds.has(spaceId);
      if (matchesUser || matchesSpace) {
        try {
          sub.listener(payload);
        } catch {
          // Ignore broken subscriber stream; cleaned up on abort
        }
      }
    }

    return payload;
  }

  getVersion(userId: string, spaceIds: string[]): number {
    let maxVer = this.userVersions.get(userId) ?? 1;
    for (const spId of spaceIds) {
      const sv = this.spaceVersions.get(spId) ?? 1;
      if (sv > maxVer) maxVer = sv;
    }
    return maxVer;
  }

  subscribe(userId: string, spaceIds: string[], listener: SyncListener): () => void {
    const id = `sub_${this.nextSubId++}`;
    this.subscribers.set(id, {
      id,
      userId,
      spaceIds: new Set(spaceIds),
      listener,
    });
    return () => {
      this.subscribers.delete(id);
    };
  }

  getSubscriberCount(): number {
    return this.subscribers.size;
  }
}

export const syncBus = new SyncEventBus();
