import type { ChanThread } from "./portal-contract";
import { DEFAULT_BOARDS, boardTheme, compactText, nativeDestinationUrl, relativeTime } from "./portal-data";
import { createPost, emptyState, loadingState } from "./portal-post-view";
import {
  DECK_BOARD_THREAD_LIMIT,
  DECK_LIVE_OPTIONS,
  DECK_MAX_COLUMNS,
  DECK_THREAD_POST_LIMIT,
  deckColumnKey,
  deckColumnLabel,
  type DeckColumn,
  type DeckLiveSeconds,
} from "./deck-model";

export type DeckColumnState = {
  loading: boolean;
  error: string;
  loadedAt: number;
  freshIds: Set<number>;
  maxId: number | null;
  counts: Map<number, number> | null;
  threads?: ChanThread[];
  thread?: ChanThread;
};

export type DeckViewHandlers = {
  setCompact: (compact: boolean) => void;
  setLive: (seconds: DeckLiveSeconds) => void;
  refresh: () => void;
  add: (column: DeckColumn) => void;
  remove: (key: string) => void;
  move: (key: string, delta: -1 | 1) => void;
  markSeen: (key: string) => void;
  openThread: (board: string, threadId: number) => void;
  replyInReader: (board: string, threadId: number, postId: number) => void;
};

type DeckRenderInput = {
  columns: readonly DeckColumn[];
  compact: boolean;
  liveSeconds: DeckLiveSeconds;
  state: (column: DeckColumn) => DeckColumnState | undefined;
  status: string;
  scroll: Map<string, { top: number; atBottom: boolean }>;
  handlers: DeckViewHandlers;
};

export function renderDeck(body: HTMLElement, input: DeckRenderInput): void {
  const deck = document.createElement("section");
  deck.className = "milxdy-chan-deck";
  deck.dataset.compact = String(input.compact);
  deck.setAttribute("aria-label", "Miladychan deck");
  deck.append(createToolbar(input));
  if (!input.columns.length) {
    deck.append(createDeckEmptyState(input.handlers));
    body.append(deck);
    return;
  }
  const columns = document.createElement("div");
  columns.className = "milxdy-chan-deck-columns";
  columns.addEventListener("keydown", moveColumnFocus);
  input.columns.forEach((column, index) => columns.append(createColumn(column, index, input)));
  deck.append(columns);
  body.append(deck);
  restoreScroll(columns, input);
}

function createToolbar(input: DeckRenderInput): HTMLElement {
  const toolbar = document.createElement("div");
  toolbar.className = "milxdy-chan-deck-toolbar";
  const live = document.createElement("select");
  live.setAttribute("aria-label", "Live refresh interval");
  live.title = "Live refresh reads public board JSON on this interval while the deck is visible. It pauses when this tab is hidden.";
  for (const seconds of DECK_LIVE_OPTIONS) {
    const option = document.createElement("option");
    option.value = String(seconds);
    option.textContent = seconds ? `Live: ${seconds < 60 ? `${seconds}s` : `${seconds / 60}m`}` : "Live: off";
    option.selected = seconds === input.liveSeconds;
    live.append(option);
  }
  live.addEventListener("change", () => input.handlers.setLive(Number(live.value) as DeckLiveSeconds));
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "Refresh all";
  refresh.disabled = !input.columns.length;
  refresh.addEventListener("click", input.handlers.refresh);
  const status = document.createElement("span");
  status.className = "milxdy-chan-deck-status";
  status.setAttribute("role", "status");
  status.textContent = `${input.columns.length}/${DECK_MAX_COLUMNS} columns · ${input.status}`;
  const compact = document.createElement("button");
  compact.type = "button";
  compact.textContent = "Compact";
  compact.setAttribute("aria-pressed", String(input.compact));
  compact.addEventListener("click", () => input.handlers.setCompact(!input.compact));
  toolbar.append(live, refresh, compact, status);
  return toolbar;
}

