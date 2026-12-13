import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChanThread } from "./portal-contract";
import { DECK_STORAGE_KEY, PortalDeck } from "./portal-deck";

const scheduler = {
  timeout(callback: () => void, delayMs: number) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

const thread = (id: number, overrides: Partial<ChanThread> = {}): ChanThread => ({
  id, time: 0, body: "", post_count: 1, image_count: 0, update_time: 0, bump_time: 0, subject: "", board: "milady", ...overrides,
});

function createHarness(stored: unknown, respond: (url: string) => unknown) {
  const urls: string[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const saved: Record<string, unknown>[] = [];
  const loaded: ChanThread[][] = [];
  const deck = new PortalDeck({
    scheduler,
    fetchJson: async <T,>(url: string) => {
      urls.push(url);
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await Promise.resolve();
      concurrent -= 1;
      const value = respond(url);
      if (value instanceof Error) throw value;
      return value as T;
    },
    storage: {
      get: async () => ({ [DECK_STORAGE_KEY]: stored }),
      set: async (values) => { saved.push(values); },
    },
    isActive: () => true,
    requestRender: () => undefined,
    openThread: () => undefined,
    replyInReader: () => undefined,
    onThreadsLoaded: (threads) => { loaded.push(threads); },
  });
  return { deck, urls, saved, loaded, maxConcurrent: () => maxConcurrent };
}

describe("Miladychan deck controller", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("reads only existing public catalog and thread JSON, one column at a time", async () => {
    const harness = createHarness({ columns: [{ kind: "board", board: "milady" }, { kind: "thread", board: "remilio", threadId: 5, title: "t" }] }, (url) => (
      url.endsWith("/catalog") ? { threads: [thread(1)] } : thread(5, { board: "remilio", post_count: 2, posts: [thread(6, { board: "remilio" })] })
    ));
    await harness.deck.load();
    await harness.deck.refreshAll();
    expect(harness.urls).toEqual([
      "https://boards.miladychan.org/json/boards/milady/catalog",
      "https://boards.miladychan.org/json/boards/remilio/5",
    ]);
    expect(harness.maxConcurrent()).toBe(1);
    expect(harness.loaded.at(-1)?.[0]).toMatchObject({ board: "remilio", id: 5, post_count: 2 });
  });

  it("stops requesting columns when the deck closes mid-refresh", async () => {
    const harness = createHarness({ columns: [{ kind: "board", board: "milady" }, { kind: "board", board: "ai" }] }, () => {
      harness.deck.setVisible(false);
      return { threads: [] };
    });
    await harness.deck.load();
    harness.deck.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.urls).toHaveLength(1);
  });

  it("polls only while visible with live refresh on, and stops when hidden from the portal", async () => {
    const harness = createHarness({ liveSeconds: 30, columns: [{ kind: "board", board: "milady" }] }, () => ({ threads: [] }));
    await harness.deck.load();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(harness.urls).toHaveLength(0);
    harness.deck.setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.urls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(harness.urls).toHaveLength(2);
    harness.deck.setVisible(false);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(harness.urls).toHaveLength(2);
  });

  it("does not poll on a timer when live refresh is off", async () => {
    const harness = createHarness({ columns: [{ kind: "board", board: "milady" }] }, () => ({ threads: [] }));
    await harness.deck.load();
    harness.deck.setVisible(true);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(harness.urls).toHaveLength(1);
  });

  it("keeps failed columns and persists bounded column changes locally", async () => {
    const harness = createHarness({ columns: [] }, () => new Error("HTTP 404"));
    await harness.deck.load();
    expect(harness.deck.add({ kind: "board", board: "milady" })).toBe("Added to deck.");
    expect(harness.deck.add({ kind: "board", board: "milady" })).toBe("Already in the deck.");
    for (const board of ["a", "ai", "v"]) harness.deck.add({ kind: "board", board });
    expect(harness.deck.add({ kind: "board", board: "pol" })).toMatch(/holds 4 columns/u);
    await harness.deck.refreshAll();
    expect(harness.deck.columns).toHaveLength(4);
    expect(harness.saved.at(-1)?.[DECK_STORAGE_KEY]).toMatchObject({ version: 1, liveSeconds: 0 });
  });
});
