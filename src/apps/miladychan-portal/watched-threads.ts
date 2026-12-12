import type { ChanThread, WatchedThread } from "./portal-contract";

export type WatchedUpdate = { watched: WatchedThread[]; changed: boolean };

/** Records the latest known post counts for watched threads found in loaded data. */
export function reconcileWatched(watched: WatchedThread[], threads: ChanThread[]): WatchedUpdate {
  let changed = false;
  const counts = new Map(threads.map((thread) => [`${thread.board}/${thread.id}`, thread.post_count]));
  const next = watched.map((current) => {
    const postCount = counts.get(`${current.board}/${current.threadId}`);
    if (postCount === undefined) return current;
    if (current.latestPostCount === null || current.seenPostCount === null) {
      changed = true;
      return { ...current, seenPostCount: postCount, latestPostCount: postCount };
    }
    if (current.latestPostCount === postCount) return current;
    changed = true;
    return { ...current, latestPostCount: postCount };
  });
  return { watched: next, changed };
}

export function markWatchedRead(watched: WatchedThread[], board: string, threadId: number, postCount: number): WatchedUpdate {
  let changed = false;
  const next = watched.map((current) => {
    if (current.board !== board || current.threadId !== threadId) return current;
    if (current.seenPostCount === postCount && current.latestPostCount === postCount) return current;
    changed = true;
    return { ...current, seenPostCount: postCount, latestPostCount: postCount };
  });
  return { watched: next, changed };
}

export function unreadWatchedPosts(thread: WatchedThread): number {
  return Math.max(0, (thread.latestPostCount ?? 0) - (thread.seenPostCount ?? 0));
}

export function freshWatchedTotal(watched: WatchedThread[]): number {
  return watched.reduce((total, thread) => total + unreadWatchedPosts(thread), 0);
}
