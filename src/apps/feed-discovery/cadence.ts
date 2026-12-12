import { normalizeCadence } from "./settings";

/** Smallest spacing ever drawn, whatever the dial says. */
export const MIN_GAP = 10;
/** Randomized spacing spans mean * [1 - SPREAD, 1 + SPREAD], so the average stays at the mean. */
export const GAP_SPREAD = 0.4;
/** Time guardrail so fast scrolling, reloads or virtualization never produce clusters. */
export const MIN_INSERT_INTERVAL_MS = 45_000;
/** After a dial change, wait at least this many more posts instead of backfilling. */
export const MIN_DEFER_AFTER_CHANGE = 5;
const MAX_SEEN_POSTS = 1500;

export const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SHOWN_HISTORY = 60;
const MAX_DISMISSED = 200;

export type CadenceState = {
  sinceLast: number;
  nextGap: number;
  lastInsertAt: number;
};

export type DiscoveryHistory = {
  cadence: CadenceState;
  shown: Array<{ id: string; at: number }>;
  dismissed: string[];
};

export function drawGap(mean: number, random: () => number = Math.random): number {
  const normalized = normalizeCadence(mean);
  const factor = 1 - GAP_SPREAD + random() * GAP_SPREAD * 2;
  return Math.max(MIN_GAP, Math.round(normalized * factor));
}

export function emptyHistory(mean: number, random: () => number = Math.random): DiscoveryHistory {
  return { cadence: { sinceLast: 0, nextGap: drawGap(mean, random), lastInsertAt: 0 }, shown: [], dismissed: [] };
}

export function normalizeHistory(raw: unknown, mean: number, now: number, random: () => number = Math.random): DiscoveryHistory {
  const fallback = emptyHistory(mean, random);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fallback;
  const value = raw as Record<string, unknown>;
  const cadence = value.cadence && typeof value.cadence === "object" ? value.cadence as Record<string, unknown> : {};
  const finite = (input: unknown, otherwise: number) => (typeof input === "number" && Number.isFinite(input) && input >= 0 ? input : otherwise);
  const shown = Array.isArray(value.shown)
    ? value.shown
      .filter((entry): entry is { id: string; at: number } => Boolean(entry)
        && typeof (entry as { id?: unknown }).id === "string"
        && typeof (entry as { at?: unknown }).at === "number")
      .filter((entry) => now - entry.at < RECENT_WINDOW_MS)
      .slice(-MAX_SHOWN_HISTORY)
    : [];
  const dismissed = Array.isArray(value.dismissed)
    ? value.dismissed.filter((id): id is string => typeof id === "string").slice(-MAX_DISMISSED)
    : [];
  const lastInsertAt = Math.min(finite(cadence.lastInsertAt, 0), now);
  return {
    cadence: {
      sinceLast: Math.floor(finite(cadence.sinceLast, 0)),
      nextGap: Math.max(MIN_GAP, Math.floor(finite(cadence.nextGap, fallback.cadence.nextGap))),
      lastInsertAt,
    },
    shown,
    dismissed,
  };
}

export type CadenceTracker = {
  /** Count one eligible real post. Returns false when the post was already counted. */
  countPost(postId: string): boolean;
  isDue(now: number): boolean;
  recordInsert(now: number): void;
  setMean(mean: number): void;
  state(): CadenceState;
  countedPosts(): number;
};

export function createCadenceTracker(
  initial: CadenceState,
  mean: number,
  random: () => number = Math.random,
): CadenceTracker {
  const seen = new Set<string>();
  let currentMean = normalizeCadence(mean);
  let state: CadenceState = { ...initial };
  let counted = 0;
  return {
    countPost(postId) {
      if (!postId || seen.has(postId)) return false;
      seen.add(postId);
      if (seen.size > MAX_SEEN_POSTS) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) seen.delete(oldest);
      }
      counted += 1;
      state = { ...state, sinceLast: state.sinceLast + 1 };
      return true;
    },
    isDue(now) {
      return state.sinceLast >= state.nextGap && now - state.lastInsertAt >= MIN_INSERT_INTERVAL_MS;
    },
    recordInsert(now) {
      state = { sinceLast: 0, nextGap: drawGap(currentMean, random), lastInsertAt: now };
    },
    setMean(next) {
      const normalized = normalizeCadence(next);
      if (normalized === currentMean) return;
      currentMean = normalized;
      // Changing the dial shapes future placement only; it never backfills.
      state = { ...state, nextGap: Math.max(drawGap(currentMean, random), state.sinceLast + MIN_DEFER_AFTER_CHANGE) };
    },
    state: () => ({ ...state }),
    countedPosts: () => counted,
  };
}

export function wasRecentlyShown(history: DiscoveryHistory, id: string, now: number): boolean {
  return history.shown.some((entry) => entry.id === id && now - entry.at < RECENT_WINDOW_MS);
}

export function recordShown(history: DiscoveryHistory, id: string, now: number): DiscoveryHistory {
  const shown = [...history.shown.filter((entry) => entry.id !== id && now - entry.at < RECENT_WINDOW_MS), { id, at: now }];
  return { ...history, shown: shown.slice(-MAX_SHOWN_HISTORY) };
}

export function recordDismissed(history: DiscoveryHistory, id: string): DiscoveryHistory {
  if (history.dismissed.includes(id)) return history;
  return { ...history, dismissed: [...history.dismissed, id].slice(-MAX_DISMISSED) };
}
