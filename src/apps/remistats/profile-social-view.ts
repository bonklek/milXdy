import type { AppStorageArea } from "../../platform/app-sdk/app-storage";
import { removeProfileBesties, syncProfileBesties } from "./profile-besties-view";
import { bootFollowDiscovery, clearFollowDiscovery } from "./follow-discovery-view";

export { observeFollowListCell } from "./follow-discovery-view";

/**
 * Opt-in RemiNet relationship context for the viewed X profile.
 *
 * Content code sends only the exact viewed X handle to the RemiStats
 * background route. Identity resolution and friend state use background-held
 * official Remilia API credentials; this module never sees a token or raw
 * service response. RemiNet friendship is labeled separately from X following.
 */
export const PROFILE_FRIEND_STATE_SETTING_KEY = "milxdy.remistats.profileFriendState";
export const PROFILE_BESTIES_SETTING_KEY = "milxdy.remistats.profileBesties";
export const REMILIA_PROFILE_ORIGIN = "https://remilia.net";
const CONTENT_MEMO_TTL_MS = 60 * 1000;
const CONTENT_RETRY_TTL_MS = 15 * 1000;
const CHIP_SELECTOR = "[data-reminet-profile-friend]";

export type ProfileSocialSendMessage = (message: Record<string, unknown>, type: string) => Promise<unknown>;
export type ProfileSocialContext = {
  sendMessage?: ProfileSocialSendMessage;
  storage?: { sync?: AppStorageArea };
  addDisposable?: (dispose: () => void) => void;
};

export type FriendStateView = {
  state: "loading" | "friend" | "notFriend" | "self" | "unauthenticated" | "unresolved" | "rateLimited" | "error";
  remiliaUsername?: string;
};

type Memo<T> = { expiresAt: number; value: T };

const settings = { friendState: false, besties: false };
let settingsReady: Promise<void> | null = null;
let sendRuntimeMessage: ProfileSocialSendMessage | null = null;
const friendMemo = new Map<string, Memo<FriendStateView>>();
const friendPending = new Map<string, Promise<FriendStateView>>();
let generation = 0;
let lastProfile: { anchor: Element; xHandle: string } | null = null;

/** Binds declared SDK storage and host messaging for one RemiStats activation. */
export function bootProfileSocial(context: ProfileSocialContext): void {
  bootFollowDiscovery(context);
  const sync = context?.storage?.sync;
  if (!sync || typeof context.sendMessage !== "function") return;
  sendRuntimeMessage = context.sendMessage;
  settingsReady = sync.get({ [PROFILE_FRIEND_STATE_SETTING_KEY]: false, [PROFILE_BESTIES_SETTING_KEY]: false })
    .then((values) => {
      settings.friendState = values[PROFILE_FRIEND_STATE_SETTING_KEY] === true;
      settings.besties = values[PROFILE_BESTIES_SETTING_KEY] === true;
    })
    .catch(() => { settings.friendState = false; settings.besties = false; });
  const stop = sync.onChanged((changes) => {
    if (changes[PROFILE_FRIEND_STATE_SETTING_KEY]) {
      settings.friendState = changes[PROFILE_FRIEND_STATE_SETTING_KEY].newValue === true;
      if (!settings.friendState) removeFriendChips("");
    }
    if (changes[PROFILE_BESTIES_SETTING_KEY]) {
      settings.besties = changes[PROFILE_BESTIES_SETTING_KEY].newValue === true;
      if (!settings.besties) removeProfileBesties();
    }
    if (lastProfile && (changes[PROFILE_FRIEND_STATE_SETTING_KEY] || changes[PROFILE_BESTIES_SETTING_KEY])) {
      syncProfileSocial(lastProfile.anchor, lastProfile.xHandle);
    }
  });
  context.addDisposable?.(() => {
    stop();
    clearProfileSocial();
    settings.friendState = false;
    settings.besties = false;
    settingsReady = null;
    sendRuntimeMessage = null;
  });
}

export function syncProfileSocial(anchor: Element | null, xHandleInput: unknown): void {
  const xHandle = exactXHandle(xHandleInput);
  if (!settingsReady) return;
  if (anchor && xHandle && viewingProfile(xHandle)) lastProfile = { anchor, xHandle };
  void settingsReady.then(() => {
    const sendMessage = sendRuntimeMessage;
    if (sendMessage && settings.besties && xHandle && viewingProfile(xHandle)) {
      syncProfileBesties(xHandle, sendMessage, () => generation, () => settings.besties);
    } else {
      removeProfileBesties();
    }
    if (!sendMessage || !settings.friendState || !xHandle || !anchor?.isConnected || !viewingProfile(xHandle)) {
      removeFriendChips(settings.friendState && xHandle ? xHandle : "");
      return;
    }
    void renderFriendState(anchor, xHandle, sendMessage);
  });
}

/** Clears relationship UI and drops stale in-flight renders after SPA navigation. */
export function clearProfileSocial(): void {
  lastProfile = null;
  generation += 1;
  removeFriendChips("");
  removeProfileBesties();
  clearFollowDiscovery();
}

