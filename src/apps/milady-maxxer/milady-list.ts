import type { MatchedAccount } from "./shared/types";

/** Record for a handle the user added to the Milady list by hand, so it shows as caught in the popup. */
export function manuallyCaughtAccount(handle: string, now = new Date()): MatchedAccount {
  const at = now.toISOString();
  return {
    handle,
    displayName: null,
    postsMatched: 0,
    postsLiked: 0,
    lastMatchedAt: at,
    lastDetectionScore: null,
    caught: true,
    caughtAt: at,
    verificationStatus: "unverified",
  };
}
