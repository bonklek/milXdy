import { DiscoverySourceError, type DiscoveryItem, type DiscoverySourceAdapter } from "./sources";
import type { DiscoverySourceId } from "./settings";

const FAILURE_BACKOFF_MS = 5 * 60 * 1000;
const RATE_LIMIT_BACKOFF_MS = 15 * 60 * 1000;
const MAX_ITEMS_PER_SOURCE = 50;

type CacheEntry = {
  items: DiscoveryItem[];
  loadedAt: number;
  retryAt: number;
  loads: number;
  failures: number;
  lastFailure: string | null;
  controller: AbortController | null;
};

export type SourceCacheDiagnostics = Record<string, {
  items: number;
  loads: number;
  failures: number;
  lastFailure: string | null;
  network: boolean;
  pending: boolean;
}>;

export type SourceCache = {
  /** Load enabled sources whose cache is stale. Never called per counted post. */
  warm(enabled: readonly DiscoverySourceId[]): void;
  /** Pick one cached, unexpired item from an enabled source, or null. */
  pick(enabled: readonly DiscoverySourceId[], eligible: (item: DiscoveryItem) => boolean): DiscoveryItem | null;
  /** Cancel in-flight loads; their late results are ignored. */
  abortAll(): void;
  diagnostics(): SourceCacheDiagnostics;
};

export function createSourceCache(
  adapters: readonly DiscoverySourceAdapter[],
  options: { now?: () => number; random?: () => number; onLoaded?: () => void } = {},
): SourceCache {
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const entries = new Map<DiscoverySourceId, CacheEntry>();
  const adapterById = new Map(adapters.map((adapter) => [adapter.id, adapter]));
  const entryFor = (id: DiscoverySourceId): CacheEntry => {
    let entry = entries.get(id);
    if (!entry) {
      entry = { items: [], loadedAt: Number.NEGATIVE_INFINITY, retryAt: 0, loads: 0, failures: 0, lastFailure: null, controller: null };
      entries.set(id, entry);
    }
    return entry;
  };

  async function load(adapter: DiscoverySourceAdapter, entry: CacheEntry): Promise<void> {
    const controller = new AbortController();
    entry.controller = controller;
    entry.loads += 1;
    try {
      const items = await adapter.load({ signal: controller.signal, now: now() });
      if (controller.signal.aborted) return;
      entry.items = items.filter((item) => item.sourceId === adapter.id).slice(0, MAX_ITEMS_PER_SOURCE);
      entry.loadedAt = now();
      entry.lastFailure = null;
      options.onLoaded?.();
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof DiscoverySourceError ? error.code : "failed";
      entry.failures += 1;
      entry.lastFailure = code;
      entry.retryAt = now() + (code === "rate-limited" ? RATE_LIMIT_BACKOFF_MS : FAILURE_BACKOFF_MS);
    } finally {
      if (entry.controller === controller) entry.controller = null;
    }
  }

  return {
    warm(enabled) {
      const current = now();
      for (const id of enabled) {
        const adapter = adapterById.get(id);
        if (!adapter) continue;
        const entry = entryFor(id);
        if (entry.controller || current < entry.retryAt) continue;
        if (current - entry.loadedAt < adapter.ttlMs) continue;
        void load(adapter, entry);
      }
    },
    pick(enabled, eligible) {
      const current = now();
      // Pick a source first so large sources do not crowd out small ones.
      const groups = enabled
        .map((id) => (entries.get(id)?.items ?? []).filter((item) => item.expiresAt > current && eligible(item)))
        .filter((items) => items.length > 0);
      if (!groups.length) return null;
      const group = groups[Math.floor(random() * groups.length)] ?? groups[0];
      return group[Math.floor(random() * group.length)] ?? null;
    },
    abortAll() {
      for (const entry of entries.values()) {
        entry.controller?.abort();
        entry.controller = null;
      }
    },
    diagnostics() {
      return Object.fromEntries(Array.from(entries, ([id, entry]) => [id, {
        items: entry.items.length,
        loads: entry.loads,
        failures: entry.failures,
        lastFailure: entry.lastFailure,
        network: adapterById.get(id)?.network === true,
        pending: entry.controller !== null,
      }]));
    },
  };
}
