import type { CardTheme } from "./types";

// ---------------------------------------------------------------------------
// Maxxer collection handling (#15)
//
// The packaged classifier is a binary Milady model (classNames
// ["not_milady", "milady"]), so the only collections it can recognize
// reliably are Milady avatars. RemiStats beetle holders come from the existing
// identity lookup and the manual Milady list is user-curated. Every other
// account falls into the "other" bucket. Treatments are pure presentation
// choices: they never change catches, XP, or what is stored about an account.
// ---------------------------------------------------------------------------

/** Treatment for a recognized collection (Milady avatars or RemiStats beetles). */
export type MatchTreatment = "maxxed" | "lower-tier" | "neutral";
/** Treatment for accounts outside every enabled collection. */
export type OtherTreatment = "neutral" | "lower-tier" | "minimized";
export type MaxxerCollection = "milady" | "beetles";
/** What applyMode should render for a single post. */
export type ResolvedPostTreatment = MatchTreatment | "minimized" | "hidden";

export const MATCH_TREATMENTS: readonly MatchTreatment[] = ["maxxed", "lower-tier", "neutral"];
export const OTHER_TREATMENTS: readonly OtherTreatment[] = ["neutral", "lower-tier", "minimized"];

export const DEFAULT_MILADY_TREATMENT: MatchTreatment = "maxxed";
export const DEFAULT_BEETLE_TREATMENT: MatchTreatment = "maxxed";
export const DEFAULT_OTHER_TREATMENT: OtherTreatment = "neutral";

export interface CollectionTreatmentSettings {
  facelordMode?: string;
  includeRemiStatsBeetles: boolean;
  hideNonMiladyOrBeetlePosts: boolean;
  maxxerMiladyTreatment: MatchTreatment;
  maxxerBeetleTreatment: MatchTreatment;
  maxxerOtherTreatment: OtherTreatment;
}

export function isMatchTreatment(value: unknown): value is MatchTreatment {
  return typeof value === "string" && (MATCH_TREATMENTS as readonly string[]).includes(value);
}

export function isOtherTreatment(value: unknown): value is OtherTreatment {
  return typeof value === "string" && (OTHER_TREATMENTS as readonly string[]).includes(value);
}

/** Maps the `data-miladymaxxer` match source onto the collection that owns it. */
export function collectionForSource(source: string | null | undefined): MaxxerCollection {
  return source === "remistats" ? "beetles" : "milady";
}

/**
 * RemiStats beetle lookups are only worth their message round-trip when beetles
 * either count as a collection or must be protected from non-match hiding.
 */
export function shouldLookUpBeetles(settings: CollectionTreatmentSettings): boolean {
  return settings.includeRemiStatsBeetles
    || settings.hideNonMiladyOrBeetlePosts
    || settings.facelordMode === "minimize"
    || settings.maxxerOtherTreatment === "minimized";
}

export interface PostTreatmentInput {
  isMatch: boolean;
  /** `data-miladymaxxer` value: "onnx", "manual", "remistats", ... */
  source?: string | null;
  /** Account has RemiStats beetles but beetles are not an enabled collection. */
  beetleExempt?: boolean;
  /** Post is the parent of a Milady reply in a thread and must stay readable. */
  replyContext?: boolean;
  /** User pressed Show on this post's minimized placeholder. */
  revealed?: boolean;
}

export function resolvePostTreatment(
  input: PostTreatmentInput,
  settings: CollectionTreatmentSettings,
): ResolvedPostTreatment {
  if (input.isMatch) {
    return collectionForSource(input.source) === "beetles"
      ? settings.maxxerBeetleTreatment
      : settings.maxxerMiladyTreatment;
  }
  // Beetle holders are never minimized or hidden, even when beetles are not maxxed.
  if (input.beetleExempt) return "neutral";
  if (input.replyContext) return settings.maxxerOtherTreatment === "lower-tier" ? "lower-tier" : "neutral";
  if (settings.hideNonMiladyOrBeetlePosts) return "hidden";
  if (settings.maxxerOtherTreatment === "minimized") return input.revealed ? "neutral" : "minimized";
  return settings.maxxerOtherTreatment;
}

export interface CollectionReprocessSettings extends CollectionTreatmentSettings {
  unfollowSuggestions: boolean;
  whitelistHandles: string[];
}

/**
 * Collection membership (beetle lookups, unfollow hints) is decided while a
 * surface is processed, so these changes must drop the processed marker.
 * Detection and beetle lookups stay cached, so reprocessing repeats no inference.
 */
export function settingsChangeNeedsReprocess(
  previous: CollectionReprocessSettings,
  next: CollectionReprocessSettings,
): boolean {
  return previous.includeRemiStatsBeetles !== next.includeRemiStatsBeetles
    || previous.hideNonMiladyOrBeetlePosts !== next.hideNonMiladyOrBeetlePosts
    || previous.maxxerOtherTreatment !== next.maxxerOtherTreatment
    || (previous.facelordMode === "minimize") !== (next.facelordMode === "minimize")
    || previous.unfollowSuggestions !== next.unfollowSuggestions
    || previous.whitelistHandles.join("\n") !== next.whitelistHandles.join("\n");
}

/** Lower-tier matches keep XP and catches but render with the silver card only. */
export function cardThemeForTreatment(theme: CardTheme, treatment: MatchTreatment): CardTheme {
  if (treatment === "neutral") return "off";
  if (treatment === "lower-tier") return theme === "off" ? "off" : "silver-only";
  return theme;
}

/** A directory miss is definitive. Transport failures and incomplete profiles stay visible. */
export function beetlePresence(profile?: { beetleCount?: unknown; sources?: string[] }): boolean | null {
  const count = profile?.beetleCount;
  if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) return count > 0;
  return profile?.sources?.includes("remilia-api-v1:directory:notFound") ? false : null;
}
