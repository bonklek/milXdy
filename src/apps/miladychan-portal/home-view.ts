import type { BoardSummary, WatchedThread } from "./portal-contract";
import { boardTheme, relativeTime } from "./portal-data";
import { livePulse } from "./deck-model";
import { unreadWatchedPosts } from "./watched-threads";

type HomeHandlers = {
  openThread: (board: string, threadId: number) => void;
  unwatch: (board: string, threadId: number) => void;
};

export function createWatchedSection(watchedThreads: WatchedThread[], handlers: HomeHandlers): HTMLElement {
  const watched = document.createElement("section");
  watched.className = "milxdy-chan-watched";
  const heading = document.createElement("strong");
  heading.textContent = "Watched threads";
  const list = document.createElement("div");
  list.className = "milxdy-chan-watched-list";
  for (const thread of watchedThreads) {
    const item = document.createElement("div");
    item.className = "milxdy-chan-watched-item";
    const unread = unreadWatchedPosts(thread);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "milxdy-chan-watched-open";
    open.textContent = `/${thread.board}/ ${thread.title || `No. ${thread.threadId}`}${unread ? ` (+${unread} new)` : ""}`;
    open.title = `Open /${thread.board}/ No. ${thread.threadId}`;
    open.addEventListener("click", () => handlers.openThread(thread.board, thread.threadId));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "milxdy-chan-watched-remove";
    remove.textContent = "Unwatch";
    remove.setAttribute("aria-label", `Unwatch /${thread.board}/ No. ${thread.threadId}`);
    remove.addEventListener("click", () => handlers.unwatch(thread.board, thread.threadId));
    item.append(open, remove);
    list.append(item);
  }
  watched.append(heading, list);
  return watched;
}

/** "Active now" pulse built only from catalogs the portal already loaded; it makes no requests. */
export function createPulseSection(boards: BoardSummary[], nowSeconds: number, handlers: HomeHandlers): HTMLElement | null {
  const items = livePulse(boards, nowSeconds);
  if (!items.length) return null;
  const section = document.createElement("section");
  section.className = "milxdy-chan-pulse";
  section.setAttribute("aria-label", "Threads active in the last 15 minutes");
  const heading = document.createElement("strong");
  heading.textContent = "Active now";
  heading.title = "Threads with a post in the last 15 minutes, from the boards loaded above.";
  section.append(heading);
  for (const { board, thread } of items) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "milxdy-chan-pulse-item";
    open.dataset.boardTheme = boardTheme(board);
    open.textContent = `/${board}/ ${thread.subject || `No. ${thread.id}`} · ${thread.post_count}p · ${relativeTime(thread.update_time)}`;
    open.title = `Open /${board}/ No. ${thread.id}`;
    open.addEventListener("click", () => handlers.openThread(board, thread.id));
    section.append(open);
  }
  return section;
}
