import type { AppRuntimeScheduler } from "../../platform/app-sdk/app-platform";
import type { AppStorageArea } from "../../platform/app-sdk/app-storage";
import { sidebarPlacement } from "./profile-besties-view";

/**
 * Opt-in RemiNet friend discovery from the user's own X follow lists (#51).
 *
 * Only rows already rendered on the signed-in user's `/{handle}/following`,
 * `/followers`, or `/verified_followers` pages are read, through the shared
 * userCell surface. For each row this module reads the X handle, whether X
 * shows a "Following" button, and whether X shows "Follows you". It never
 * scrolls, paginates, clicks, or calls X. Suggestions link out to RemiliaNET;
 * nothing here sends a friend request or changes an X follow.
 */
export const FOLLOW_DISCOVERY_SETTING_KEY = "milxdy.remistats.followDiscovery";
export const REMILIA_PROFILE_ORIGIN = "https://remilia.net";
const PANEL_SELECTOR = "[data-reminet-follow-discovery]";
const OBSERVE_BATCH = 50;
const FLUSH_DELAY_MS = 1500;
const REFRESH_INTERVAL_MS = 30 * 1000;
const MAX_SUGGESTIONS = 5;

export type FollowListKind = "following" | "followers";
export type FollowObservationView = { xHandle: string; following: boolean; followsYou: boolean };
export type DiscoveryReason = "youFollow" | "followsYou" | "directoryLink";
export type DiscoverySuggestion = { remiliaUsername: string; xHandle: string; displayName: string; avatarUrl: string; reasons: DiscoveryReason[] };
export type DiscoveryView = {
  state: "loading" | "ready" | "empty" | "disabled" | "unauthenticated" | "rateLimited" | "error";
  suggestions: DiscoverySuggestion[];
  stats: { observed: number; onRemiNet: number; friends: number; pending: number };
};

type SendMessage = (message: Record<string, unknown>, type: string) => Promise<unknown>;
type CellLike = { querySelector(selector: string): unknown; closest(selector: string): unknown };
type DiscoveryContext = {
  sendMessage?: SendMessage;
  storage?: { sync?: AppStorageArea };
  scheduler?: AppRuntimeScheduler;
  addDisposable?: (dispose: () => void) => void;
};

let enabled = false;
let sendRuntimeMessage: SendMessage | null = null;
let queue = new Map<string, FollowObservationView>();
const sent = new Map<string, string>();
let scheduler: AppRuntimeScheduler | null = null;
let cancelFlush: (() => void) | null = null;
let lastRefreshAt = 0;
let generation = 0;

export function bootFollowDiscovery(context: DiscoveryContext): void {
  const sync = context?.storage?.sync;
  if (!sync || typeof context.sendMessage !== "function" || !context.scheduler) return;
  sendRuntimeMessage = context.sendMessage;
  scheduler = context.scheduler;
  void sync.get({ [FOLLOW_DISCOVERY_SETTING_KEY]: false })
    .then((values) => { enabled = values[FOLLOW_DISCOVERY_SETTING_KEY] === true; })
    .catch(() => { enabled = false; });
  const stop = sync.onChanged((changes) => {
    if (!changes[FOLLOW_DISCOVERY_SETTING_KEY]) return;
    enabled = changes[FOLLOW_DISCOVERY_SETTING_KEY].newValue === true;
    if (!enabled) clearFollowDiscovery();
  });
  context.addDisposable?.(() => {
    stop();
    clearFollowDiscovery();
    enabled = false;
    sendRuntimeMessage = null;
    scheduler = null;
  });
}

/** userCell hook: records one visible row when it sits on the user's own follow list. */
export function observeFollowListCell(element: Element | null | undefined, handle: unknown): void {
  if (!enabled || !sendRuntimeMessage || !element) return;
  const self = signedInXHandle();
  const list = followListRoute(location.pathname, self);
  if (!list) return;
  const observation = followObservation(element, list, handle, self);
  if (!observation) return;
  const fingerprint = `${observation.following ? 1 : 0}${observation.followsYou ? 1 : 0}`;
  if (sent.get(observation.xHandle) === fingerprint) {
    ensurePanel(self);
    return;
  }
  queue.set(observation.xHandle, observation);
  scheduleFlush(self);
}

