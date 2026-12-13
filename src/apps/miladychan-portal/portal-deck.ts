import type { AppRuntimeScheduler } from "../../platform/app-sdk/app-platform";
import type { BoardPayload, ChanThread } from "./portal-contract";
import { API_ROOT } from "./portal-data";
import {
  DECK_LIVE_OPTIONS,
  addDeckColumn,
  deckColumnKey,
  describeDeckError,
  diffCatalog,
  diffThreadPosts,
  moveDeckColumn,
  normalizeDeckPrefs,
  removeDeckColumn,
  sortThreadsByRecent,
  type DeckColumn,
  type DeckLiveSeconds,
  type DeckPrefs,
} from "./deck-model";
import { LivePoller } from "./live-poller";
import { renderDeck, type DeckColumnState, type DeckViewHandlers } from "./deck-view";

export const DECK_STORAGE_KEY = "milxdy.miladychan.deck";

export type PortalDeckOptions = {
  scheduler: Pick<AppRuntimeScheduler, "timeout">;
  fetchJson: <T>(url: string) => Promise<T>;
  storage: { get: (keys: string[]) => Promise<Record<string, unknown>>; set: (values: Record<string, unknown>) => Promise<void> };
  isActive: () => boolean;
  requestRender: () => void;
  openThread: (board: string, threadId: number) => void;
  replyInReader: (board: string, threadId: number, postId: number) => void;
  /** Lets watched-thread counts stay current from deck reads without extra requests. */
  onThreadsLoaded: (threads: ChanThread[]) => void;
};

/**
 * Deck controller: up to DECK_MAX_COLUMNS board/thread columns refreshed in one
 * sequential, single-flight pass. Live refresh is opt-in and local-only.
 */
export class PortalDeck {
  private readonly options: PortalDeckOptions;
  private readonly poller: LivePoller;
  private prefs: DeckPrefs = { columns: [], liveSeconds: 0 };
  private readonly columnState = new Map<string, DeckColumnState>();
  private readonly scroll = new Map<string, { top: number; atBottom: boolean }>();
  private visible = false;
  private lastRefreshAt = 0;
  private generation = 0;

  constructor(options: PortalDeckOptions) {
    this.options = options;
    this.poller = new LivePoller({
      scheduler: options.scheduler,
      run: () => this.refreshColumns(),
      isVisible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
    });
  }

  get columns(): readonly DeckColumn[] {
    return this.prefs.columns;
  }

  async load(): Promise<void> {
    const generation = this.generation;
    const stored = await this.options.storage.get([DECK_STORAGE_KEY]).catch(() => ({} as Record<string, unknown>));
    if (generation !== this.generation) return;
    this.prefs = normalizeDeckPrefs(stored[DECK_STORAGE_KEY]);
    this.options.requestRender();
  }

  /** Called on every portal render; starts or pauses live refresh for the visible deck. */
  setVisible(visible: boolean): void {
    const becameVisible = visible && !this.visible;
    this.visible = visible;
    this.poller.configure(visible && this.prefs.columns.length > 0, this.prefs.liveSeconds * 1_000);
    if (becameVisible && this.prefs.columns.some((column) => !this.columnState.get(deckColumnKey(column))?.loadedAt)) {
      void this.poller.runNow();
    }
  }

  handleVisibilityChange(): void {
    this.poller.handleVisibilityChange();
  }

  refreshAll(): Promise<void> {
    return this.poller.runNow();
  }

  has(column: DeckColumn): boolean {
    return this.prefs.columns.some((current) => deckColumnKey(current) === deckColumnKey(column));
  }

  add(column: DeckColumn): string {
    const result = addDeckColumn(this.prefs.columns, column);
    if (!result.added) return result.reason === "full" ? "The deck holds 4 columns. Remove one first." : "Already in the deck.";
    this.updatePrefs({ columns: result.columns });
    if (this.visible) void this.poller.runNow();
    return "Added to deck.";
  }

  render(body: HTMLElement): void {
    renderDeck(body, {
      columns: this.prefs.columns,
      compact: this.prefs.compact === true,
      liveSeconds: this.prefs.liveSeconds,
      state: (column) => this.columnState.get(deckColumnKey(column)),
      status: this.statusText(),
      scroll: this.scroll,
      handlers: this.handlers(),
    });
  }

  dispose(): void {
    this.generation += 1;
    this.poller.dispose();
    this.columnState.clear();
    this.scroll.clear();
  }

