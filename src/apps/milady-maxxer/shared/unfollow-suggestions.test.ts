import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./constants";
import {
  explainUnfollowSuggestion,
  formatUnfollowSuggestionTitle,
  isOwnFollowingPath,
  type UnfollowSignalInput,
} from "./unfollow-suggestions";

const lowSignal: UnfollowSignalInput = {
  followsAccount: true,
  followsYou: false,
  collection: null,
  classifierScored: true,
  matchedAccount: null,
  whitelisted: false,
  kept: false,
};

describe("unfollow suggestion prototype", () => {
  it("is opt-in", () => {
    expect(DEFAULT_SETTINGS.unfollowSuggestions).toBe(false);
    expect(DEFAULT_SETTINGS.unfollowKeepHandles).toEqual([]);
  });

  it("suggests only with explicit follow evidence and a classifier score, and explains why", () => {
    const suggestion = explainUnfollowSuggestion(lowSignal);
    expect(suggestion.suggest).toBe(true);
    expect(suggestion.keepReasons).toEqual([]);
    expect(suggestion.reasons).toContain("Avatar not recognized as Milady by the local classifier");
    expect(explainUnfollowSuggestion({ ...lowSignal, followsAccount: false }).suggest).toBe(false);
    expect(explainUnfollowSuggestion({ ...lowSignal, classifierScored: false }).suggest).toBe(false);
  });

  it("lets any keep signal suppress the suggestion", () => {
    const keeps: Array<[Partial<UnfollowSignalInput>, string]> = [
      [{ kept: true }, "You chose to keep this account"],
      [{ whitelisted: true }, "On your always-show list"],
      [{ followsYou: true }, "Follows you"],
      [{ collection: "milady" }, "Avatar recognized as Milady"],
      [{ collection: "manual" }, "On your Milady list"],
      [{ collection: "beetles" }, "Has RemiStats beetles"],
      [{ matchedAccount: { caught: true, postsLiked: 0, postsMatched: 1 } }, "Caught in your Maxxer collection"],
      [{ matchedAccount: { caught: false, postsLiked: 2, postsMatched: 3 } }, "You liked their Milady posts"],
    ];
    for (const [patch, reason] of keeps) {
      const suggestion = explainUnfollowSuggestion({ ...lowSignal, ...patch });
      expect(suggestion.suggest, reason).toBe(false);
      expect(suggestion.keepReasons).toContain(reason);
    }
  });

  it("only runs on the signed-in account's own Following list", () => {
    expect(isOwnFollowingPath("/Alice/following", "alice")).toBe(true);
    expect(isOwnFollowingPath("/alice/following/", "alice")).toBe(true);
    expect(isOwnFollowingPath("/bob/following", "alice")).toBe(false);
    expect(isOwnFollowingPath("/alice/followers", "alice")).toBe(false);
    expect(isOwnFollowingPath("/alice/following", null)).toBe(false);
  });

  it("states that the hint is suggestion-only", () => {
    expect(formatUnfollowSuggestionTitle(explainUnfollowSuggestion(lowSignal))).toMatch(/never unfollows/);
  });
});