/** Drops queued rows, in-flight renders, and the panel after SPA navigation or disable. */
export function clearFollowDiscovery(): void {
  generation += 1;
  cancelFlush?.();
  cancelFlush = null;
  queue = new Map();
  sent.clear();
  lastRefreshAt = 0;
  for (const node of Array.from(document.querySelectorAll(PANEL_SELECTOR))) node.remove();
}

export function followListRoute(pathname: string, selfXHandle: string): FollowListKind | null {
  if (!selfXHandle) return null;
  const [owner, list, extra] = pathname.split("/").filter(Boolean);
  if (extra !== undefined || exactXHandle(owner) !== selfXHandle) return null;
  if (list === "following") return "following";
  return list === "followers" || list === "verified_followers" ? "followers" : null;
}

/** Reads only X's rendered "Following" button and "Follows you" label for a main-column row. */
export function followObservation(cell: CellLike, list: FollowListKind, handle: unknown, selfXHandle: string): FollowObservationView | null {
  const xHandle = exactXHandle(handle);
  if (!xHandle || xHandle === selfXHandle) return null;
  if (!cell.closest('[data-testid="primaryColumn"]') || cell.closest('[data-testid="sidebarColumn"], aside')) return null;
  const unfollow = Boolean(cell.querySelector('[data-testid$="-unfollow"]'));
  const follow = Boolean(cell.querySelector('[data-testid$="-follow"]'));
  const following = unfollow || (list === "following" && !follow);
  const followsYou = list === "followers" || Boolean(cell.querySelector('[data-testid="userFollowIndicator"]'));
  return { xHandle, following, followsYou };
}

export function discoveryFromResponse(response: unknown): DiscoveryView {
  const record = isRecord(response) ? response : {};
  const rawStats = isRecord(record.stats) ? record.stats : {};
  const stats = {
    observed: count(rawStats.observed), onRemiNet: count(rawStats.onRemiNet), friends: count(rawStats.friends), pending: count(rawStats.pending),
  };
  if (record.ok !== true) {
    return { state: record.authRequired === true || record.scopeRequired === true ? "unauthenticated" : "error", suggestions: [], stats };
  }
  const known = ["ready", "empty", "disabled", "unauthenticated", "rateLimited", "error"] as const;
  const state = known.find((value) => value === record.state) ?? "error";
  const suggestions: DiscoverySuggestion[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(record.recommendations) ? record.recommendations : []) {
    if (!isRecord(entry)) continue;
    const xHandle = exactXHandle(entry.xHandle);
    const remiliaUsername = cleanRemiliaUsername(entry.remiliaUsername);
    if (!xHandle || !remiliaUsername || seen.has(remiliaUsername)) continue;
    seen.add(remiliaUsername);
    const reasons = (Array.isArray(entry.reasons) ? entry.reasons : [])
      .filter((reason): reason is DiscoveryReason => reason === "youFollow" || reason === "followsYou" || reason === "directoryLink");
    suggestions.push({
      xHandle,
      remiliaUsername,
      displayName: typeof entry.displayName === "string" && entry.displayName.trim() ? entry.displayName.trim().slice(0, 80) : remiliaUsername,
      avatarUrl: safeAvatarUrl(entry.avatarUrl),
      reasons: [...new Set(reasons)],
    });
    if (suggestions.length >= MAX_SUGGESTIONS) break;
  }
  return { state: suggestions.length ? "ready" : state === "ready" ? "empty" : state, suggestions, stats };
}

/** Plain-language explanation of why a suggestion appears. */
export function reasonText(suggestion: Pick<DiscoverySuggestion, "reasons" | "remiliaUsername">): string {
  const parts: string[] = [];
  if (suggestion.reasons.includes("youFollow") && suggestion.reasons.includes("followsYou")) parts.push("You follow each other on X");
  else if (suggestion.reasons.includes("youFollow")) parts.push("You follow them on X");
  else if (suggestion.reasons.includes("followsYou")) parts.push("They follow you on X");
  if (suggestion.reasons.includes("directoryLink")) parts.push(`linked to ~${suggestion.remiliaUsername} in the RemiNet directory`);
  parts.push("not yet RemiNet friends");
  return parts.join(" · ");
}

