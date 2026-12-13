import { describe, expect, it, vi } from "vitest";
import type { RemiliaApiError } from "../../platform/auth/remilia-api";
import { RemiStatsProfileSocialService, topFriendUsernames, type ProfileSocialClient } from "./profile-social";

function directory(xHandle: string, handle: string | null) {
  return {
    ok: true as const,
    status: 200,
    data: { results: [{ query: { type: "x_handle" as const, value: xHandle }, identity: handle ? { handle } : null }] },
  };
}

function profile(username: string, overrides: Record<string, unknown> = {}) {
  return {
    ok: true as const,
    status: 200,
    data: {
      user: { username, displayName: username },
      achievementContext: {},
      viewerContext: { areFriends: false },
      isAuthenticated: true,
      isOwnProfile: false,
      ...overrides,
    },
  };
}

function failure(error: Partial<RemiliaApiError>) {
  return { ok: false as const, error: { category: "server", code: "server_error", message: "x", status: 500, ...error } as RemiliaApiError };
}

function service(client: Partial<ProfileSocialClient>, account = "viewer", now = () => 1_000) {
  const api = { resolveDirectory: vi.fn(), getUserProfile: vi.fn(), ...client } as unknown as ProfileSocialClient;
  return { api, social: new RemiStatsProfileSocialService(api, async () => account, now) };
}

describe("RemiStats profile friend state", () => {
  it("reports documented areFriends state with the delegated profile read", async () => {
    const { api, social } = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("Milady", "Bestie")),
      getUserProfile: vi.fn().mockResolvedValue(profile("bestie", { viewerContext: { areFriends: true } })),
    });
    await expect(social.getFriendStateForXProfile("@Milady")).resolves.toEqual({
      ok: true, source: "official", xHandle: "milady", state: "friend", remiliaUsername: "bestie",
    });
    expect(api.resolveDirectory).toHaveBeenCalledWith([{ type: "x_handle", value: "milady" }]);
    expect(api.getUserProfile).toHaveBeenCalledWith("bestie", { authenticated: true });
  });

  it("returns an addable state without performing any relationship change", async () => {
    const { api, social } = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("milady", "stranger")),
      getUserProfile: vi.fn().mockResolvedValue(profile("stranger")),
    });
    const result = await social.getFriendStateForXProfile("milady");
    expect(result.state).toBe("notFriend");
    expect(result.remiliaUsername).toBe("stranger");
    expect(Object.keys(api)).toEqual(["resolveDirectory", "getUserProfile"]);
  });

  it("fails closed when disconnected without making network calls", async () => {
    const { api, social } = service({}, "");
    await expect(social.getFriendStateForXProfile("milady")).resolves.toMatchObject({ state: "unauthenticated" });
    expect(api.resolveDirectory).not.toHaveBeenCalled();
  });

  it("detects the viewer's own profile from the directory mapping", async () => {
    const { api, social } = service({ resolveDirectory: vi.fn().mockResolvedValue(directory("me", "viewer")) });
    await expect(social.getFriendStateForXProfile("me")).resolves.toMatchObject({ state: "self", remiliaUsername: "viewer" });
    expect(api.getUserProfile).not.toHaveBeenCalled();
  });

  it("treats directory misses and ambiguous mappings as unresolved", async () => {
    const ambiguous = {
      ok: true as const, status: 200,
      data: { results: [
        { query: { type: "x_handle" as const, value: "milady" }, identity: { handle: "one" } },
        { query: { type: "x_handle" as const, value: "milady" }, identity: { handle: "two" } },
      ] },
    };
    const miss = service({ resolveDirectory: vi.fn().mockResolvedValue(directory("milady", null)) });
    await expect(miss.social.getFriendStateForXProfile("milady")).resolves.toMatchObject({ state: "unresolved" });
    const multiple = service({ resolveDirectory: vi.fn().mockResolvedValue(ambiguous) });
    await expect(multiple.social.getFriendStateForXProfile("milady")).resolves.toMatchObject({ state: "unresolved" });
    expect(multiple.api.getUserProfile).not.toHaveBeenCalled();
    await expect(miss.social.getFriendStateForXProfile("not a handle!")).resolves.toMatchObject({ state: "unresolved" });
  });

  it("maps auth, rate-limit, incomplete, and upstream failures to visible non-destructive states", async () => {
    const auth = service({ resolveDirectory: vi.fn().mockResolvedValue(failure({ category: "authentication", code: "invalid_token", status: 401 })) });
    await expect(auth.social.getFriendStateForXProfile("a")).resolves.toMatchObject({ state: "unauthenticated" });
    const limited = service({ resolveDirectory: vi.fn().mockResolvedValue(failure({ category: "rate_limit", code: "rate_limited", status: 429, retryAfterMs: 5000 })) });
    await expect(limited.social.getFriendStateForXProfile("a")).resolves.toMatchObject({ state: "rateLimited", retryAfterMs: 5000 });
    const upstream = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("a", "b")),
      getUserProfile: vi.fn().mockResolvedValue(failure({})),
    });
    await expect(upstream.social.getFriendStateForXProfile("a")).resolves.toMatchObject({ state: "error", remiliaUsername: "b" });
    const incomplete = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("a", "b")),
      getUserProfile: vi.fn().mockResolvedValue(profile("b", { viewerContext: {} })),
    });
    await expect(incomplete.social.getFriendStateForXProfile("a")).resolves.toMatchObject({ state: "error" });
    const anonymous = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("a", "b")),
      getUserProfile: vi.fn().mockResolvedValue(profile("b", { isAuthenticated: false })),
    });
    await expect(anonymous.social.getFriendStateForXProfile("a")).resolves.toMatchObject({ state: "unauthenticated" });
  });

  it("caches settled state per account, dedupes in-flight reads, and expires", async () => {
    let now = 1_000;
    const { api, social } = service({
      resolveDirectory: vi.fn().mockResolvedValue(directory("milady", "bestie")),
      getUserProfile: vi.fn().mockResolvedValue(profile("bestie")),
    }, "viewer", () => now);
    await Promise.all([social.getFriendStateForXProfile("milady"), social.getFriendStateForXProfile("MILADY")]);
    await social.getFriendStateForXProfile("milady");
    expect(api.getUserProfile).toHaveBeenCalledTimes(1);
    now += 2 * 60 * 1000 + 1;
    await social.getFriendStateForXProfile("milady");
    expect(api.getUserProfile).toHaveBeenCalledTimes(2);
  });

  it("does not cache transient failures", async () => {
    const { api, social } = service({ resolveDirectory: vi.fn().mockResolvedValue(failure({})) });
    await social.getFriendStateForXProfile("milady");
    await social.getFriendStateForXProfile("milady");
    expect(api.resolveDirectory).toHaveBeenCalledTimes(2);
  });
});

