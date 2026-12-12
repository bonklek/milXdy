/**
 * Optional X sidebar module listing a viewed profile's RemiNet besties.
 *
 * The background returns only besties whose linked X handle was confirmed
 * both ways (friend profile -> X handle, official directory -> same RemiNet
 * username). This module renders that list next to X's sidebar content
 * without editing X's own suggestions, and never polls.
 */
const MODULE_SELECTOR = "[data-reminet-profile-besties]";
const MEMO_TTL_MS = 5 * 60 * 1000;
const RETRY_TTL_MS = 30 * 1000;
const MAX_BESTIES = 5;

type SendMessage = (message: Record<string, unknown>, type: string) => Promise<unknown>;

export type BestieView = { remiliaUsername: string; xHandle: string; displayName: string; avatarUrl: string };
export type BestiesView = {
  state: "loading" | "ready" | "empty" | "unauthenticated" | "unresolved" | "rateLimited" | "error";
  besties: BestieView[];
};

const memo = new Map<string, { expiresAt: number; value: BestiesView }>();
const pending = new Map<string, Promise<BestiesView>>();

export function syncProfileBesties(
  xHandle: string,
  sendMessage: SendMessage,
  currentGeneration: () => number,
  enabled: () => boolean,
): void {
  const existing = document.querySelector<HTMLElement>(MODULE_SELECTOR);
  if (existing && existing.dataset.reminetXHandle !== xHandle) existing.remove();
  const placement = sidebarPlacement();
  if (!placement) return;
  let module = document.querySelector<HTMLElement>(`${MODULE_SELECTOR}[data-reminet-x-handle="${xHandle}"]`);
  const fresh = (memo.get(xHandle)?.expiresAt ?? 0) > Date.now();
  if (module) {
    if (module.parentElement !== placement.parent || module.nextElementSibling !== placement.before) placement.parent.insertBefore(module, placement.before);
    if (fresh && module.dataset.reminetBestiesState !== "loading") return;
  } else {
    module = document.createElement("div");
    module.setAttribute("role", "region");
    module.className = "reminet-besties";
    module.dataset.reminetProfileBesties = "true";
    module.dataset.reminetXHandle = xHandle;
    module.setAttribute("aria-label", "RemiNet besties");
    renderBestiesModule(module, { state: "loading", besties: [] }, location.origin);
    placement.parent.insertBefore(module, placement.before);
  }
  const generation = currentGeneration();
  const target = module;
  void loadBesties(xHandle, sendMessage).then((view) => {
    if (generation !== currentGeneration() || !enabled() || !target.isConnected || target.dataset.reminetXHandle !== xHandle) return;
    renderBestiesModule(target, view, location.origin);
  });
}

export function removeProfileBesties(): void {
  for (const node of Array.from(document.querySelectorAll(MODULE_SELECTOR))) node.remove();
}

export function bestiesFromResponse(response: unknown): BestiesView {
  const record = isRecord(response) ? response : {};
  if (record.ok !== true) {
    return { state: record.authRequired === true || record.scopeRequired === true ? "unauthenticated" : "error", besties: [] };
  }
  const state = record.state;
  if (state !== "ready") {
    const quiet = state === "empty" || state === "unauthenticated" || state === "unresolved" || state === "rateLimited";
    return { state: quiet ? state : "error", besties: [] };
  }
  const seen = new Set<string>();
  const besties: BestieView[] = [];
  for (const entry of Array.isArray(record.besties) ? record.besties : []) {
    if (!isRecord(entry)) continue;
    const xHandle = exactXHandle(entry.xHandle);
    const remiliaUsername = cleanRemiliaUsername(entry.remiliaUsername);
    if (!xHandle || !remiliaUsername || seen.has(xHandle)) continue;
    seen.add(xHandle);
    besties.push({
      xHandle,
      remiliaUsername,
      displayName: typeof entry.displayName === "string" && entry.displayName.trim() ? entry.displayName.trim().slice(0, 80) : remiliaUsername,
      avatarUrl: safeAvatarUrl(entry.avatarUrl),
    });
    if (besties.length >= MAX_BESTIES) break;
  }
  return { state: besties.length ? "ready" : "empty", besties };
}

/** Renders text through DOM properties only; profile strings never become markup. */
export function renderBestiesModule(module: HTMLElement, view: BestiesView, xOrigin: string): void {
  module.dataset.reminetBestiesState = view.state;
  module.hidden = view.state === "empty" || view.state === "unresolved";
  module.toggleAttribute("aria-busy", view.state === "loading");
  const heading = document.createElement("h2");
  heading.className = "reminet-besties-title";
  heading.textContent = "RemiNet besties";
  const subtitle = document.createElement("p");
  subtitle.className = "reminet-besties-subtitle";
  subtitle.textContent = "Top friends on RemiliaNET with confirmed X accounts";
  const children: Node[] = [heading, subtitle];
  if (view.state === "ready") {
    const list = document.createElement("ul");
    list.className = "reminet-besties-list";
    for (const bestie of view.besties) list.append(bestieItem(bestie, xOrigin));
    children.push(list);
  } else if (!module.hidden) {
    const note = document.createElement("p");
    note.className = "reminet-besties-note";
    note.textContent = view.state === "loading" ? "Loading…"
      : view.state === "unauthenticated" ? "Connect Remilia from the milXdy popup to see RemiNet besties."
        : view.state === "rateLimited" ? "RemiliaNET is busy. Besties will load on a later visit."
          : "RemiNet besties are unavailable right now.";
    children.push(note);
  }
  module.replaceChildren(...children);
}

function bestieItem(bestie: BestieView, xOrigin: string): HTMLLIElement {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.className = "reminet-besties-link";
  link.href = `${xOrigin === "https://twitter.com" ? xOrigin : "https://x.com"}/${encodeURIComponent(bestie.xHandle)}`;
  link.title = `~${bestie.remiliaUsername} on RemiliaNET`;
  if (bestie.avatarUrl) {
    const avatar = document.createElement("img");
    avatar.className = "reminet-besties-avatar";
    avatar.src = bestie.avatarUrl;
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
  name.textContent = bestie.displayName;
  const handle = document.createElement("span");
  handle.textContent = `@${bestie.xHandle}`;
  text.append(name, handle);
  link.append(text);
  item.append(link);
  return item;
}

/** Places the module above X's first sidebar block (search excluded) without touching that block. */
export function sidebarPlacement(): { parent: Element; before: Element | null } | null {
  const column = document.querySelector('[data-testid="sidebarColumn"]');
  const block = column?.querySelector("aside, section");
  const anchor = block?.parentElement && block.parentElement !== column ? block.parentElement : block;
  return anchor?.parentElement ? { parent: anchor.parentElement, before: anchor } : null;
}

function loadBesties(xHandle: string, sendMessage: SendMessage): Promise<BestiesView> {
  const hit = memo.get(xHandle);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.value);
  const inflight = pending.get(xHandle);
  if (inflight) return inflight;
  const request = sendMessage({ type: "remistats:profileBesties", xHandle }, "remistats:profileBesties")
    .then(bestiesFromResponse, () => ({ state: "error", besties: [] }) as BestiesView)
    .then((view) => {
      const settled = view.state === "ready" || view.state === "empty" || view.state === "unresolved";
      memo.set(xHandle, { expiresAt: Date.now() + (settled ? MEMO_TTL_MS : RETRY_TTL_MS), value: view });
      while (memo.size > 100) memo.delete(memo.keys().next().value as string);
      return view;
    })
    .finally(() => pending.delete(xHandle));
  pending.set(xHandle, request);
  return request;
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

function exactXHandle(value: unknown): string {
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