function scheduleFlush(self: string): void {
  if (!cancelFlush && scheduler) cancelFlush = scheduler.timeout(() => void flush(self), FLUSH_DELAY_MS);
}

async function flush(self: string): Promise<void> {
  cancelFlush = null;
  const sendMessage = sendRuntimeMessage;
  if (!enabled || !sendMessage || !queue.size) return;
  const requestGeneration = generation;
  const batch = [...queue.values()].slice(0, OBSERVE_BATCH);
  for (const entry of batch) queue.delete(entry.xHandle);
  if (queue.size) scheduleFlush(self);
  const result = await sendMessage({ type: "remistats:followGraphObserve", selfXHandle: self, observations: batch }, "remistats:followGraphObserve")
    .catch(() => null);
  if (requestGeneration !== generation || !isRecord(result) || result.ok !== true) return;
  for (const entry of batch) sent.set(entry.xHandle, `${entry.following ? 1 : 0}${entry.followsYou ? 1 : 0}`);
  ensurePanel(self, true);
}

function ensurePanel(self: string, refresh = false): void {
  const sendMessage = sendRuntimeMessage;
  if (!enabled || !sendMessage || !followListRoute(location.pathname, self)) return;
  const placement = sidebarPlacement();
  if (!placement) return;
  let panel = document.querySelector<HTMLElement>(PANEL_SELECTOR);
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "reminet-besties reminet-discovery";
    panel.dataset.reminetFollowDiscovery = "true";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "RemiNet friend suggestions");
    renderDiscoveryPanel(panel, { state: "loading", suggestions: [], stats: { observed: 0, onRemiNet: 0, friends: 0, pending: 0 } }, self);
    refresh = true;
  }
  if (panel.parentElement !== placement.parent || panel.nextElementSibling !== placement.before) placement.parent.insertBefore(panel, placement.before);
  if (!refresh || Date.now() - lastRefreshAt < REFRESH_INTERVAL_MS) return;
  lastRefreshAt = Date.now();
  void loadPanel(panel, self, sendMessage);
}

async function loadPanel(panel: HTMLElement, self: string, sendMessage: SendMessage): Promise<void> {
  const requestGeneration = generation;
  const view = await sendMessage({ type: "remistats:followDiscoveryRecommendations", selfXHandle: self }, "remistats:followDiscoveryRecommendations")
    .then(discoveryFromResponse, () => ({ state: "error", suggestions: [], stats: { observed: 0, onRemiNet: 0, friends: 0, pending: 0 } }) as DiscoveryView);
  if (requestGeneration !== generation || !enabled || !panel.isConnected) return;
  renderDiscoveryPanel(panel, view, self);
}

/** Renders text through DOM properties only; profile strings never become markup. */
function renderDiscoveryPanel(panel: HTMLElement, view: DiscoveryView, self: string): void {
  panel.dataset.reminetDiscoveryState = view.state;
  panel.hidden = view.state === "disabled";
  panel.toggleAttribute("aria-busy", view.state === "loading");
  const heading = document.createElement("h2");
  heading.className = "reminet-besties-title";
  heading.textContent = "RemiNet friend suggestions";
  const subtitle = document.createElement("p");
  subtitle.className = "reminet-besties-subtitle";
  subtitle.textContent = "From rows you have viewed on your own X Following and Followers lists. Stored only in this browser.";
  const children: Node[] = [heading, subtitle];
  if (view.state === "ready") {
    const list = document.createElement("ul");
    list.className = "reminet-besties-list";
    for (const suggestion of view.suggestions) list.append(suggestionItem(suggestion, panel, self));
    children.push(list);
  } else {
    const note = document.createElement("p");
    note.className = "reminet-besties-note";
    note.textContent = view.state === "loading" ? "Checking the RemiNet directory…"
      : view.state === "empty" ? (view.stats.pending ? "No suggestions yet. More accounts are checked on later visits." : "No new RemiNet friends found among the accounts you have viewed.")
        : view.state === "unauthenticated" ? "Connect Remilia from the milXdy popup to see RemiNet friend suggestions."
          : view.state === "rateLimited" ? "RemiliaNET is busy. Suggestions will load on a later visit."
            : "RemiNet friend suggestions are unavailable right now.";
    children.push(note);
  }
  const footer = document.createElement("p");
  footer.className = "reminet-besties-note reminet-discovery-footer";
  const summary = document.createElement("span");
  summary.textContent = `${view.stats.observed} X accounts saved locally · ${view.stats.onRemiNet} on RemiNet · ${view.stats.friends} friends`;
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "reminet-discovery-button";
  reset.textContent = "Clear";
  reset.title = "Delete the local follow graph and dismissed suggestions. Turn off Friend discovery in the milXdy popup to stop collecting.";
  reset.addEventListener("click", () => {
    void sendRuntimeMessage?.({ type: "remistats:followGraphReset" }, "remistats:followGraphReset").then(() => {
      sent.clear();
      if (panel.isConnected) renderDiscoveryPanel(panel, { state: "empty", suggestions: [], stats: { observed: 0, onRemiNet: 0, friends: 0, pending: 0 } }, self);
    });
  });
  footer.append(summary, " ", reset);
  children.push(footer);
  panel.replaceChildren(...children);
}

