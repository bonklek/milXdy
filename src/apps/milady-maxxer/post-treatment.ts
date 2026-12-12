import type { EffectsContext } from "./effects";
import { clearFacelordView, syncFacelordView } from "./facelord-effects";
import { cardThemeForTreatment, resolvePostTreatment, type MatchTreatment, type ResolvedPostTreatment } from "./shared/collection-treatment";
import { resolveFacelordDecision } from "./shared/facelord";
import { ensureSocialTuningStyles } from "./social-tuning-styles";
import type { CardTheme } from "./shared/types";

// ---------------------------------------------------------------------------
// Post treatment for Max mode "milady": collection handling (#15), Facelord
// Fixer (#19), and the reversible minimized placeholder they share.
// ---------------------------------------------------------------------------

const placeholders = new WeakMap<HTMLElement, HTMLDivElement>();
/** Posts the user revealed with Show, keyed to the avatar URL they were processed with. */
export const revealed = new WeakMap<HTMLElement, string>();

export interface PlaceholderAction {
  label: string;
  onClick: () => void;
}

export interface MiladyPostView {
  treatment: ResolvedPostTreatment;
  /** Card theme for a match after applying its collection treatment. */
  cardTheme: CardTheme;
  replyContext: boolean;
  facelordMinimizeHandle: string | null;
}

export function clearPlaceholder(tweet: HTMLElement): void {
  const placeholder = placeholders.get(tweet);
  if (placeholder) {
    placeholder.remove();
    placeholders.delete(tweet);
  }
}

/** Removes every reversible change this module can make to a post. */
export function clearPostTreatment(tweet: HTMLElement): void {
  delete tweet.dataset.miladymaxxerFacelordCandidate;
  clearPlaceholder(tweet);
  clearFacelordView(tweet);
}

/**
 * Resolves the collection and Facelord treatment for a post, syncs the
 * Facelord substitute view, and clears a stale placeholder. Placeholders for
 * minimized posts are kept so they are not rebuilt on every pass.
 */
export function prepareMiladyPostView(
  ctx: EffectsContext,
  tweet: HTMLElement,
  isMatch: boolean,
  isSelf: boolean,
  isReplyContext: () => boolean,
): MiladyPostView {
  const settings = ctx.settings;
  const beetleExempt = tweet.dataset.miladymaxxerBeetleExempt === "true";
  const revealKey = ctx.processed.get(tweet);
  const isRevealed = revealKey !== undefined && revealed.get(tweet) === revealKey;
  // Only pay for the sibling lookup when a non-neutral treatment could apply.
  const replyContext = !isMatch && (
    settings.hideNonMiladyOrBeetlePosts || settings.maxxerOtherTreatment !== "neutral" || settings.facelordMode === "minimize"
  ) && isReplyContext();
  const treatment = resolvePostTreatment({
    isMatch, source: tweet.dataset.miladymaxxer, beetleExempt, replyContext, revealed: isRevealed,
  }, settings);
  const handle = tweet.dataset.miladymaxxerHandle;
  const facelord = treatment === "hidden" ? null : resolveFacelordDecision({
    handle, isSelf, isCollectionMember: isMatch, beetleExempt, candidate: tweet.dataset.miladymaxxerFacelordCandidate === "true",
  }, settings);
  const facelordMinimized = facelord?.view === "minimize" && !isRevealed && !replyContext;
  if (treatment !== "minimized" && !facelordMinimized) clearPlaceholder(tweet);
  if (facelord && facelord.view !== "minimize") syncFacelordView(tweet, facelord.view, handle, ctx.onFacelordAllow);
  else clearFacelordView(tweet);
  return {
    treatment,
    cardTheme: isMatch ? cardThemeForTreatment(settings.cardTheme ?? "full", treatment as MatchTreatment) : settings.cardTheme,
    replyContext,
    facelordMinimizeHandle: facelordMinimized && handle ? handle : null,
  };
}

/**
 * Applies the non-match part of a post view. Returns true when the post was
 * hidden or minimized, so the caller should stop styling it.
 */
export function applyNonMatchTreatment(
  ctx: EffectsContext,
  tweet: HTMLElement,
  view: MiladyPostView,
  miladyOnly: boolean,
): boolean {
  if (view.treatment === "hidden") {
    tweet.style.display = "none";
    return true;
  }
  const facelordHandle = view.facelordMinimizeHandle;
  if (facelordHandle) {
    applyHiddenState(ctx, tweet, "Facelord post minimized", {
      label: "Not a facelord",
      onClick: () => ctx.onFacelordAllow(facelordHandle),
    });
    return true;
  }
  if (view.treatment === "minimized") {
    applyHiddenState(ctx, tweet, "Post minimized by Milady Maxxer");
    return true;
  }
  const beetleExempt = tweet.dataset.miladymaxxerBeetleExempt === "true";
  if (miladyOnly && !beetleExempt && !isAllowedMiladyOnlyContext(tweet)) {
    tweet.style.display = "none";
    return true;
  }
  if (view.treatment === "lower-tier") ensureSocialTuningStyles();
  tweet.dataset.miladymaxxerEffect = view.treatment === "lower-tier" ? "dim" : "diminish";
  return false;
}

export function applyHiddenState(
  ctx: EffectsContext,
  tweet: HTMLElement,
  labelText = "Milady post hidden",
  extraAction?: PlaceholderAction,
): void {
  let placeholder = placeholders.get(tweet);
  if (!placeholder) {
    ensureSocialTuningStyles();
    placeholder = document.createElement("div");
    placeholder.className = "miladymaxxer-placeholder";
    const label = document.createElement("span");
    label.className = "miladymaxxer-placeholder-label";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "miladymaxxer-placeholder-show";
    button.textContent = "Show";
    button.addEventListener("click", () => {
      const normalizedUrl = ctx.processed.get(tweet);
      if (normalizedUrl) {
        revealed.set(tweet, normalizedUrl);
      }
      tweet.style.display = "";
      placeholder?.remove();
      placeholders.delete(tweet);
    });
    const extra = document.createElement("button");
    extra.type = "button";
    extra.className = "miladymaxxer-placeholder-extra";
    placeholder.append(label, button, extra);
    placeholders.set(tweet, placeholder);
  }

  const label = placeholder.querySelector<HTMLElement>(".miladymaxxer-placeholder-label");
  if (label && label.textContent !== labelText) label.textContent = labelText;
  const extra = placeholder.querySelector<HTMLButtonElement>(".miladymaxxer-placeholder-extra");
  if (extra) {
    extra.hidden = !extraAction;
    extra.textContent = extraAction?.label ?? "";
    // The extra action also reveals the post right away.
    const show = placeholder.querySelector<HTMLButtonElement>(".miladymaxxer-placeholder-show");
    extra.onclick = extraAction ? () => { extraAction.onClick(); show?.click(); } : null;
  }

  if (!placeholder.isConnected) {
    tweet.insertAdjacentElement("beforebegin", placeholder);
  }

  tweet.style.display = "none";
}

function isAllowedMiladyOnlyContext(tweet: HTMLElement): boolean {
  if (/\/status\//.test(window.location.pathname)) return true;
  if (tweet.querySelector('[data-testid="quoteTweet"]')) return true;
  if (tweet.querySelector('a[href*="/status/"]')) {
    const replyText = tweet.textContent || "";
    if (/replying to/i.test(replyText)) return true;
  }
  return false;
}
