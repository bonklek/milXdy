import { describe, expect, it } from "vitest";
import type { ChanThread, WatchedThread } from "./portal-contract";
import { freshWatchedTotal, markWatchedRead, reconcileWatched } from "./watched-threads";

const watched = (threadId: number, seen: number | null, latest: number | null): WatchedThread => ({
  board: "milady", threadId, title: `No. ${threadId}`, watchedAt: 0, seenPostCount: seen, latestPostCount: latest,
});

const thread = (id: number, postCount: number): ChanThread => ({
  id, time: 0, body: "", post_count: postCount, image_count: 0, update_time: 0, bump_time: 0, subject: "", board: "milady",
});

describe("watched thread counts", () => {
  it("baselines unknown counts, records growth, and leaves unrelated threads alone", () => {
    const start = [watched(1, null, null), watched(2, 3, 3), watched(3, 1, 1)];
    const update = reconcileWatched(start, [thread(1, 4), thread(2, 6)]);
    expect(update.changed).toBe(true);
    expect(update.watched).toEqual([watched(1, 4, 4), watched(2, 3, 6), watched(3, 1, 1)]);
    expect(freshWatchedTotal(update.watched)).toBe(3);
    expect(reconcileWatched(update.watched, [thread(2, 6)]).changed).toBe(false);
  });

  it("marks a loaded thread read", () => {
    const update = markWatchedRead([watched(2, 3, 6)], "milady", 2, 7);
    expect(update).toEqual({ watched: [watched(2, 7, 7)], changed: true });
    expect(markWatchedRead(update.watched, "milady", 2, 7).changed).toBe(false);
  });
});
