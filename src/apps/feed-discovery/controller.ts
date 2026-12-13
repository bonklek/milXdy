import { createCadenceTracker, recordDismissed, recordShown, wasRecentlyShown, type CadenceTracker, type DiscoveryHistory } from "./cadence";
import { isDiscoveryRoute, isPromotedPost, postIdFromStatusUrl, timelineCell } from "./feed-eligibility";
import { enabledSourceIds, type DiscoverySettings, type DiscoverySourceId } from "./settings";
import type { SourceCache } from "./source-cache";
import type { DiscoveryItem } from "./sources";
import { createDiscoveryInsert, INSERT_ATTRIBUTE } from "./view";

/** Start warming sources this many posts before the next slot, never per counted post. */
const WARM_AHEAD_POSTS = 8;
const MAX_PLACEMENTS = 30;

export type FeedSurface = { kind: string; element: HTMLElement; statusUrl: string | null };

export type DiscoveryControllerDeps = {
  settings: DiscoverySettings;
  history: DiscoveryHistory;
  cache: SourceCache;
  now: () => number;
  random?: () => number;
  pathname: () => string;
  saveHistory: (history: DiscoveryHistory) => void;
  hideSource: (sourceId: DiscoverySourceId) => void;
};

type Placement = { item: DiscoveryItem; element: HTMLElement };

export class DiscoveryController {
  #settings: DiscoverySettings;
  #history: DiscoveryHistory;
  readonly #tracker: CadenceTracker;
  readonly #placements = new Map<string, Placement>();
  readonly #decisions: Record<string, number> = {};

  constructor(private readonly deps: DiscoveryControllerDeps) {
    this.#settings = deps.settings;
    this.#history = deps.history;
    this.#tracker = createCadenceTracker(deps.history.cadence, deps.settings.cadence, deps.random);
  }

