import { describe, expect, it, vi } from "vitest";
import type { RemiliaApiError } from "../../platform/auth/remilia-api";
import {
  FOLLOW_DISCOVERY_PROFILE_READS,
  FOLLOW_GRAPH_EDGE_LIMIT,
  FOLLOW_GRAPH_STATUS_TTL_MS,
  FOLLOW_GRAPH_STORAGE_KEY,
  RemiStatsFollowDiscoveryService,
  parseFollowGraph,
  type FollowGraph,
} from "./follow-discovery";
import type { ProfileSocialClient } from "./profile-social";

type Identifier = { type: "x_handle"; value: string };

function directoryFor(links: Record<string, string | string[]>) {
  return vi.fn(async (identifiers: Identifier[]) => ({
    ok: true as const,
    status: 200,
    data: {
      results: identifiers.flatMap(({ value }) => {
        const handles = links[value] === undefined ? [null] : [links[value]].flat();
        return handles.map((handle) => ({ query: { type: "x_handle" as const, value }, identity: handle ? { handle } : null }));
      }),
    },
  }));
}

function profileFor(friends: Record<string, boolean>) {
  return vi.fn(async (username: string) => ({
    ok: true as const,
    status: 200,
    data: {
      user: { username, displayName: username.toUpperCase(), pfpUrl: "/pfp.png" },
      achievementContext: {},
      viewerContext: { areFriends: friends[username] === true },
      isAuthenticated: true,
      isOwnProfile: false,
    },
  }));
}

function memoryStorage(initial?: unknown) {
  const data = new Map<string, unknown>(initial === undefined ? [] : [[FOLLOW_GRAPH_STORAGE_KEY, initial]]);
  return {
    data,
    get: vi.fn(async (key: string) => structuredClone(data.get(key))),
    set: vi.fn(async (key: string, value: unknown) => { data.set(key, structuredClone(value)); }),
    remove: vi.fn(async (key: string) => { data.delete(key); }),
  };
}

function setup(options: {
  links?: Record<string, string | string[]>;
  friends?: Record<string, boolean>;
  enabled?: boolean;
  account?: string;
  now?: () => number;
  client?: Partial<ProfileSocialClient>;
  initial?: unknown;
} = {}) {
  const api = {
    resolveDirectory: directoryFor(options.links ?? {}),
    getUserProfile: profileFor(options.friends ?? {}),
    ...options.client,
  } as unknown as ProfileSocialClient & { resolveDirectory: ReturnType<typeof vi.fn>; getUserProfile: ReturnType<typeof vi.fn> };
  const storage = memoryStorage(options.initial);
  const service = new RemiStatsFollowDiscoveryService(
    api, storage, async () => options.enabled ?? true, async () => options.account ?? "viewer", options.now ?? (() => 1_000),
  );
  return { api, storage, service, graph: () => storage.data.get(FOLLOW_GRAPH_STORAGE_KEY) as FollowGraph | undefined };
}

