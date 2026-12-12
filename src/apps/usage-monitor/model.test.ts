import { describe, expect, it } from "vitest";
import {
  USAGE_DAILY_MINUTES_KEY,
  USAGE_PRESET_KEY,
  USAGE_SESSION_MINUTES_KEY,
  dayKey,
  mergeStats,
  normalizeSettings,
  normalizeStats,
  pruneStats,
  recentDays,
} from "./model";

const NOON = new Date(2026, 9, 22, 12, 0, 0).getTime();

describe("usage monitor model", () => {
  it("normalizes thresholds and rejects unknown presets", () => {
    expect(normalizeSettings({})).toEqual({ sessionMinutes: 45, dailyMinutes: 120, nudges: true, preset: "none" });
    expect(normalizeSettings({
      [USAGE_SESSION_MINUTES_KEY]: -5,
      [USAGE_DAILY_MINUTES_KEY]: 99999,
      [USAGE_PRESET_KEY]: "lockout",
    })).toMatchObject({ sessionMinutes: 0, dailyMinutes: 1440, preset: "none" });
  });

  it("keeps only documented numeric fields from stored stats", () => {
    const stats = normalizeStats({
      days: {
        "2026-10-22": { activeMs: 1000, scrollMs: "x", sessions: 2, handle: "@someone", thresholds: [{ kind: "session", at: 5, text: "post" }, { kind: "other", at: 1 }] },
        "https://x.com/home": { activeMs: 1 },
      },
    });
    expect(stats).toEqual({
      version: 1,
      days: { "2026-10-22": { activeMs: 1000, scrollMs: 0, sessions: 2, thresholds: [{ kind: "session", at: 5 }] } },
    });
  });

  it("merges deltas and prunes outside the retention window", () => {
    const base = normalizeStats({ days: { [dayKey(NOON)]: { activeMs: 1000, sessions: 1 }, "2020-01-01": { activeMs: 5 } } });
    const delta = normalizeStats({ days: { [dayKey(NOON)]: { activeMs: 500, scrollMs: 200 } } });
    const merged = pruneStats(mergeStats(base, delta), NOON);
    expect(Object.keys(merged.days)).toEqual([dayKey(NOON)]);
    expect(merged.days[dayKey(NOON)]).toMatchObject({ activeMs: 1500, scrollMs: 200, sessions: 1 });
    expect(recentDays(merged, NOON)).toHaveLength(7);
    expect(recentDays(merged, NOON)[0]).toMatchObject({ day: "2026-10-22", activeMs: 1500 });
  });
});
