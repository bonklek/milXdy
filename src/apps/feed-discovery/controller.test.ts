import { afterEach, describe, expect, it, vi } from "vitest";
import type { DiscoveryHistory } from "./cadence";
import type { SourceCache } from "./source-cache";
import type { DiscoveryItem } from "./sources";

type FakeInsert = {
  item: DiscoveryItem;
  handlers: { onDismiss: (item: DiscoveryItem) => void; onHideSource: (item: DiscoveryItem) => void };
  dataset: { anchor: string };
  parentElement: FakeCell | null;
  remove: () => void;
};
type FakeCell = { children: FakeInsert[]; append: (insert: FakeInsert) => void; querySelector: (selector: string) => unknown };

vi.mock("./view", () => ({
  INSERT_ATTRIBUTE: "data-milxdy-discovery",
  createDiscoveryInsert: (item: DiscoveryItem, anchor: string, handlers: FakeInsert["handlers"]) => {
    const insert: FakeInsert = {
      item,
      handlers,
      dataset: { anchor },
      parentElement: null,
      remove() {
        if (insert.parentElement) insert.parentElement.children = insert.parentElement.children.filter((child) => child !== insert);
        insert.parentElement = null;
      },
    };
    return insert;
  },
}));

import { createDiscoveryController } from "./controller";

function fakeCell(): FakeCell {
  const cell: FakeCell = {
    children: [],
    append(insert) {
      insert.parentElement?.children.splice(insert.parentElement.children.indexOf(insert), 1);
      cell.children.push(insert);
      insert.parentElement = cell;
    },
    querySelector: (selector) => (selector.startsWith(":scope") ? cell.children[0] ?? null : { focus: vi.fn() }),
  };
  return cell;
}

function post(id: number, options: { promoted?: boolean; bottom?: number; cell?: FakeCell } = {}) {
  const cell = options.cell ?? fakeCell();
  const element = {
    matches: () => true,
    parentElement: { closest: () => null },
    closest: (selector: string) => (selector.includes("placementTracking") ? null : cell),
    querySelector: () => null,
    querySelectorAll: () => (options.promoted ? [{ textContent: "Ad" }] : []),
    getBoundingClientRect: () => ({ bottom: options.bottom ?? 400 }),
  };
  return { cell, surface: { kind: "tweet", element: element as unknown as HTMLElement, statusUrl: `https://x.com/a/status/${id}` } };
}

function item(id: string, sourceId: DiscoveryItem["sourceId"] = "wiki"): DiscoveryItem {
  return { id, sourceId, sourceLabel: sourceId, title: id, body: "", freshAt: 0, expiresAt: Number.MAX_SAFE_INTEGER };
}

function setup(options: { nextGap?: number; items?: DiscoveryItem[]; pathname?: string } = {}) {
  const items = options.items ?? [item("wiki:a"), item("wiki:b"), item("arcade:a", "arcade")];
  const cache: SourceCache = {
    warm: vi.fn(),
    pick: vi.fn((enabled, eligible) => items.find((candidate) => enabled.includes(candidate.sourceId) && eligible(candidate)) ?? null),
    abortAll: vi.fn(),
    diagnostics: () => ({}),
  };
  const saved: DiscoveryHistory[] = [];
  const hideSource = vi.fn();
  let now = 1_000_000;
  const history: DiscoveryHistory = { cadence: { sinceLast: 0, nextGap: options.nextGap ?? 3, lastInsertAt: 0 }, shown: [], dismissed: [] };
  const controller = createDiscoveryController({
    settings: { enabled: true, cadence: 50, sources: { wiki: true, arcade: true, reminet: false } },
    history,
    cache,
    now: () => now,
    random: () => 0.5,
    pathname: () => options.pathname ?? "/home",
    saveHistory: (next) => saved.push(next),
    hideSource,
  });
  return { controller, cache, saved, hideSource, advance: (ms: number) => { now += ms; } };
}

afterEach(() => vi.unstubAllGlobals());