function suggestionItem(suggestion: DiscoverySuggestion, panel: HTMLElement, self: string): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "reminet-discovery-item";
  const link = document.createElement("a");
  link.className = "reminet-besties-link";
  link.href = `${location.origin === "https://twitter.com" ? location.origin : "https://x.com"}/${encodeURIComponent(suggestion.xHandle)}`;
  if (suggestion.avatarUrl) {
    const avatar = document.createElement("img");
    avatar.className = "reminet-besties-avatar";
    avatar.src = suggestion.avatarUrl;
    avatar.alt = "";
    avatar.loading = "lazy";
    avatar.referrerPolicy = "no-referrer";
    link.append(avatar);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "reminet-besties-avatar";
    link.append(placeholder);
  }
  const text = document.createElement("span");
  text.className = "reminet-besties-text";
  const name = document.createElement("strong");
  name.textContent = suggestion.displayName;
  const handle = document.createElement("span");
  handle.textContent = `@${suggestion.xHandle}`;
  text.append(name, handle);
  link.append(text);
  const why = document.createElement("p");
  why.className = "reminet-discovery-reason";
  why.textContent = reasonText(suggestion);
  const actions = document.createElement("div");
  actions.className = "reminet-discovery-actions";
  const open = document.createElement("a");
  open.className = "reminet-discovery-button";
  open.href = `${REMILIA_PROFILE_ORIGIN}/~${encodeURIComponent(suggestion.remiliaUsername)}`;
  open.target = "_blank";
  open.rel = "noopener noreferrer";
  open.textContent = "Open on RemiliaNET";
  open.title = "Opens their RemiliaNET profile, where you can send a friend request yourself. milXdy does not send requests or change X follows.";
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "reminet-discovery-button";
  dismiss.textContent = "Dismiss";
  dismiss.addEventListener("click", () => {
    item.remove();
    void sendRuntimeMessage?.({ type: "remistats:followDiscoveryDismiss", remiliaUsername: suggestion.remiliaUsername }, "remistats:followDiscoveryDismiss")
      .then(() => {
        lastRefreshAt = 0;
        if (panel.isConnected) ensurePanel(self, true);
      });
  });
  actions.append(open, dismiss);
  item.append(link, why, actions);
  return item;
}

function signedInXHandle(): string {
  const link = document.querySelector<HTMLAnchorElement>('a[data-testid="AppTabBar_Profile_Link"]');
  return exactXHandle((link?.getAttribute("href") ?? "").split("/").filter(Boolean)[0]);
}

function safeAvatarUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "www.remilia.net" || url.hostname === "pfp.remilia.net") ? url.href : "";
  } catch {
    return "";
  }
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

export function exactXHandle(value: unknown): string {
  if (typeof value !== "string") return "";
  const candidate = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(candidate) ? candidate.toLowerCase() : "";
}

function cleanRemiliaUsername(value: unknown): string {
  if (typeof value !== "string") return "";
  const candidate = value.trim().replace(/^[@~]+/, "").toLowerCase();
  return /^[a-z0-9_.-]{1,64}$/.test(candidate) ? candidate : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
