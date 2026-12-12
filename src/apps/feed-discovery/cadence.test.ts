import { describe, expect, it } from "vitest";
import {
  MIN_DEFER_AFTER_CHANGE,
  MIN_GAP,
  MIN_INSERT_INTERVAL_MS,
  createCadenceTracker,
  drawGap,
  normalizeHistory,
  recordDismissed,
  recordShown,
  wasRecentlyShown,
  RECENT_WINDOW_MS,
} from "./cadence";
import { cadenceLabel, normalizeCadence, normalizeSettings } from "./settings";

function seeded(seed = 7): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Simulate a long session: count posts, insert whenever due, advancing time per post. */
function simulate(mean: number, posts: number, random = seeded()): number[] {
  const tracker = createCadenceTracker({ sinceLast: 0, nextGap: drawGap(mean, random), lastInsertAt: 0 }, mean, random);
  const gaps: number[] = [];
  let lastInsertPost = 0;
  for (let index = 1; index <= posts; index += 1) {
    tracker.countPost(`post-${index}`);
    const now = MIN_INSERT_INTERVAL_MS + index * 5000;
    if (tracker.isDue(now)) {
      gaps.push(index - lastInsertPost);
      lastInsertPost = index;
      tracker.recordInsert(now);
    }
  }
  return gaps;
}

describe("discovery cadence", () => {
  it("averages about one insert per 50 real posts at the default setting", () => {
    const gaps = simulate(50, 50_000);
    const average = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    expect(average).toBeGreaterThan(47);
    expect(average).toBeLessThan(53);
  });

  it("randomizes spacing instead of inserting after every exact Nth post", () => {
    const gaps = simulate(50, 5_000);
    expect(new Set(gaps).size).toBeGreaterThan(10);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(30);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(70);
  });

  it("measurably changes the cadence when the dial changes", () => {
    const dense = simulate(25, 20_000).length;
    const sparse = simulate(150, 20_000).length;
    expect(dense).toBeGreaterThan(sparse * 4);
  });

  it("clamps stored cadence to the documented guardrails", () => {
    expect(normalizeCadence(1)).toBe(25);
    expect(normalizeCadence(10_000)).toBe(150);
    expect(normalizeCadence("nope")).toBe(50);
    expect(drawGap(25, () => 0)).toBeGreaterThanOrEqual(MIN_GAP);
    expect(cadenceLabel(50)).toBe("About once every 50 posts");
  });

  it("counts each real post once, even when X re-renders it", () => {
    const tracker = createCadenceTracker({ sinceLast: 0, nextGap: 10, lastInsertAt: 0 }, 50);
    expect(tracker.countPost("1")).toBe(true);
    expect(tracker.countPost("1")).toBe(false);
    expect(tracker.countPost("")).toBe(false);
    expect(tracker.state().sinceLast).toBe(1);
  });

  it("enforces a minimum time between inserts so fast scrolling cannot cluster them", () => {
    const tracker = createCadenceTracker({ sinceLast: 100, nextGap: 10, lastInsertAt: 1_000_000 }, 25);
    expect(tracker.isDue(1_000_000 + MIN_INSERT_INTERVAL_MS - 1)).toBe(false);
    expect(tracker.isDue(1_000_000 + MIN_INSERT_INTERVAL_MS)).toBe(true);
  });

  it("does not backfill inserts after the dial changes", () => {
    const tracker = createCadenceTracker({ sinceLast: 120, nextGap: 140, lastInsertAt: 0 }, 150, () => 0);
    tracker.setMean(25);
    expect(tracker.state().nextGap).toBeGreaterThanOrEqual(120 + MIN_DEFER_AFTER_CHANGE);
    expect(tracker.isDue(MIN_INSERT_INTERVAL_MS)).toBe(false);
  });

  it("restores cadence progress after reload so inserts do not cluster", () => {
    const history = normalizeHistory({ cadence: { sinceLast: 12, nextGap: 48, lastInsertAt: 5_000 } }, 50, 10_000);
    expect(history.cadence).toEqual({ sinceLast: 12, nextGap: 48, lastInsertAt: 5_000 });
    const garbage = normalizeHistory({ cadence: { sinceLast: -1, nextGap: "x", lastInsertAt: 99_999 }, shown: "nope" }, 50, 10_000, () => 0.5);
    expect(garbage.cadence).toEqual({ sinceLast: 0, nextGap: 50, lastInsertAt: 10_000 });
    expect(garbage.shown).toEqual([]);
  });

  it("bounds shown and dismissed history and expires the recent window", () => {
    let history = normalizeHistory(null, 50, 0);
    for (let index = 0; index < 100; index += 1) history = recordShown(history, `wiki:${index}`, index);
    expect(history.shown).toHaveLength(60);
    expect(wasRecentlyShown(history, "wiki:99", 100)).toBe(true);
    expect(wasRecentlyShown(history, "wiki:99", 99 + RECENT_WINDOW_MS)).toBe(false);
    for (let index = 0; index < 250; index += 1) history = recordDismissed(history, `arcade:${index}`);
    expect(history.dismissed).toHaveLength(200);
    expect(recordDismissed(history, "arcade:249")).toBe(history);
  });

  it("keeps the feature off and network sources opt-in by default", () => {
    const settings = normalizeSettings({});
    expect(settings.enabled).toBe(false);
    expect(settings.cadence).toBe(50);
    expect(settings.sources).toEqual({ wiki: true, arcade: true, reminet: false });
  });
});
