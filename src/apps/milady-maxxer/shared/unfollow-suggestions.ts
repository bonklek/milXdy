import type { MatchedAccount } from "./types";

// ---------------------------------------------------------------------------
// Unfollow suggestion prototype (#33)
//
// Suggestion-only and local-only. The extension never clicks Follow/Unfollow.
// A suggestion needs explicit evidence that you follow the account (X's own
// unfollow control in the user cell) and a classifier score for its avatar.
// Any positive Maxxer signal or user choice is a reason to keep, and a single
// keep reason always suppresses the suggestion.
// See docs/reference/MAXXER_UNFOLLOW_SUGGESTIONS.md.
// ---------------------------------------------------------------------------

export type UnfollowCollectionSignal = "milady" | "manual" | "beetles" | null;

export interface UnfollowSignalInput {
  /** X shows its unfollow ("Following") control for this account in the cell. */
  followsAccount: boolean;
  /** X shows "Follows you" for this account. */
  followsYou: boolean;
  collection: UnfollowCollectionSignal;
  /** The local Milady classifier produced a score for the avatar. */
  classifierScored: boolean;
  matchedAccount?: Pick<MatchedAccount, "caught" | "postsLiked" | "postsMatched"> | null;
  /** On the Maxxer always-show list. */
  whitelisted: boolean;
  /** The user pressed Keep for this account earlier. */
  kept: boolean;
}

export interface UnfollowSuggestion {
  suggest: boolean;
  /** Plain-language evidence for the suggestion, shown to the user. */
  reasons: string[];
  /** Plain-language reasons that suppress the suggestion. */
  keepReasons: string[];
}

export function explainUnfollowSuggestion(input: UnfollowSignalInput): UnfollowSuggestion {
  const keepReasons: string[] = [];
  if (input.kept) keepReasons.push("You chose to keep this account");
  if (input.whitelisted) keepReasons.push("On your always-show list");
  if (input.followsYou) keepReasons.push("Follows you");
  if (input.collection === "manual") keepReasons.push("On your Milady list");
  if (input.collection === "milady") keepReasons.push("Avatar recognized as Milady");
  if (input.collection === "beetles") keepReasons.push("Has RemiStats beetles");
  if (input.matchedAccount?.caught) keepReasons.push("Caught in your Maxxer collection");
  if ((input.matchedAccount?.postsLiked ?? 0) > 0) keepReasons.push("You liked their Milady posts");

  const reasons: string[] = [];
  if (!input.followsAccount || !input.classifierScored) {
    return { suggest: false, reasons, keepReasons };
  }
  reasons.push("Avatar not recognized as Milady by the local classifier");
  reasons.push("No Milady list, beetle, catch, or like signal in Maxxer");
  if ((input.matchedAccount?.postsMatched ?? 0) === 0) reasons.push("No Milady posts seen from this account");
  return { suggest: keepReasons.length === 0, reasons, keepReasons };
}

/** True only on the signed-in account's own Following list. */
export function isOwnFollowingPath(pathname: string, selfHandle: string | null | undefined): boolean {
  if (!selfHandle) return false;
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 2
    && segments[0].toLowerCase() === selfHandle.toLowerCase()
    && segments[1] === "following";
}

export function formatUnfollowSuggestionTitle(suggestion: UnfollowSuggestion): string {
  return [
    "Maxxer suggestion only. milXdy never unfollows anyone.",
    ...suggestion.reasons.map((reason) => `- ${reason}`),
    "Press Keep to hide this hint for the account.",
  ].join("\n");
}