describe("RemiStats profile besties", () => {
  function friendProfile(username: string, connections: unknown[], extra: Record<string, unknown> = {}) {
    return profile(username, { user: { username, displayName: username.toUpperCase(), pfpUrl: `/pfp/${username}.png`, connections, ...extra } });
  }

  function besties(friends: unknown[], profiles: Record<string, unknown>, reverse: Record<string, string[]>) {
    const getUserProfile = vi.fn(async (username: string) => {
      if (username === "owner") return profile("owner", { user: { username: "owner", displayName: "Owner", friendsDisplayed: friends } });
      return profiles[username] ?? failure({ category: "not_found", code: "not_found", status: 404 });
    });
    const resolveDirectory = vi.fn(async (identifiers: { type: string; value: string }[]) => {
      if (identifiers.length === 1 && identifiers[0].value === "viewed") return directory("viewed", "owner");
      return {
        ok: true as const, status: 200,
        data: { results: identifiers.flatMap((identifier) => (reverse[identifier.value] ?? [""]).map((handle) => ({
          query: { type: "x_handle" as const, value: identifier.value }, identity: handle ? { handle } : null,
        }))) },
      };
    });
    return service({ getUserProfile, resolveDirectory } as unknown as Partial<ProfileSocialClient>);
  }

  it("requests at most five top friends and shows only two-way confirmed X links", async () => {
    const friends = ["a", "b", "c", "d", "e", "f"].map((userHandle) => ({ userHandle }));
    const { api, social } = besties(friends, {
      a: friendProfile("a", [{ provider: "twitter", username: "A_x" }]),
      b: friendProfile("b", [{ provider: "twitter", username: "b_x" }]),
      c: friendProfile("c", [{ provider: "twitter", username: "c1" }, { provider: "x", handle: "c2" }]),
      d: friendProfile("d", []),
      e: friendProfile("e", [{ provider: "twitter", username: "e_x" }]),
      f: friendProfile("f", [{ provider: "twitter", username: "f_x" }]),
    }, { a_x: ["a"], b_x: ["someone_else"], e_x: ["e", "other"] });
    const result = await social.getBestiesForXProfile("viewed");
    expect(result.state).toBe("ready");
    expect(result.besties).toEqual([
      { remiliaUsername: "a", xHandle: "a_x", displayName: "A", avatarUrl: "https://www.remilia.net/pfp/a.png" },
    ]);
    const profileReads = (api.getUserProfile as ReturnType<typeof vi.fn>).mock.calls.map(([username]) => username);
    expect(profileReads).toEqual(["owner", "a", "b", "c", "d", "e"]);
    expect(api.resolveDirectory).toHaveBeenLastCalledWith([
      { type: "x_handle", value: "a_x" }, { type: "x_handle", value: "b_x" }, { type: "x_handle", value: "e_x" },
    ]);
  });

  it("reports empty without directory work when nobody links X, and caches the result", async () => {
    const { api, social } = besties([{ userHandle: "a" }], { a: friendProfile("a", []) }, {});
    await expect(social.getBestiesForXProfile("viewed")).resolves.toMatchObject({ state: "empty", besties: [] });
    await social.getBestiesForXProfile("viewed");
    expect(api.resolveDirectory).toHaveBeenCalledTimes(1);
  });

  it("drops the viewed profile itself and unsafe avatar hosts", async () => {
    const { social } = besties([{ userHandle: "a" }, { userHandle: "b" }], {
      a: friendProfile("a", [{ provider: "twitter", username: "viewed" }]),
      b: friendProfile("b", [{ provider: "twitter", username: "b_x" }], { pfpUrl: "https://evil.example/p.png" }),
    }, { b_x: ["b"] });
    const result = await social.getBestiesForXProfile("viewed");
    expect(result.besties).toEqual([{ remiliaUsername: "b", xHandle: "b_x", displayName: "B", avatarUrl: "" }]);
  });

  it("fails safely when the owner is unknown, disconnected, or every friend read fails", async () => {
    const unknown = service({ resolveDirectory: vi.fn().mockResolvedValue(directory("viewed", null)) });
    await expect(unknown.social.getBestiesForXProfile("viewed")).resolves.toMatchObject({ state: "unresolved", besties: [] });
    const disconnected = service({}, "");
    await expect(disconnected.social.getBestiesForXProfile("viewed")).resolves.toMatchObject({ state: "unauthenticated" });
    const limited = besties([{ userHandle: "a" }], { a: failure({ category: "rate_limit", code: "rate_limited", status: 429 }) }, {});
    await expect(limited.social.getBestiesForXProfile("viewed")).resolves.toMatchObject({ state: "rateLimited", besties: [] });
  });
});

describe("topFriendUsernames", () => {
  it("normalizes, dedupes, skips the owner, and stops at five", () => {
    expect(topFriendUsernames([
      { userHandle: "@One" }, { username: "one" }, { userHandle: "owner" }, null, "two", { handle: "~two" },
      { userHandle: "three" }, { userHandle: "four" }, { userHandle: "five" }, { userHandle: "six" }, { userHandle: "<bad>" },
    ], "owner")).toEqual(["one", "two", "three", "four", "five"]);
    expect(topFriendUsernames(undefined, "owner")).toEqual([]);
  });
});

it("excludes explicitly blocked and suspended besties before resolving handles", () => {
  expect(topFriendUsernames([{ username: "one", blocked: true }, { username: "two", status: "suspended" },
    { username: "three" }], "owner")).toEqual(["three"]);
});