describe("discovery insert controller", () => {
  it("only acts on feed routes", () => {
    const { controller, cache } = setup({ pathname: "/milady/status/1", nextGap: 1 });
    const { cell, surface } = post(1);
    controller.handleSurface(surface);
    expect(cell.children).toHaveLength(0);
    expect(cache.pick).not.toHaveBeenCalled();
  });

  it("inserts after the due real post, skipping ads, and records history", () => {
    const { controller, saved } = setup({ nextGap: 3 });
    const posts = [post(1), post(2, { promoted: true }), post(3), post(4)];
    for (const { surface } of posts) controller.handleSurface(surface);
    expect(posts.map(({ cell }) => cell.children.length)).toEqual([0, 0, 0, 1]);
    expect(posts[3].cell.children[0].item.id).toBe("wiki:a");
    const last = saved.at(-1)!;
    expect(last.shown.map((entry) => entry.id)).toEqual(["wiki:a"]);
    expect(last.cadence.sinceLast).toBe(0);
    expect(controller.diagnostics()).toMatchObject({ countedPosts: 3, placements: 1, decisions: { promotedSkipped: 1, "inserted:wiki": 1 } });
  });

  it("does not insert above the viewport", () => {
    const { controller } = setup({ nextGap: 1 });
    const above = post(1, { bottom: -10 });
    controller.handleSurface(above.surface);
    expect(above.cell.children).toHaveLength(0);
    const visible = post(2);
    controller.handleSurface(visible.surface);
    expect(visible.cell.children).toHaveLength(1);
  });

  it("reattaches the same insert after virtualization instead of adding a new one", () => {
    const { controller, cache } = setup({ nextGap: 1 });
    const first = post(1);
    controller.handleSurface(first.surface);
    const insert = first.cell.children[0];
    insert.remove();
    const remounted = post(1);
    controller.handleSurface(remounted.surface);
    expect(remounted.cell.children).toEqual([insert]);
    expect(cache.pick).toHaveBeenCalledTimes(1);
    expect(controller.diagnostics()).toMatchObject({ countedPosts: 1, placements: 1 });
  });

  it("does not cluster: a second insert waits for the gap and the time guardrail", () => {
    const { controller, advance } = setup({ nextGap: 1 });
    controller.handleSurface(post(1).surface);
    const cells = Array.from({ length: 80 }, (_, index) => post(index + 2));
    for (const { surface } of cells) controller.handleSurface(surface);
    expect(cells.filter(({ cell }) => cell.children.length > 0)).toHaveLength(0);
    advance(60_000);
    const later = post(200);
    controller.handleSurface(later.surface);
    expect(later.cell.children).toHaveLength(1);
  });

  it("removes a recycled cell's insert that belongs to another post", () => {
    const { controller } = setup({ nextGap: 1 });
    const shared = fakeCell();
    controller.handleSurface(post(1, { cell: shared }).surface);
    expect(shared.children).toHaveLength(1);
    controller.handleSurface(post(2, { cell: shared }).surface);
    expect(shared.children).toHaveLength(0);
  });

  it("dismisses permanently and hides a whole source on request", () => {
    const { controller, saved, hideSource, advance } = setup({ nextGap: 1 });
    const first = post(1);
    controller.handleSurface(first.surface);
    const insert = first.cell.children[0];
    insert.handlers.onDismiss(insert.item);
    expect(first.cell.children).toHaveLength(0);
    expect(saved.at(-1)!.dismissed).toEqual(["wiki:a"]);
    controller.handleSurface(post(1).surface);
    advance(60_000);
    for (let index = 2; index < 80 && !hideSource.mock.calls.length; index += 1) {
      const next = post(index);
      controller.handleSurface(next.surface);
      const placed = next.cell.children[0];
      if (!placed) continue;
      expect(placed.item.id).not.toBe("wiki:a");
      placed.handlers.onHideSource(placed.item);
      expect(next.cell.children).toHaveLength(0);
    }
    expect(hideSource).toHaveBeenCalledWith("wiki");
  });

  it("removes inserts from sources that are switched off and everything on teardown", () => {
    vi.stubGlobal("document", { querySelectorAll: () => [] });
    const { controller } = setup({ nextGap: 1 });
    const first = post(1);
    controller.handleSurface(first.surface);
    controller.updateSettings({ enabled: true, cadence: 100, sources: { wiki: false, arcade: true, reminet: false } });
    expect(first.cell.children).toHaveLength(0);
    controller.removeAll();
    expect(controller.diagnostics()).toMatchObject({ placements: 0, cadence: 100, sources: ["arcade"] });
  });
});

it("delivers the default cadence through the real bundled adapters without repeating cards", async () => {
  const { createSourceCache } = await import("./source-cache");
  const { createWikiSource, createArcadeSource } = await import("./sources");
  let now = Date.now();
  const cache = createSourceCache([createWikiSource(), createArcadeSource()], { now: () => now });
  const controller = createDiscoveryController({
    settings: { enabled: true, cadence: 50, sources: { wiki: true, arcade: true, reminet: false } },
    history: { cadence: { sinceLast: 0, nextGap: 50, lastInsertAt: 0 }, shown: [], dismissed: [] },
    cache, now: () => now, random: () => 0.5, pathname: () => "/home", saveHistory() {}, hideSource() {},
  });
  controller.warm();
  await vi.waitFor(() => expect(cache.pick(["wiki"], () => true)).toBeTruthy());
  const ids = new Set<string>();
  for (let n = 1; n <= 1000; n++) {
    const { cell, surface } = post(n);
    now += 1100;
    controller.handleSurface(surface);
    controller.handleSurface(surface);
    expect(cell.children.length).toBe(n % 50 === 0 ? 1 : 0);
    if (cell.children.length) ids.add(cell.children[0].item.id);
  }
  expect(ids.size).toBe(20);
});

it("clears a previous card before reattaching a different anchor in a recycled cell", () => {
  const { controller, advance } = setup({ nextGap: 1 });
  const first = post(1);
  controller.handleSurface(first.surface);
  advance(60_000);
  for (let index = 2; index <= 51; index++) controller.handleSurface(post(index).surface);
  controller.handleSurface(post(51, { cell: first.cell }).surface);
  expect(first.cell.children.map(child => child.dataset.anchor)).toEqual(["51"]);
  controller.handleSurface(post(51, { cell: first.cell, promoted: true }).surface);
  expect(first.cell.children).toHaveLength(0);
});