describe("RemiStats follow-graph friend discovery", () => {
  it("stores nothing and makes no request while the opt-in setting is off", async () => {
    const { api, storage, service } = setup({ enabled: false });
    await expect(service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }])).resolves.toEqual({ ok: false, observed: 0 });
    await expect(service.recommendations("me")).resolves.toMatchObject({ state: "disabled", recommendations: [] });
    expect(storage.set).not.toHaveBeenCalled();
    expect(api.resolveDirectory).not.toHaveBeenCalled();
  });

  it("keeps only visible follow state for exact handles, excluding the user", async () => {
    const { service, graph } = setup();
    await service.observe("@Me", [
      { xHandle: "Alice", following: true, followsYou: true },
      { xHandle: "me", following: true, followsYou: true },
      { xHandle: "not a handle", following: true, followsYou: false },
      { xHandle: "bob", following: false, followsYou: true },
    ]);
    expect(graph()).toMatchObject({ version: 1, xSelf: "me", edges: {
      alice: { following: true, followsYou: true, seenAt: 1_000 },
      bob: { following: false, followsYou: true, seenAt: 1_000 },
    } });
    expect(Object.keys(graph()!.edges)).toEqual(["alice", "bob"]);
    await service.observe("me", [{ xHandle: "alice", following: false, followsYou: false }]);
    expect(Object.keys(graph()!.edges)).toEqual(["bob"]);
  });

  it("starts a fresh graph when a different X account's lists are observed", async () => {
    const { service, graph } = setup();
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }]);
    await service.observe("other", [{ xHandle: "bob", following: true, followsYou: false }]);
    expect(graph()).toMatchObject({ xSelf: "other" });
    expect(Object.keys(graph()!.edges)).toEqual(["bob"]);
  });

  it("bounds stored edges to the newest sightings", async () => {
    let now = 0;
    const { service, graph } = setup({ now: () => now });
    for (let start = 0; start < FOLLOW_GRAPH_EDGE_LIMIT + 50; start += 50) {
      now += 1;
      await service.observe("me", Array.from({ length: 50 }, (_, index) => ({ xHandle: `u${start + index}`, following: true, followsYou: false })));
    }
    const edges = Object.keys(graph()!.edges);
    expect(edges).toHaveLength(FOLLOW_GRAPH_EDGE_LIMIT);
    expect(edges).not.toContain("u0");
    expect(edges).toContain(`u${FOLLOW_GRAPH_EDGE_LIMIT + 49}`);
  });

  it("ranks explainable non-friend suggestions through the documented directory and profile reads", async () => {
    const { api, service } = setup({
      links: { mutual: "mutualmi", follows: "followsmi", fan: "fanmi", friend: "pal", ambiguous: ["one", "two"], mine: "viewer" },
      friends: { pal: true },
    });
    await service.observe("me", [
      { xHandle: "fan", following: false, followsYou: true },
      { xHandle: "follows", following: true, followsYou: false },
      { xHandle: "mutual", following: true, followsYou: true },
      { xHandle: "friend", following: true, followsYou: true },
      { xHandle: "ambiguous", following: true, followsYou: true },
      { xHandle: "mine", following: true, followsYou: true },
      { xHandle: "nobody", following: true, followsYou: true },
    ]);
    const result = await service.recommendations("me");
    expect(result.state).toBe("ready");
    expect(result.recommendations.map((entry) => [entry.xHandle, entry.remiliaUsername, entry.reasons])).toEqual([
      ["mutual", "mutualmi", ["youFollow", "followsYou", "directoryLink"]],
      ["follows", "followsmi", ["youFollow", "directoryLink"]],
      ["fan", "fanmi", ["followsYou", "directoryLink"]],
    ]);
    expect(result.recommendations[0]).toMatchObject({ displayName: "MUTUALMI", avatarUrl: "https://www.remilia.net/pfp.png" });
    expect(result.stats).toEqual({ observed: 7, onRemiNet: 5, friends: 1, pending: 0 });
    expect(api.resolveDirectory).toHaveBeenCalledTimes(1);
    expect(api.getUserProfile).not.toHaveBeenCalledWith("viewer", expect.anything());
    for (const call of api.getUserProfile.mock.calls) expect(call[1]).toEqual({ authenticated: true });
  });

  it("caps directory batches and profile reads per refresh, then reuses cached links and states", async () => {
    const links = Object.fromEntries(Array.from({ length: 150 }, (_, index) => [`u${index}`, `r${index}`]));
    const { api, service } = setup({ links });
    for (let start = 0; start < 150; start += 50) {
      await service.observe("me", Array.from({ length: 50 }, (_, index) => ({ xHandle: `u${start + index}`, following: true, followsYou: false })));
    }
    const first = await service.recommendations("me");
    expect(api.resolveDirectory).toHaveBeenCalledTimes(2);
    expect(api.getUserProfile.mock.calls.length).toBeLessThanOrEqual(FOLLOW_DISCOVERY_PROFILE_READS);
    expect(first.recommendations).toHaveLength(5);
    expect(first.stats.pending).toBe(50);
    api.resolveDirectory.mockClear();
    api.getUserProfile.mockClear();
    const second = await service.recommendations("me");
    expect(api.resolveDirectory).toHaveBeenCalledTimes(1);
    expect(api.getUserProfile).not.toHaveBeenCalled();
    expect(second.recommendations).toEqual(first.recommendations);
  });

  it("re-reads friend state after its TTL and drops new friends from suggestions", async () => {
    let now = 1_000;
    const friends: Record<string, boolean> = {};
    const { service } = setup({ links: { alice: "alicemi" }, friends, now: () => now });
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }]);
    expect((await service.recommendations("me")).recommendations).toHaveLength(1);
    friends.alicemi = true;
    expect((await service.recommendations("me")).recommendations).toHaveLength(1);
    now += FOLLOW_GRAPH_STATUS_TTL_MS + 1;
    const result = await service.recommendations("me");
    expect(result).toMatchObject({ state: "empty", recommendations: [], stats: { friends: 1 } });
  });

  it("honors dismissals and reset deletes the stored graph", async () => {
    const { service, storage, graph } = setup({ links: { alice: "alicemi", bob: "bobmi" } });
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: true }, { xHandle: "bob", following: true, followsYou: false }]);
    await service.recommendations("me");
    await expect(service.dismiss("~AliceMi")).resolves.toEqual({ ok: true });
    expect(graph()!.dismissed).toEqual(["alicemi"]);
    expect((await service.recommendations("me")).recommendations.map((entry) => entry.remiliaUsername)).toEqual(["bobmi"]);
    await service.reset();
    expect(storage.remove).toHaveBeenCalledWith(FOLLOW_GRAPH_STORAGE_KEY);
    expect(graph()).toBeUndefined();
  });

  it("requires a connected Remilia account before any remote read", async () => {
    const { api, service } = setup({ account: "" });
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }]);
    await expect(service.recommendations("me")).resolves.toMatchObject({ state: "unauthenticated", stats: { observed: 1, pending: 1 } });
    expect(api.resolveDirectory).not.toHaveBeenCalled();
  });

  it("reports rate limits without losing the local graph", async () => {
    const error = { category: "rate_limit", code: "rate_limited", message: "x", status: 429 } as RemiliaApiError;
    const { service, graph } = setup({ client: { resolveDirectory: vi.fn().mockResolvedValue({ ok: false, error }) } });
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }]);
    await expect(service.recommendations("me")).resolves.toMatchObject({ state: "rateLimited", recommendations: [] });
    expect(Object.keys(graph()!.edges)).toEqual(["alice"]);
  });

  it("clears viewer-relative friend state and dismissals when the RemiNet account changes", async () => {
    let account = "viewer";
    const api = { resolveDirectory: directoryFor({ alice: "alicemi" }), getUserProfile: profileFor({}) } as unknown as ProfileSocialClient;
    const storage = memoryStorage();
    const service = new RemiStatsFollowDiscoveryService(api, storage, async () => true, async () => account, () => 1_000);
    await service.observe("me", [{ xHandle: "alice", following: true, followsYou: false }]);
    await service.recommendations("me");
    await service.dismiss("alicemi");
    account = "other";
    const result = await service.recommendations("me");
    expect(result.recommendations.map((entry) => entry.remiliaUsername)).toEqual(["alicemi"]);
    expect((storage.data.get(FOLLOW_GRAPH_STORAGE_KEY) as FollowGraph).account).toBe("other");
  });

  it("ignores malformed stored graphs", () => {
    expect(parseFollowGraph(null)).toBeNull();
    expect(parseFollowGraph({ version: 2, xSelf: "me" })).toBeNull();
    expect(parseFollowGraph({
      version: 1, xSelf: "me", account: "viewer",
      edges: { "bad handle": { following: true, followsYou: false, seenAt: 1 }, ok: { following: true, seenAt: 1 }, none: { seenAt: 1 } },
      statuses: { x: { state: "weird", checkedAt: 1 } },
      dismissed: ["~Good", 7],
    })).toEqual({
      version: 1, xSelf: "me", account: "viewer",
      edges: { ok: { following: true, followsYou: false, seenAt: 1 } }, links: {}, statuses: {}, dismissed: ["good"],
    });
  });
});

it("does not repopulate a graph disabled during a read", async () => {
  const options = { enabled: true };
  const { service, storage, graph } = setup(options);
  const read = (key: string) => structuredClone(storage.data.get(key));
  vi.spyOn(storage, "get").mockImplementation(async key => {
    options.enabled = false;
    return read(key);
  });
  await service.observe("me", [{ xHandle: "other", following: true, followsYou: false }]);
  expect(graph()).toBeUndefined();
});
