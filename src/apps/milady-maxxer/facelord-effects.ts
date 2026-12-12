import { USER_NAME } from "./selectors";
import { facelordAvatarCssUrl, facelordDisplayName, isFacelordCandidate, type FacelordView } from "./shared/facelord";
import { normalizeHandle, normalizeWhitelistHandles } from "./shared/storage";
import { ensureSocialTuningStyles } from "./social-tuning-styles";
import type { DetectionResult, ExtensionSettings } from "./shared/types";
import type { AppStorageArea } from "../../platform/app-sdk/app-platform";

// ---------------------------------------------------------------------------
// Facelord Fixer DOM layer (#19). Every change is presentation-only and is
// undone by syncFacelordView(tweet, null): a CSS variable on the post, a data
// attribute on the name row, and one injected name span. X data is untouched.
// ---------------------------------------------------------------------------

const AVATAR_PROPERTY = "--miladymaxxer-facelord-avatar";
const applied = new WeakMap<HTMLElement, string>();
const nameNodes = new WeakMap<HTMLElement, HTMLSpanElement>();

export type FacelordSubstituteView = Exclude<FacelordView, "minimize">;

export function syncFacelordView(
  tweet: HTMLElement,
  view: FacelordSubstituteView | null,
  handle: string | null | undefined,
  onRestore: (handle: string) => void,
): void {
  if (!view || !handle) {
    clearFacelordView(tweet);
    return;
  }
  const key = `${view}:${handle}`;
  const existingName = nameNodes.get(tweet);
  if (applied.get(tweet) === key && existingName?.isConnected) return;
  clearFacelordView(tweet);
  ensureSocialTuningStyles();

  tweet.dataset.miladymaxxerFacelordView = view;
  tweet.style.setProperty(AVATAR_PROPERTY, facelordAvatarCssUrl(handle, view));
  applied.set(tweet, key);

  const userName = tweet.querySelector<HTMLElement>(USER_NAME);
  const originalName = userName?.firstElementChild as HTMLElement | null | undefined;
  if (!userName || !originalName) return;
  const name = document.createElement("span");
  name.className = "miladymaxxer-facelord-name";
  name.style.color = getComputedStyle(originalName).color;
  const label = document.createElement("span");
  label.textContent = facelordDisplayName(handle, view);
  const restore = document.createElement("button");
  restore.type = "button";
  restore.className = "miladymaxxer-facelord-restore";
  restore.textContent = "↺";
  restore.title = `Not a facelord: always show @${handle} as posted`;
  restore.setAttribute("aria-label", restore.title);
  restore.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearFacelordView(tweet);
    onRestore(handle);
  });
  name.append(label, restore);
  userName.prepend(name);
  userName.dataset.miladymaxxerFacelordName = "true";
  nameNodes.set(tweet, name);
}

export function clearFacelordView(tweet: HTMLElement): void {
  if (!applied.has(tweet) && !tweet.dataset.miladymaxxerFacelordView) return;
  applied.delete(tweet);
  delete tweet.dataset.miladymaxxerFacelordView;
  tweet.style.removeProperty(AVATAR_PROPERTY);
  const name = nameNodes.get(tweet);
  const userName = name?.parentElement;
  name?.remove();
  nameNodes.delete(tweet);
  if (userName) delete userName.dataset.miladymaxxerFacelordName;
}

/**
 * Records the heuristic candidate signal from the classifier result Maxxer
 * already computed for this post; Facelord Fixer never runs its own inference.
 */
export function markFacelordCandidate(
  tweet: HTMLElement,
  displayName: string | null | undefined,
  avatarUrl: string,
  result: Pick<DetectionResult, "matched" | "score">,
): void {
  const candidate = isFacelordCandidate({
    displayName,
    // X renders emoji in display names as images; plain personal names have none.
    nameHasDecorations: Boolean(tweet.querySelector(USER_NAME)?.firstElementChild?.querySelector("img")),
    avatarUrl,
    classifierScored: result.score !== null,
    classifierMatched: result.matched,
  });
  if (candidate) tweet.dataset.miladymaxxerFacelordCandidate = "true";
  else delete tweet.dataset.miladymaxxerFacelordCandidate;
}

/**
 * False-positive recovery from an affected post: adds the handle to the
 * never-fix list. The settings listener then re-renders affected posts.
 */
export function allowFacelordHandle(
  handle: string,
  settings: Pick<ExtensionSettings, "facelordAllowHandles" | "facelordHandles">,
  syncStorage: Pick<AppStorageArea, "set"> | null | undefined,
): void {
  const normalized = normalizeHandle(handle);
  if (!normalized || !syncStorage || settings.facelordAllowHandles.includes(normalized)) return;
  void syncStorage.set({
    facelordAllowHandles: normalizeWhitelistHandles([...settings.facelordAllowHandles, normalized]),
    facelordHandles: settings.facelordHandles.filter((entry) => entry !== normalized),
  });
}
