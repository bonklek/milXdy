import type { BoardSummary, ChanPost, ChanThread } from "./portal-contract";
import { DEFAULT_BOARDS } from "./portal-data";

/** Deck columns are explicit board or thread contexts; identity is always board-scoped. */
export type DeckColumn =
  | { kind: "board"; board: string }
  | { kind: "thread"; board: string; threadId: number; title: string };

/** Local-only deck preferences. `liveSeconds === 0` means live refresh is off. */
export type DeckPrefs = {
  columns: DeckColumn[];
  compact?: boolean;
  liveSeconds: DeckLiveSeconds;
};

export const DECK_LIVE_OPTIONS = [0, 30, 60, 120] as const;
export type DeckLiveSeconds = typeof DECK_LIVE_OPTIONS[number];

/** Bounds every live tick to at most this many sequential catalog/thread reads. */
export const DECK_MAX_COLUMNS = 4;
/** Thread columns keep only the latest posts in the DOM; the reader shows the full thread. */
export const DECK_THREAD_POST_LIMIT = 50;
export const DECK_BOARD_THREAD_LIMIT = 30;

export function deckColumnKey(column: DeckColumn): string {
  return column.kind === "board" ? `board:${column.board}` : `thread:${column.board}/${column.threadId}`;
}

export function deckColumnLabel(column: DeckColumn): string {
  return column.kind === "board" ? `/${column.board}/` : `/${column.board}/ ${column.title || `No. ${column.threadId}`}`;
}

export function normalizeDeckPrefs(value: unknown): DeckPrefs {
  const raw = value && typeof value === "object" ? value as { columns?: unknown; compact?: unknown; liveSeconds?: unknown } : {};
  const liveSeconds = DECK_LIVE_OPTIONS.includes(raw.liveSeconds as DeckLiveSeconds) ? raw.liveSeconds as DeckLiveSeconds : 0;
  let columns: DeckColumn[] = [];
  for (const candidate of Array.isArray(raw.columns) ? raw.columns : []) {
    const column = normalizeDeckColumn(candidate);
    if (column) columns = addDeckColumn(columns, column).columns;
  }
  return { columns, liveSeconds, ...(raw.compact === true ? { compact: true } : {}) };
}

function normalizeDeckColumn(value: unknown): DeckColumn | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.board !== "string" || !DEFAULT_BOARDS.includes(raw.board)) return null;
  if (raw.kind === "board") return { kind: "board", board: raw.board };
  const threadId = raw.threadId;
  if (raw.kind !== "thread" || typeof threadId !== "number" || !Number.isSafeInteger(threadId) || threadId <= 0) return null;
  const title = typeof raw.title === "string" ? raw.title.slice(0, 200) : "";
  return { kind: "thread", board: raw.board, threadId, title: title || `No. ${threadId}` };
}

export type DeckAddResult = { columns: DeckColumn[]; added: boolean; reason?: "duplicate" | "full" };

export function addDeckColumn(columns: DeckColumn[], column: DeckColumn): DeckAddResult {
  const key = deckColumnKey(column);
  if (columns.some((current) => deckColumnKey(current) === key)) return { columns, added: false, reason: "duplicate" };
  if (columns.length >= DECK_MAX_COLUMNS) return { columns, added: false, reason: "full" };
  return { columns: [...columns, column], added: true };
}

export function removeDeckColumn(columns: DeckColumn[], key: string): DeckColumn[] {
  return columns.filter((column) => deckColumnKey(column) !== key);
}

export function moveDeckColumn(columns: DeckColumn[], key: string, delta: -1 | 1): DeckColumn[] {
  const index = columns.findIndex((column) => deckColumnKey(column) === key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= columns.length) return columns;
  const next = [...columns];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * Marks posts newer than the previously seen highest post id. The first load
 * (previousMaxId === null) establishes a baseline without inventing "new" posts.
 */
export function diffThreadPosts(previousMaxId: number | null, posts: ChanPost[]): { freshIds: number[]; maxId: number } {
  const maxId = posts.reduce((max, post) => Math.max(max, post.id), previousMaxId ?? 0);
  if (previousMaxId === null) return { freshIds: [], maxId };
  return { freshIds: posts.filter((post) => post.id > previousMaxId).map((post) => post.id), maxId };
}

/**
 * Compares a fresh catalog against the previous post counts. New threads and
 * threads whose reply count grew are both surfaced; the first load is a baseline.
 */
export function diffCatalog(previous: ReadonlyMap<number, number> | null, threads: ChanThread[]): { freshIds: number[]; counts: Map<number, number> } {
  const counts = new Map(threads.map((thread) => [thread.id, thread.post_count]));
  if (!previous) return { freshIds: [], counts };
  const freshIds = threads
    .filter((thread) => {
      const before = previous.get(thread.id);
      return before === undefined || thread.post_count > before;
    })
    .map((thread) => thread.id);
  return { freshIds, counts };
}

/** Board columns read best in live order: stickies first, then most recently bumped. */
export function sortThreadsByRecent(threads: ChanThread[]): ChanThread[] {
  return [...threads].sort((left, right) => Number(Boolean(right.sticky)) - Number(Boolean(left.sticky))
    || (right.update_time || right.bump_time || 0) - (left.update_time || left.bump_time || 0));
}

export type PulseItem = { board: string; thread: ChanThread };

/**
 * Live board pulse: recently updated threads across already-loaded catalogs.
 * The aggregate /all/ board is skipped so each item keeps its home board identity.
 */
export function livePulse(boards: BoardSummary[], nowSeconds: number, windowSeconds = 15 * 60, limit = 5): PulseItem[] {
  const seen = new Set<string>();
  const items: PulseItem[] = [];
  for (const board of boards) {
    if (board.id === "all") continue;
    for (const thread of board.threads) {
      const home = thread.board || board.id;
      const key = `${home}/${thread.id}`;
      if (seen.has(key) || thread.sticky || !thread.update_time || nowSeconds - thread.update_time > windowSeconds) continue;
      seen.add(key);
      items.push({ board: home, thread });
    }
  }
  return items.sort((left, right) => right.thread.update_time - left.thread.update_time).slice(0, limit);
}

/** Turns transport errors into recoverable, user-readable column states. */
export function describeDeckError(message: string): string {
  if (/\b404\b/u.test(message)) return "Unavailable. It may have been deleted or pruned; remove the column or open native Miladychan.";
  if (/\b429\b/u.test(message)) return "Rate limited by Miladychan. Live refresh slowed down; try again shortly.";
  if (/\b5\d\d\b/u.test(message)) return "Miladychan is not responding right now. Retrying on the next refresh.";
  if (/unavailable|timed out|network|failed to fetch/iu.test(message)) return "Offline or unreachable. Retrying on the next refresh.";
  return message || "Request failed.";
}
