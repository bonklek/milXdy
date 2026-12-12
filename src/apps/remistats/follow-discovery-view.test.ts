import { describe, expect, it } from "vitest";
import { isFollowDiscoveryMessage } from "./follow-discovery-background";
import { discoveryFromResponse, followListRoute, followObservation, reasonText } from "./follow-discovery-view";

function cell(options: { main?: boolean; sidebar?: boolean; unfollow?: boolean; follow?: boolean; followsYou?: boolean } = {}) {
  const { main = true, sidebar = false, unfollow = false, follow = false, followsYou = false } = options;
  return {
    closest: (selector: string) => (selector.includes("primaryColumn") ? main : sidebar) || null,
    querySelector: (selector: string) => {
      if (selector.includes("-unfollow")) return unfollow || null;
      if (selector.includes("-follow")) return follow || null;
      return (selector.includes("userFollowIndicator") && followsYou) || null;
    },
  };
}

describe("RemiNet follow discovery view model", () => {
  it("activates only on the signed-in user's own follow lists", () => {
    expect(followListRoute("/Me/following", "me")).toBe("following");
    expect(followListRoute("/me/followers", "me")).toBe("followers");
    expect(followListRoute("/me/verified_followers", "me")).toBe("followers");
    expect(followListRoute("/someone/following", "me")).toBeNull();
    expect(followListRoute("/me/followers_you_follow", "me")).toBeNull();
    expect(followListRoute("/me", "me")).toBeNull();
    expect(followListRoute("/me/following", "")).toBeNull();
  });

  it("reads only X's visible Following button and Follows you label for main-column rows", () => {
    expect(followObservation(cell(), "following", "@Alice", "me")).toEqual({ xHandle: "alice", following: true, followsYou: false });
    expect(followObservation(cell({ follow: true, followsYou: true }), "following", "alice", "me")).toEqual({ xHandle: "alice", following: false, followsYou: true });
    expect(followObservation(cell({ follow: true }), "followers", "bob", "me")).toEqual({ xHandle: "bob", following: false, followsYou: true });
    expect(followObservation(cell({ unfollow: true }), "followers", "bob", "me")).toEqual({ xHandle: "bob", following: true, followsYou: true });
    expect(followObservation(cell({ sidebar: true }), "following", "who_to_follow", "me")).toBeNull();
    expect(followObservation(cell({ main: false }), "following", "alice", "me")).toBeNull();
    expect(followObservation(cell(), "following", "me", "me")).toBeNull();
    expect(followObservation(cell(), "following", "bad handle!", "me")).toBeNull();
  });

  it("sanitizes background suggestions and explains each one", () => {
    const view = discoveryFromResponse({
      ok: true, state: "ready", stats: { observed: 12, onRemiNet: 3, friends: 1, pending: -4 },
      recommendations: [
        { remiliaUsername: "~Alice", xHandle: "alice", displayName: " Alice ", avatarUrl: "https://evil.example/a.png", reasons: ["youFollow", "followsYou", "directoryLink", "bogus"] },
        { remiliaUsername: "alice", xHandle: "dupe" },
        { remiliaUsername: "<b>", xHandle: "bad" },
      ],
    });
    expect(view).toEqual({
      state: "ready",
      stats: { observed: 12, onRemiNet: 3, friends: 1, pending: 0 },
      suggestions: [{ remiliaUsername: "alice", xHandle: "alice", displayName: "Alice", avatarUrl: "", reasons: ["youFollow", "followsYou", "directoryLink"] }],
    });
    expect(reasonText(view.suggestions[0])).toBe("You follow each other on X · linked to ~alice in the RemiNet directory · not yet RemiNet friends");
    expect(reasonText({ remiliaUsername: "bob", reasons: ["followsYou", "directoryLink"] })).toMatch(/^They follow you on X/);
    expect(discoveryFromResponse({ ok: false, authRequired: true }).state).toBe("unauthenticated");
    expect(discoveryFromResponse({ ok: true, state: "ready", recommendations: [] }).state).toBe("empty");
    expect(discoveryFromResponse({ ok: true, state: "whatever" }).state).toBe("error");
  });

  it("accepts only bounded, exact follow-discovery messages", () => {
    const observation = { xHandle: "alice", following: true, followsYou: false };
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphObserve", selfXHandle: "me", observations: [observation] })).toBe(true);
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphObserve", selfXHandle: "me", observations: Array(51).fill(observation) })).toBe(false);
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphObserve", selfXHandle: "me", observations: [{ ...observation, bio: "x" }] })).toBe(false);
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphObserve", selfXHandle: "me", observations: [{ ...observation, following: "yes" }] })).toBe(false);
    expect(isFollowDiscoveryMessage({ type: "remistats:followDiscoveryRecommendations", selfXHandle: "me" })).toBe(true);
    expect(isFollowDiscoveryMessage({ type: "remistats:followDiscoveryDismiss", remiliaUsername: "alice" })).toBe(true);
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphReset" })).toBe(true);
    expect(isFollowDiscoveryMessage({ type: "remistats:followGraphReset", all: true })).toBe(false);
    expect(isFollowDiscoveryMessage({ type: "remistats:followNow", xHandle: "alice" })).toBe(false);
  });
});
