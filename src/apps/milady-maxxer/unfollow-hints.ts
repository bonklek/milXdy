import { FOLLOWS_YOU_INDICATOR, UNFOLLOW_BUTTON } from "./selectors";
import { normalizeWhitelistHandles } from "./shared/storage";
import { ensureSocialTuningStyles } from "./social-tuning-styles";
import type { ExtensionSettings, MatchedAccount } from "./shared/types";
import type { AppStorageArea } from "../../platform/app-sdk/app-platform";
import {
  explainUnfollowSuggestion,
  formatUnfollowSuggestionTitle,
  isOwnFollowingPath,
  type UnfollowCollectionSignal,
  type UnfollowSuggestion,
} from "./shared/unfollow-suggestions";

// ---------------------------------------------------------------------------
// Unfollow suggestion hint (#33 prototype). Renders a small, explainable chip
// next to X's own Following button. It never clicks or changes that button.
// ---------------------------------------------------------------------------

const hints = new WeakMap<HTMLElement, HTMLElement>();

export function syncUnfollowHint(
  cell: HTMLElement,
  suggestion: UnfollowSuggestion | null,
  handle: string,
  onKeep: (handle: string) => void,
): void {
  if (!suggestion?.suggest) {
    clearUnfollowHint(cell);
    return;
  }
  const anchor = cell.querySelector<HTMLElement>(UNFOLLOW_BUTTON);
  if (!anchor) {
    clearUnfollowHint(cell);
    return;
  }
  let hint = hints.get(cell);
  if (!hint) {
    ensureSocialTuningStyles();
    hint = document.createElement("span");
    hint.className = "miladymaxxer-unfollow-hint";
    const label = document.createElement("span");
    label.textContent = "No Maxxer signal";
    const keep = document.createElement("button");
    keep.type = "button";
    keep.textContent = "Keep";
    keep.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearUnfollowHint(cell);
      onKeep(handle);
    });
    hint.append(label, keep);
    hints.set(cell, hint);
  }
  hint.title = formatUnfollowSuggestionTitle(suggestion);
  if (!hint.isConnected) anchor.insertAdjacentElement("beforebegin", hint);
}

export interface UnfollowHintContext {
  settings: Pick<ExtensionSettings, "unfollowSuggestions" | "unfollowKeepHandles" | "whitelistHandles">;
  matchedAccount: MatchedAccount | null | undefined;
  selfHandle: string | null;
  /** The app's declared sync storage area (context.storage.sync). */
  syncStorage: Pick<AppStorageArea, "set"> | null | undefined;
}

/** Opt-in unfollow suggestion prototype; only on your own Following list (#33). */
export function updateUnfollowHint(
  cell: HTMLElement,
  handle: string,
  collection: UnfollowCollectionSignal,
  classifierScored: boolean,
  context: UnfollowHintContext,
): void {
  const { settings } = context;
  if (!handle || !settings.unfollowSuggestions || !isOwnFollowingPath(window.location.pathname, context.selfHandle)) {
    clearUnfollowHint(cell);
    return;
  }
  const suggestion = explainUnfollowSuggestion({
    followsAccount: Boolean(cell.querySelector(UNFOLLOW_BUTTON)),
    followsYou: Boolean(cell.querySelector(FOLLOWS_YOU_INDICATOR)),
    collection,
    classifierScored,
    matchedAccount: context.matchedAccount ?? null,
    whitelisted: settings.whitelistHandles.includes(handle),
    kept: settings.unfollowKeepHandles.includes(handle),
  });
  syncUnfollowHint(cell, suggestion, handle, (kept) => {
    if (!context.syncStorage || settings.unfollowKeepHandles.includes(kept)) return;
    void context.syncStorage.set({ unfollowKeepHandles: normalizeWhitelistHandles([...settings.unfollowKeepHandles, kept]) });
  });
}

export function clearUnfollowHint(cell: HTMLElement): void {
  const hint = hints.get(cell);
  if (!hint) return;
  hint.remove();
  hints.delete(cell);
}