  handleSurface(surface: FeedSurface): void {
    if (!this.#settings.enabled || !isDiscoveryRoute(this.deps.pathname())) {
      if (this.#placements.size) this.removeAll();
      return;
    }
    if (surface.kind !== "tweet") return;
    const anchorId = postIdFromStatusUrl(surface.statusUrl);
    const cell = anchorId ? timelineCell(surface.element) : null;
    if (!anchorId || !cell) return;
    this.#clearForeignInsert(cell, anchorId);
    if (isPromotedPost(surface.element)) {
      this.#removePlacement(anchorId);
      return this.#decide("promotedSkipped");
    }
    const placement = this.#placements.get(anchorId);
    if (placement) return this.#reattach(cell, anchorId, placement);
    if (!this.#tracker.countPost(anchorId)) return;
    const now = this.deps.now();
    const { sinceLast, nextGap } = this.#tracker.state();
    if (nextGap - sinceLast <= WARM_AHEAD_POSTS) this.deps.cache.warm(this.#enabledSources());
    if (!this.#tracker.isDue(now)) {
      if (sinceLast % 10 === 0) this.persist();
      return;
    }
    // Inserting above the viewport would shift what the reader is looking at.
    if (surface.element.getBoundingClientRect().bottom < 0) return this.#decide("aboveViewport");
    const item = this.#pickItem(now);
    if (!item) return this.#decide("noItem");
    this.#insert(cell, anchorId, item, now);
  }

  updateSettings(next: DiscoverySettings): void {
    this.#settings = next;
    this.#tracker.setMean(next.cadence);
    this.deps.cache.abortAll();
    this.#removeWhere((item) => !next.enabled || !next.sources[item.sourceId]);
    this.warm();
  }

  warm(): void {
    if (this.#settings.enabled && isDiscoveryRoute(this.deps.pathname())) this.deps.cache.warm(this.#enabledSources());
  }

  removeAll(): void {
    for (const anchorId of Array.from(this.#placements.keys())) this.#removePlacement(anchorId);
    for (const element of document.querySelectorAll(`[${INSERT_ATTRIBUTE}]`)) element.remove();
  }

  persist(): void {
    this.#history = { ...this.#history, cadence: this.#tracker.state() };
    this.deps.saveHistory(this.#history);
  }

  /** Counts, settings and reasons only; never post text, handles or URLs. */
  diagnostics(): Record<string, unknown> {
    const state = this.#tracker.state();
    return {
      cadence: this.#settings.cadence,
      sources: this.#enabledSources(),
      countedPosts: this.#tracker.countedPosts(),
      sinceLast: state.sinceLast,
      nextGap: state.nextGap,
      placements: this.#placements.size,
      decisions: { ...this.#decisions },
      sourceCache: this.deps.cache.diagnostics(),
    };
  }

  #enabledSources(): DiscoverySourceId[] {
    return enabledSourceIds(this.#settings);
  }

  #decide(reason: string): void {
    this.#decisions[reason] = (this.#decisions[reason] ?? 0) + 1;
  }

  #itemStillValid(item: DiscoveryItem, now: number): boolean {
    return this.#settings.sources[item.sourceId] && item.expiresAt > now && !this.#history.dismissed.includes(item.id);
  }

  #pickItem(now: number): DiscoveryItem | null {
    const placed = new Set(Array.from(this.#placements.values(), (entry) => entry.item.id));
    return this.deps.cache.pick(this.#enabledSources(), (candidate) => this.#itemStillValid(candidate, now)
      && !placed.has(candidate.id)
      && !wasRecentlyShown(this.#history, candidate.id, now));
  }

  #removePlacement(anchorId: string): void {
    this.#placements.get(anchorId)?.element.remove();
    this.#placements.delete(anchorId);
  }

  #removeWhere(predicate: (item: DiscoveryItem) => boolean): void {
    for (const [anchorId, placement] of Array.from(this.#placements)) if (predicate(placement.item)) this.#removePlacement(anchorId);
  }

  /** Re-render or virtualization: put the same insert back next to the same post, never a new one. */
  #reattach(cell: HTMLElement, anchorId: string, placement: Placement): void {
    if (!this.#itemStillValid(placement.item, this.deps.now())) {
      this.#removePlacement(anchorId);
      this.#decide("staleRemoved");
      return;
    }
    if (placement.element.parentElement !== cell) cell.append(placement.element);
    this.#decide("reattached");
  }

  #clearForeignInsert(cell: HTMLElement, anchorId: string): void {
    const existing = cell.querySelector<HTMLElement>(`:scope > [${INSERT_ATTRIBUTE}]`);
    if (existing && existing.dataset.anchor !== anchorId) existing.remove();
  }

  #insert(cell: HTMLElement, anchorId: string, item: DiscoveryItem, now: number): void {
    const element = createDiscoveryInsert(item, anchorId, {
      onDismiss: (current) => this.#dismiss(current, anchorId, cell),
      onHideSource: (current) => {
        this.#removeWhere((candidate) => candidate.sourceId === current.sourceId);
        this.deps.hideSource(current.sourceId);
      },
    }, now);
    cell.append(element);
    this.#placements.set(anchorId, { item, element });
    while (this.#placements.size > MAX_PLACEMENTS) {
      const oldest = this.#placements.keys().next().value;
      if (oldest === undefined) break;
      this.#removePlacement(oldest);
    }
    this.#tracker.recordInsert(now);
    this.#history = recordShown(this.#history, item.id, now);
    this.persist();
    this.#decide(`inserted:${item.sourceId}`);
  }

  #dismiss(item: DiscoveryItem, anchorId: string, cell: HTMLElement): void {
    this.#history = recordDismissed(this.#history, item.id);
    this.#removePlacement(anchorId);
    this.persist();
    this.#decide("dismissed");
    cell.querySelector<HTMLElement>("article")?.focus({ preventScroll: true });
  }
}

export function createDiscoveryController(deps: DiscoveryControllerDeps): DiscoveryController {
  return new DiscoveryController(deps);
}
