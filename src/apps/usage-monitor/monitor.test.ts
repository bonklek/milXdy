import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USAGE_SETTINGS, emptyState, emptyStats, type UsagePreset, type UsageSettings, type UsageState, type UsageStats } from "./model";
import { createUsageMonitor, type UsageNudge } from "./monitor";

const TICK = 5_000;

function harness(settings: Partial<UsageSettings> = {}) {
  let storedStats: UsageStats = emptyStats();
  let storedState: UsageState = emptyState();
  const nudges: UsageNudge[] = [];
  const presets: Array<UsagePreset | null> = [];
  let nudgeVisible = false;
  let foreground = true;
  const monitor = createUsageMonitor({
    now: () => Date.now(),
    isForeground: () => foreground,
    loadStats: async () => structuredClone(storedStats),
    loadState: async () => structuredClone(storedState),
    saveStats: async (stats) => { storedStats = structuredClone(stats); },
    saveState: async (state) => { storedState = structuredClone(state); },
    showNudge: (nudge) => { nudges.push(nudge); nudgeVisible = true; },
    hideNudge: () => { nudgeVisible = false; },
    applyPreset: (preset) => { presets.push(preset); },
    schedule: (callback, ms) => {
      const handle = setTimeout(callback, ms);
      return () => clearTimeout(handle);
    },
    tickMs: TICK,
    flushMs: 30_000,
  }, { ...DEFAULT_USAGE_SETTINGS, ...settings });
  return {
    monitor,
    nudges,
    presets,
    get nudgeVisible() { return nudgeVisible; },
    get storedStats() { return storedStats; },
    setForeground(value: boolean) { foreground = value; },
    /** Simulates continuous scrolling for the given duration. */
    async scrollFor(ms: number) {
      for (let elapsed = 0; elapsed < ms; elapsed += TICK) {
        monitor.noteActivity("scroll");
        await vi.advanceTimersByTimeAsync(TICK);
      }
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 22, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("usage monitor controller", () => {
  it("counts only foreground active time and records approximate scrolling", async () => {
    const h = harness({ sessionMinutes: 0, dailyMinutes: 0 });
    await h.monitor.start();
    await h.scrollFor(60_000);
    h.setForeground(false);
    await vi.advanceTimersByTimeAsync(60_000);
    const snapshot = h.monitor.snapshot();
    expect(snapshot.today.activeMs).toBe(60_000);
    expect(snapshot.today.scrollMs).toBe(60_000);
    expect(snapshot.today.sessions).toBe(1);
  });

  it("stops counting after the idle window without input", async () => {
    const h = harness({ sessionMinutes: 0, dailyMinutes: 0 });
    await h.monitor.start();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const { activeMs, scrollMs } = h.monitor.snapshot().today;
    expect(activeMs).toBe(90_000);
    expect(scrollMs).toBe(0);
  });

  it("nudges once when the session threshold is crossed and supports snooze reminders", async () => {
    const h = harness({ sessionMinutes: 1, dailyMinutes: 0 });
    await h.monitor.start();
    await h.scrollFor(60_000);
    expect(h.nudges).toEqual([{ kind: "session", minutes: 1 }]);
    expect(h.monitor.snapshot().today.thresholds).toHaveLength(1);

    h.monitor.snoozeNudge(2 * 60_000);
    expect(h.nudgeVisible).toBe(false);
    await h.scrollFor(60_000);
    expect(h.nudges).toHaveLength(1);
    await h.scrollFor(65_000);
    expect(h.nudges.at(-1)?.kind).toBe("reminder");

    h.monitor.dismissNudge();
    await h.scrollFor(5 * 60_000);
    expect(h.nudges).toHaveLength(2);
  });

  it("does not show nudges when paused for today or disabled", async () => {
    const h = harness({ sessionMinutes: 1, dailyMinutes: 0, nudges: false });
    await h.monitor.start();
    await h.scrollFor(2 * 60_000);
    expect(h.nudges).toHaveLength(0);
    expect(h.monitor.snapshot().today.thresholds).toHaveLength(1);

    const paused = harness({ sessionMinutes: 1, dailyMinutes: 2 });
    await paused.monitor.start();
    paused.monitor.pauseToday();
    await paused.scrollFor(3 * 60_000);
    expect(paused.nudges).toHaveLength(0);
    expect(paused.monitor.snapshot().pausedToday).toBe(true);
    await paused.monitor.stop();
  });

  it("applies the chosen preset after a threshold and restores it on request", async () => {
    const h = harness({ sessionMinutes: 1, dailyMinutes: 0, preset: "grayscale" });
    await h.monitor.start();
    await h.scrollFor(30_000);
    expect(h.presets).toEqual([]);
    await h.scrollFor(30_000);
    expect(h.presets).toEqual(["grayscale"]);
    expect(h.monitor.snapshot().activePreset).toBe("grayscale");

    h.monitor.restorePreset();
    expect(h.presets.at(-1)).toBeNull();
    await h.scrollFor(60_000);
    expect(h.presets.at(-1)).toBeNull();
  });

  it("reverts presets, hides nudges, clears timers, and persists on stop", async () => {
    const h = harness({ sessionMinutes: 1, dailyMinutes: 0, preset: "hideMedia" });
    await h.monitor.start();
    await h.scrollFor(60_000);
    expect(h.presets.at(-1)).toBe("hideMedia");
    expect(h.nudgeVisible).toBe(true);
    await h.monitor.stop();
    expect(h.presets.at(-1)).toBeNull();
    expect(h.nudgeVisible).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(Object.values(h.storedStats.days)[0]?.activeMs).toBe(60_000);
  });

  it("merges with stats written by another tab instead of overwriting them", async () => {
    const h = harness({ sessionMinutes: 0, dailyMinutes: 0 });
    await h.monitor.start();
    await h.scrollFor(10_000);
    const key = "2026-10-22";
    await h.monitor.flush();
    h.storedStats.days[key].activeMs += 120_000;
    await h.scrollFor(10_000);
    await h.monitor.flush();
    expect(h.storedStats.days[key].activeMs).toBe(140_000);
  });

  it("resets stats and threshold state", async () => {
    const h = harness({ sessionMinutes: 1, dailyMinutes: 0, preset: "calm" });
    await h.monitor.start();
    await h.scrollFor(60_000);
    await h.monitor.resetStats();
    expect(h.storedStats).toEqual(emptyStats());
    expect(h.monitor.snapshot().today.activeMs).toBe(0);
    expect(h.presets.at(-1)).toBeNull();
  });
});

it("cancels startup when disabled during storage reads", async () => {
  const { monitor } = harness();
  const start = monitor.start();
  await monitor.stop();
  await start;
  expect(vi.getTimerCount()).toBe(0);
});
