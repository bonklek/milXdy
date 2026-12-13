import { describe, expect, it } from "vitest";
import type { BoardSummary, ChanThread } from "./portal-contract";
import {
  DECK_MAX_COLUMNS,
  addDeckColumn,
  deckColumnKey,
  describeDeckError,
  diffCatalog,
  diffThreadPosts,
  livePulse,
  moveDeckColumn,
  normalizeDeckPrefs,
  removeDeckColumn,
  sortThreadsByRecent,
  type DeckColumn,
} from "./deck-model";

const thread = (id: number, overrides: Partial<ChanThread> = {}): ChanThread => ({
  id, time: 0, body: "", post_count: 1, image_count: 0, update_time: 0, bump_time: 0, subject: "", board: "milady", ...overrides,
});

const board = (id: string, threads: ChanThread[]): BoardSummary => ({
  id, title: id, loading: false, error: "", threads, activeScore: 0, connected: 0, latestUpdate: 0,
});

describe("Miladychan deck columns", () => {
  it("normalizes stored prefs to supported boards, valid threads, unique keys, and the column bound", () => {
    const prefs = normalizeDeckPrefs({
      liveSeconds: 15,
      columns: [
        { kind: "board", board: "milady" },
        { kind: "board", board: "milady" },
        { kind: "board", board: "unknown" },
        { kind: "thread", board: "remilio", threadId: -4 },
        { kind: "thread", board: "remilio", threadId: 9, title: "x".repeat(300) },
        { kind: "board", board: "a" },
        { kind: "board", board: "ai" },
        { kind: "board", board: "v" },
      ],
    });
    expect(prefs.liveSeconds).toBe(0);
    expect(prefs.columns.map(deckColumnKey)).toEqual(["board:milady", "thread:remilio/9", "board:a", "board:ai"]);
    expect((prefs.columns[1] as Extract<DeckColumn, { kind: "thread" }>).title).toHaveLength(200);
    expect(normalizeDeckPrefs({ liveSeconds: 60 }).liveSeconds).toBe(60);
    expect(normalizeDeckPrefs({ compact: true }).compact).toBe(true);
    expect(normalizeDeckPrefs(null)).toEqual({ columns: [], liveSeconds: 0 });
  });

  it("adds, rejects, removes, and reorders columns without mutating input", () => {
    const start: DeckColumn[] = [{ kind: "board", board: "milady" }];
    expect(addDeckColumn(start, { kind: "board", board: "milady" })).toMatchObject({ added: false, reason: "duplicate" });
    let columns = start;
    for (const id of ["a", "ai", "v"]) columns = addDeckColumn(columns, { kind: "board", board: id }).columns;
    expect(columns).toHaveLength(DECK_MAX_COLUMNS);
    expect(addDeckColumn(columns, { kind: "board", board: "pol" })).toMatchObject({ added: false, reason: "full" });
    expect(moveDeckColumn(columns, "board:a", -1).map(deckColumnKey)).toEqual(["board:a", "board:milady", "board:ai", "board:v"]);
    expect(moveDeckColumn(columns, "board:milady", -1)).toBe(columns);
    expect(removeDeckColumn(columns, "board:ai").map(deckColumnKey)).toEqual(["board:milady", "board:a", "board:v"]);
    expect(start).toHaveLength(1);
  });
});

describe("Miladychan live diffs", () => {
  it("treats the first thread load as a baseline and then marks only newer posts", () => {
    const posts = [thread(10), thread(11), thread(12)];
    expect(diffThreadPosts(null, posts)).toEqual({ freshIds: [], maxId: 12 });
    expect(diffThreadPosts(11, posts)).toEqual({ freshIds: [12], maxId: 12 });
    expect(diffThreadPosts(20, posts)).toEqual({ freshIds: [], maxId: 20 });
  });

  it("marks new and bumped catalog threads after a baseline load", () => {
    const first = diffCatalog(null, [thread(1, { post_count: 3 }), thread(2, { post_count: 1 })]);
    expect(first.freshIds).toEqual([]);
    const next = diffCatalog(first.counts, [thread(1, { post_count: 3 }), thread(2, { post_count: 4 }), thread(3)]);
    expect(next.freshIds).toEqual([2, 3]);
  });

  it("orders board columns by recent bumps with stickies first", () => {
    const ordered = sortThreadsByRecent([thread(1, { update_time: 5 }), thread(2, { update_time: 9 }), thread(3, { sticky: true })]);
    expect(ordered.map((item) => item.id)).toEqual([3, 2, 1]);
  });
});

describe("Miladychan live pulse", () => {
  it("lists recent non-sticky threads with their home board, skipping /all/ duplicates", () => {
    const now = 10_000;
    const boards = [
      board("all", [thread(1, { update_time: now - 5, board: "milady" })]),
      board("milady", [thread(1, { update_time: now - 5 }), thread(2, { update_time: now - 2_000 }), thread(3, { update_time: now - 1, sticky: true })]),
      board("remilio", [thread(7, { update_time: now - 60, board: "remilio" })]),
    ];
    expect(livePulse(boards, now).map((item) => `${item.board}/${item.thread.id}`)).toEqual(["milady/1", "remilio/7"]);
    expect(livePulse(boards, now, 900, 1)).toHaveLength(1);
  });
});

describe("Miladychan deck error states", () => {
  it("explains deleted, rate-limited, upstream, and offline failures", () => {
    expect(describeDeckError("HTTP 404")).toMatch(/deleted or pruned/u);
    expect(describeDeckError("HTTP 429")).toMatch(/Rate limited/u);
    expect(describeDeckError("HTTP 502")).toMatch(/not responding/u);
    expect(describeDeckError("Extension fetch unavailable.")).toMatch(/Offline/u);
    expect(describeDeckError("odd")).toBe("odd");
  });
});
