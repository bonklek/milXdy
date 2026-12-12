import { describe, expect, it, vi } from "vitest";
import { createSourceCache } from "./source-cache";
import {
  DiscoverySourceError,
  createArcadeSource,
  createRemiNetSource,
  createWikiSource,
  remiNetStatsSummary,
  type DiscoveryItem,
  type DiscoverySourceAdapter,
} from "./sources";
import { relativeFreshness, themeForBackground } from "./view";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeSource(id: DiscoverySourceAdapter["id"], load: DiscoverySourceAdapter["load"], ttlMs = 1000): DiscoverySourceAdapter {
  return { id, label: id, network: id === "reminet", ttlMs, load };
}

function item(id: string, sourceId: DiscoveryItem["sourceId"] = "wiki", expiresAt = 10_000): DiscoveryItem {
  return { id, sourceId, sourceLabel: sourceId, title: id, body: "", freshAt: 0, expiresAt };
}

describe("discovery source adapters", () => {
  it("normalizes bundled wiki concepts into stable, deduplicated items", async () => {
    const source = createWikiSource([
      { title: "Milady Maker", url: "https://wiki.remilia.org/Milady_Maker" },
      { title: "Milady Maker", url: "https://wiki.remilia.org/Milady_Maker#Art" },
      { title: "Elsewhere", url: "https://example.com/page" },
      { title: 3, url: "https://wiki.remilia.org/Bad" },
    ]);
    const items = await source.load({ signal: new AbortController().signal, now: 100 });
    expect(source.network).toBe(false);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "wiki:milady maker",
      sourceLabel: "Remilia Wiki",
      action: { kind: "link", url: "https://wiki.remilia.org/Milady_Maker" },
      freshAt: 100,
    });
    expect(items[0].expiresAt).toBeGreaterThan(100);
  });

  it("ships the bundled wiki and arcade sources without network access", async () => {
    const signal = new AbortController().signal;
    expect((await createWikiSource().load({ signal, now: 0 })).length).toBeGreaterThan(10);
    const arcade = await createArcadeSource().load({ signal, now: 0 });
    expect(arcade.length).toBeGreaterThan(0);
    expect(arcade.every((entry) => entry.action === undefined && entry.body.includes("side rail"))).toBe(true);
  });

  it("reads only the declared RemiNet stats operation and maps failures to codes", async () => {
    const readStats = vi.fn(async () => ({ ok: true as const, data: { handle: "remilia", aggregate_scores: { total: 1234.4 }, stats: { ethereum: { cult_tier: "fixture" } } } }));
    const items = await createRemiNetSource(readStats).load({ signal: new AbortController().signal, now: 5 });
    expect(readStats).toHaveBeenCalledTimes(1);
    expect(items[0]).toMatchObject({ id: "reminet:score:1234", title: "Your RemiNet score: 1,234", body: "Signed in as remilia · fixture." });
    await expect(createRemiNetSource(null).load({ signal: new AbortController().signal, now: 0 })).rejects.toMatchObject({ code: "unavailable" });
    await expect(createRemiNetSource(async () => ({ ok: false, error: { code: "x", status: 401 } })).load({ signal: new AbortController().signal, now: 0 }))
      .rejects.toMatchObject({ code: "unauthenticated" });
    await expect(createRemiNetSource(async () => ({ ok: true, data: { handle: 4 } })).load({ signal: new AbortController().signal, now: 0 }))
      .rejects.toMatchObject({ code: "malformed" });
    expect(remiNetStatsSummary(null)).toBeNull();
  });
});

describe("discovery source cache", () => {
  it("loads only enabled sources and reuses results within the TTL", async () => {
    let now = 0;
    const wiki = vi.fn(async () => [item("wiki:a")]);
    const reminet = vi.fn(async () => [item("reminet:a", "reminet")]);
    const cache = createSourceCache([fakeSource("wiki", wiki), fakeSource("reminet", reminet)], { now: () => now });
    cache.warm(["wiki"]);
    await flush();
    cache.warm(["wiki"]);
    now = 500;
    cache.warm(["wiki"]);
    expect(wiki).toHaveBeenCalledTimes(1);
    expect(reminet).not.toHaveBeenCalled();
    now = 1500;
    cache.warm(["wiki"]);
    expect(wiki).toHaveBeenCalledTimes(2);
  });

  it("backs off after failures, including rate limits, without throwing", async () => {
    let now = 0;
    const load = vi.fn(async () => { throw new DiscoverySourceError("rate-limited"); });
    const cache = createSourceCache([fakeSource("reminet", load)], { now: () => now });
    cache.warm(["reminet"]);
    await flush();
    now = 10 * 60 * 1000;
    cache.warm(["reminet"]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.diagnostics().reminet).toMatchObject({ failures: 1, lastFailure: "rate-limited", network: true, items: 0 });
    expect(cache.pick(["reminet"], () => true)).toBeNull();
  });

  it("ignores results from loads cancelled by navigation or teardown", async () => {
    let resolve!: (items: DiscoveryItem[]) => void;
    const cache = createSourceCache([fakeSource("wiki", () => new Promise((next) => { resolve = next; }))], { now: () => 0 });
    cache.warm(["wiki"]);
    cache.abortAll();
    resolve([item("wiki:late")]);
    await flush();
    expect(cache.pick(["wiki"], () => true)).toBeNull();
  });

  it("picks only unexpired, eligible items from enabled sources", async () => {
    const cache = createSourceCache([
      fakeSource("wiki", async () => [item("wiki:old", "wiki", 5), item("wiki:dismissed"), item("wiki:ok")]),
      fakeSource("arcade", async () => [item("arcade:a", "arcade")]),
    ], { now: () => 10, random: () => 0 });
    cache.warm(["wiki", "arcade"]);
    await flush();
    expect(cache.pick(["wiki"], (candidate) => candidate.id !== "wiki:dismissed")?.id).toBe("wiki:ok");
    expect(cache.pick([], () => true)).toBeNull();
  });
});

describe("discovery presentation helpers", () => {
  it("formats freshness and follows X light and dark backgrounds", () => {
    expect(relativeFreshness(0, 30_000)).toBe("now");
    expect(relativeFreshness(0, 5 * 60_000)).toBe("5m");
    expect(relativeFreshness(0, 3 * 3_600_000)).toBe("3h");
    expect(relativeFreshness(0, 2 * 86_400_000)).toBe("2d");
    expect(themeForBackground("rgb(255, 255, 255)")).toBe("light");
    expect(themeForBackground("rgb(21, 32, 43)")).toBe("dark");
    expect(themeForBackground("rgb(0, 0, 0)")).toBe("dark");
    expect(themeForBackground("transparent")).toBe("light");
  });
});