  private handlers(): DeckViewHandlers {
    return {
      setCompact: (compact) => this.updatePrefs({ compact }),
      setLive: (seconds: DeckLiveSeconds) => this.updatePrefs({ liveSeconds: DECK_LIVE_OPTIONS.includes(seconds) ? seconds : 0 }),
      refresh: () => void this.refreshAll(),
      add: (column) => { this.add(column); },
      remove: (key) => {
        this.columnState.delete(key);
        this.scroll.delete(key);
        this.updatePrefs({ columns: removeDeckColumn(this.prefs.columns, key) });
      },
      move: (key, delta) => this.updatePrefs({ columns: moveDeckColumn(this.prefs.columns, key, delta) }),
      markSeen: (key) => {
        const state = this.columnState.get(key);
        if (state) state.freshIds = new Set();
        this.options.requestRender();
      },
      openThread: this.options.openThread,
      replyInReader: this.options.replyInReader,
    };
  }

  private updatePrefs(next: Partial<DeckPrefs>): void {
    this.prefs = { ...this.prefs, ...next };
    void this.options.storage.set({ [DECK_STORAGE_KEY]: { version: 1, ...this.prefs } }).catch(() => undefined);
    this.poller.configure(this.visible && this.prefs.columns.length > 0, this.prefs.liveSeconds * 1_000);
    this.options.requestRender();
  }

  private statusText(): string {
    const live = this.prefs.liveSeconds ? `Live every ${this.prefs.liveSeconds}s` : "Manual refresh";
    if (this.poller.running) return `${live} · refreshing…`;
    const failures = this.poller.consecutiveFailures;
    const backoff = failures && this.prefs.liveSeconds ? " · slowed after errors" : "";
    const updated = this.lastRefreshAt ? ` · updated ${new Date(this.lastRefreshAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "";
    return `${live}${updated}${backoff}`;
  }

  /** One bounded pass: at most one request per column, issued sequentially. */
  private async refreshColumns(): Promise<boolean> {
    const generation = this.generation;
    const startedVisible = this.visible;
    let ok = true;
    this.options.requestRender();
    for (const column of [...this.prefs.columns]) {
      if (generation !== this.generation || !this.options.isActive()) return ok;
      if ((startedVisible && !this.visible) || (typeof document !== "undefined" && document.hidden)) return ok;
      if (!this.has(column)) continue;
      ok = (await this.refreshColumn(column, generation)) && ok;
    }
    if (generation !== this.generation) return ok;
    this.lastRefreshAt = Date.now();
    this.options.requestRender();
    return ok;
  }

  private async refreshColumn(column: DeckColumn, generation: number): Promise<boolean> {
    const key = deckColumnKey(column);
    const state = this.columnState.get(key) || { loading: false, error: "", loadedAt: 0, freshIds: new Set<number>(), maxId: null, counts: null };
    state.loading = true;
    this.columnState.set(key, state);
    try {
      if (column.kind === "board") await this.loadBoardColumn(column.board, state);
      else await this.loadThreadColumn(column.board, column.threadId, state);
      state.error = "";
      return true;
    } catch (error) {
      state.error = describeDeckError(error instanceof Error ? error.message : "");
      return false;
    } finally {
      state.loading = false;
      state.loadedAt = Date.now();
      if (generation === this.generation) this.options.requestRender();
    }
  }

  private async loadBoardColumn(board: string, state: DeckColumnState): Promise<void> {
    const payload = await this.options.fetchJson<BoardPayload>(`${API_ROOT}/json/boards/${board}/catalog`);
    const threads = sortThreadsByRecent(payload.threads || []);
    const diff = diffCatalog(state.counts, threads);
    state.threads = threads;
    state.counts = diff.counts;
    state.freshIds = new Set([...state.freshIds, ...diff.freshIds].filter((id) => diff.counts.has(id)));
    this.options.onThreadsLoaded(threads);
  }

  private async loadThreadColumn(board: string, threadId: number, state: DeckColumnState): Promise<void> {
    const thread = await this.options.fetchJson<ChanThread>(`${API_ROOT}/json/boards/${board}/${threadId}`);
    const posts = [thread, ...(thread.posts || [])];
    const diff = diffThreadPosts(state.maxId, posts);
    state.thread = thread;
    state.maxId = diff.maxId;
    state.freshIds = new Set([...state.freshIds, ...diff.freshIds]);
    this.options.onThreadsLoaded([{ ...thread, board: thread.board || board }]);
  }
}