function createDeckEmptyState(handlers: DeckViewHandlers): HTMLElement {
  const empty = emptyState("Follow up to 4 boards or threads side by side. Use + Deck on a board or thread, or start with a board below. Reading stays local; posting stays in the reader.");
  const chips = document.createElement("div");
  chips.className = "milxdy-chan-deck-quick-add";
  for (const board of DEFAULT_BOARDS.filter((id) => id !== "all")) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.dataset.boardTheme = boardTheme(board);
    chip.textContent = `+ /${board}/`;
    chip.setAttribute("aria-label", `Add /${board}/ to deck`);
    chip.addEventListener("click", () => handlers.add({ kind: "board", board }));
    chips.append(chip);
  }
  empty.append(chips);
  return empty;
}

function createColumn(column: DeckColumn, index: number, input: DeckRenderInput): HTMLElement {
  const key = deckColumnKey(column);
  const state = input.state(column);
  const section = document.createElement("section");
  section.className = "milxdy-chan-deck-column";
  section.dataset.boardTheme = boardTheme(column.board);
  section.dataset.deckKey = key;
  section.setAttribute("aria-label", `${deckColumnLabel(column)} column`);
  section.append(createColumnHeader(column, index, input, state));
  const scroller = document.createElement("div");
  scroller.className = "milxdy-chan-deck-column-body";
  scroller.tabIndex = 0;
  scroller.setAttribute("aria-label", `${deckColumnLabel(column)} posts`);
  scroller.addEventListener("scroll", () => {
    input.scroll.set(key, { top: scroller.scrollTop, atBottom: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40 });
  }, { passive: true });
  if (state?.error) scroller.append(emptyState(state.error));
  if (!state?.loadedAt && state?.loading !== false) scroller.append(loadingState(`Loading ${deckColumnLabel(column)}`));
  if (column.kind === "board") appendBoardThreads(scroller, column.board, state, input.handlers);
  else appendThreadPosts(scroller, column, key, state, input.handlers);
  section.append(scroller);
  return section;
}

function createColumnHeader(column: DeckColumn, index: number, input: DeckRenderInput, state: DeckColumnState | undefined): HTMLElement {
  const key = deckColumnKey(column);
  const header = document.createElement("header");
  header.className = "milxdy-chan-deck-column-header";
  const title = document.createElement("a");
  title.href = nativeDestinationUrl(column.board, column.kind === "thread" ? column.threadId : null);
  title.target = "_blank";
  title.rel = "noreferrer";
  title.textContent = deckColumnLabel(column);
  title.title = `Open ${deckColumnLabel(column)} on native Miladychan`;
  const actions = document.createElement("div");
  actions.className = "milxdy-chan-deck-column-actions";
  const fresh = state?.freshIds.size || 0;
  if (fresh) actions.append(button(`${fresh} new · seen`, `Mark ${fresh} new items in ${deckColumnLabel(column)} as seen`, () => input.handlers.markSeen(key), "milxdy-chan-deck-fresh"));
  if (column.kind === "thread") actions.append(button("Reader", `Open ${deckColumnLabel(column)} in the reader to reply`, () => input.handlers.openThread(column.board, column.threadId)));
  const left = button("◀", `Move ${deckColumnLabel(column)} left`, () => input.handlers.move(key, -1));
  left.disabled = index === 0;
  const right = button("▶", `Move ${deckColumnLabel(column)} right`, () => input.handlers.move(key, 1));
  right.disabled = index === input.columns.length - 1;
  actions.append(left, right, button("×", `Remove ${deckColumnLabel(column)} from deck`, () => input.handlers.remove(key)));
  header.append(title, actions);
  return header;
}