export function friendStateFromResponse(response: unknown): FriendStateView {
  const record = isRecord(response) ? response : {};
  const state = record.state;
  const username = cleanRemiliaUsername(record.remiliaUsername);
  if (record.ok !== true) {
    return { state: record.authRequired === true || record.scopeRequired === true ? "unauthenticated" : "error" };
  }
  if (state === "friend" || state === "notFriend" || state === "self") {
    return username ? { state, remiliaUsername: username } : { state: "error" };
  }
  if (state === "unauthenticated" || state === "unresolved" || state === "rateLimited" || state === "error") return { state };
  return { state: "error" };
}

export function renderFriendChip(chip: HTMLElement, view: FriendStateView): void {
  chip.replaceChildren();
  chip.dataset.reminetFriendState = view.state;
  chip.removeAttribute("aria-busy");
  const separate = "RemiNet friendship is separate from following on X.";
  if (view.state === "notFriend" && view.remiliaUsername) {
    const link = document.createElement("a");
    link.className = "reminet-profile-friend-action";
    link.href = `${REMILIA_PROFILE_ORIGIN}/~${encodeURIComponent(view.remiliaUsername)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open RemiNet profile ↗";
    link.title = `Opens ~${view.remiliaUsername} on RemiliaNET, where you can send a friend request. milXdy does not send friend requests. ${separate}`;
    chip.append(link);
    return;
  }
  const label = document.createElement("span");
  label.className = "reminet-profile-friend-label";
  const [text, title] = friendCopy(view, separate);
  label.textContent = text;
  chip.title = title;
  chip.append(label);
  if (view.state === "loading") chip.setAttribute("aria-busy", "true");
}

function friendCopy(view: FriendStateView, separate: string): [string, string] {
  switch (view.state) {
    case "self": return ["Your RemiNet profile", separate];
    case "friend": return ["RemiNet friend", `You and ~${view.remiliaUsername} are friends on RemiliaNET. ${separate}`];
    case "unauthenticated": return ["RemiNet: connect", "Connect Remilia from the milXdy popup to see RemiNet friend status."];
    case "unresolved": return ["Not on RemiNet", "This X account has no exact link to a RemiliaNET profile in the official directory."];
    case "rateLimited": return ["RemiNet busy", "RemiliaNET is rate-limiting requests. Friend status will retry later."];
    case "error": return ["RemiNet unavailable", "RemiNet friend status could not be loaded."];
    default: return ["RemiNet…", "Checking RemiNet friend status."];
  }
}

async function renderFriendState(anchor: Element, xHandle: string, sendMessage: ProfileSocialSendMessage): Promise<void> {
  removeFriendChips(xHandle);
  let chip = document.querySelector<HTMLElement>(`${CHIP_SELECTOR}[data-reminet-x-handle="${xHandle}"]`);
  if (chip && chip.nextElementSibling !== anchor) anchor.before(chip);
  const current = chip?.dataset.reminetFriendState;
  if (chip && current && current !== "loading" && memoFresh(friendMemo, xHandle)) return;
  if (!chip) {
    chip = document.createElement("span");
    chip.className = "reminet-profile-friend";
    chip.dataset.reminetProfileFriend = "true";
    chip.dataset.reminetXHandle = xHandle;
    chip.setAttribute("role", "status");
    renderFriendChip(chip, { state: "loading" });
    anchor.before(chip);
  }
  const requestGeneration = generation;
  const view = await loadFriendState(xHandle, sendMessage);
  if (requestGeneration !== generation || !chip.isConnected || !viewingProfile(xHandle) || !settings.friendState) return;
  renderFriendChip(chip, view);
}

function loadFriendState(xHandle: string, sendMessage: ProfileSocialSendMessage): Promise<FriendStateView> {
  const hit = friendMemo.get(xHandle);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.value);
  const inflight = friendPending.get(xHandle);
  if (inflight) return inflight;
  const request = sendMessage({ type: "remistats:profileFriendState", xHandle }, "remistats:profileFriendState")
    .then(friendStateFromResponse, () => ({ state: "error" }) as FriendStateView)
    .then((view) => {
      const settled = view.state === "friend" || view.state === "notFriend" || view.state === "self" || view.state === "unresolved";
      friendMemo.set(xHandle, { expiresAt: Date.now() + (settled ? CONTENT_MEMO_TTL_MS : CONTENT_RETRY_TTL_MS), value: view });
      while (friendMemo.size > 200) friendMemo.delete(friendMemo.keys().next().value as string);
      return view;
    })
    .finally(() => friendPending.delete(xHandle));
  friendPending.set(xHandle, request);
  return request;
}

function removeFriendChips(keepXHandle: string): void {
  for (const chip of Array.from(document.querySelectorAll<HTMLElement>(CHIP_SELECTOR))) {
    if (!keepXHandle || chip.dataset.reminetXHandle !== keepXHandle) chip.remove();
  }
}

function memoFresh<T>(memo: Map<string, Memo<T>>, key: string): boolean {
  return (memo.get(key)?.expiresAt ?? 0) > Date.now();
}

export function viewingProfile(xHandle: string): boolean {
  const [segment, tab, extra] = location.pathname.split("/").filter(Boolean);
  return !extra && (!tab || ["with_replies", "media", "likes", "highlights", "articles"].includes(tab))
    && exactXHandle(segment) === xHandle;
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