function appendBoardThreads(scroller: HTMLElement, board: string, state: DeckColumnState | undefined, handlers: DeckViewHandlers): void {
  if (!state?.threads) return;
  if (!state.threads.length) scroller.append(emptyState("No threads returned."));
  for (const thread of state.threads.slice(0, DECK_BOARD_THREAD_LIMIT)) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "milxdy-chan-deck-thread";
    item.classList.toggle("milxdy-chan-deck-item-fresh", state.freshIds.has(thread.id));
    item.addEventListener("click", () => handlers.openThread(thread.board || board, thread.id));
    const title = document.createElement("strong");
    title.textContent = `${thread.sticky ? "Sticky · " : ""}${thread.subject || `No. ${thread.id}`}`;
    const excerpt = document.createElement("span");
    excerpt.textContent = compactText(thread.body);
    const meta = document.createElement("em");
    const freshLabel = state.freshIds.has(thread.id) ? " · new activity" : "";
    meta.textContent = `/${thread.board || board}/ No. ${thread.id} · ${thread.post_count}p · ${relativeTime(thread.update_time)}${freshLabel}`;
    item.append(title, excerpt, meta);
    scroller.append(item);
  }
}

function appendThreadPosts(scroller: HTMLElement, column: Extract<DeckColumn, { kind: "thread" }>, key: string, state: DeckColumnState | undefined, handlers: DeckViewHandlers): void {
  const thread = state?.thread;
  if (!thread) return;
  const replies = thread.posts || [];
  const shown = replies.slice(-DECK_THREAD_POST_LIMIT);
  if (thread.locked) scroller.append(emptyState("This thread is locked on Miladychan."));
  const onJump = (postId: number) => {
    scroller.querySelector<HTMLElement>(`.milxdy-chan-post[data-post-id="${postId}"]`)?.scrollIntoView({ block: "center" });
  };
  const onReply = (postId: number) => handlers.replyInReader(column.board, column.threadId, postId);
  scroller.append(createPost(thread, column.board, onReply, onJump));
  if (shown.length < replies.length) scroller.append(emptyState(`Showing the latest ${shown.length} of ${replies.length} replies. Open the reader for the full thread.`));
  for (const post of shown) {
    const node = createPost(post, column.board, onReply, onJump);
    if (state.freshIds.has(post.id)) node.classList.add("milxdy-chan-deck-item-fresh");
    scroller.append(node);
  }
  scroller.dataset.deckThread = key;
}

function restoreScroll(columns: HTMLElement, input: DeckRenderInput): void {
  for (const scroller of Array.from(columns.querySelectorAll<HTMLElement>(".milxdy-chan-deck-column-body"))) {
    const key = scroller.closest<HTMLElement>(".milxdy-chan-deck-column")?.dataset.deckKey || "";
    const saved = input.scroll.get(key);
    if (!saved) {
      // Thread columns open at the latest replies, like a live tail.
      if (scroller.dataset.deckThread) scroller.scrollTop = scroller.scrollHeight;
      continue;
    }
    scroller.scrollTop = saved.atBottom && scroller.dataset.deckThread ? scroller.scrollHeight : saved.top;
  }
}

/** Alt+Arrow moves focus between column bodies for keyboard-only reading. */
function moveColumnFocus(event: KeyboardEvent): void {
  if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
  const bodies = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(".milxdy-chan-deck-column-body"));
  const current = bodies.findIndex((body) => body.contains(document.activeElement));
  const next = bodies[current + (event.key === "ArrowLeft" ? -1 : 1)];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.scrollIntoView({ inline: "nearest", block: "nearest" });
}

function button(text: string, label: string, onClick: () => void, className = ""): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = text;
  node.title = label;
  node.setAttribute("aria-label", label);
  if (className) node.className = className;
  node.addEventListener("click", onClick);
  return node;
}

export function createAddToDeckButton(inDeck: boolean, column: DeckColumn, add: (column: DeckColumn) => string): HTMLButtonElement {
  const node = button(inDeck ? "In deck" : "+ Deck", inDeck ? `${deckColumnLabel(column)} is in the deck` : `Add ${deckColumnLabel(column)} to the deck`, () => {
    const notice = add(column);
    node.textContent = notice === "Added to deck." ? "In deck" : "Deck full";
    node.title = notice;
    node.setAttribute("aria-label", notice);
    node.disabled = true;
  }, "milxdy-chan-deck-add");
  node.disabled = inDeck;
  return node;
}
