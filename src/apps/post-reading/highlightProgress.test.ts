import { describe, expect, it } from "vitest";
import { HighlightProgressClock, type HighlightProgressState } from "./highlightProgress";

const stateAt = (charIndex: number | null): HighlightProgressState => ({
  status: "speaking",
  chunkIndex: 0,
  chunkStart: 0,
  charIndex,
  hasSyncedBoundaries: true,
});

describe("HighlightProgressClock", () => {
  it("waits through author narration and maps a quoted title boundary to its first word", () => {
    const clock = new HighlightProgressClock();
    const text = 'River Notes said "The morning ferry"';
    const first = text.indexOf("The");
    const resolve = (index: number | null, now: number) =>
      clock.resolveIndex({ ...stateAt(index), text }, now, 30, text.length, first);
    expect(resolve(null, 0)).toBeNull();
    expect(resolve(null, 1200)).toBeNull();
    expect(resolve(0, 1300)).toBe(0);
    expect(resolve(0, 2100)).toBe(0);
    expect(resolve(first - 1, 2200)).toBe(first);
    expect(resolve(first + 4, 2300)).toBe(first + 4);
  });

  it("reanchors on the first native word even when priming already set offset zero", () => {
    const clock = new HighlightProgressClock();
    const primed = { ...stateAt(0), hasSyncedBoundaries: false };
    clock.observe(primed, 0);
    expect(clock.resolveIndex(primed, 3500, 15, 100, 18)).toBe(0);
    expect(clock.resolveIndex(stateAt(0), 3600, 15, 100, 18)).toBe(0);
    expect(clock.resolveIndex(stateAt(6), 3800, 15, 100, 18)).toBe(6);
  });

  it("falls back to estimation when author narration never emits boundaries", () => {
    const clock = new HighlightProgressClock();
    const state = { ...stateAt(null), hasSyncedBoundaries: false };
    clock.observe(state, 0);
    expect(clock.resolveIndex(state, 2500, 10, 100, 18)).toBe(25);
  });

  it("keeps fresh native boundaries authoritative", () => {
    const clock = new HighlightProgressClock();
    clock.observe(stateAt(12), 100);
    expect(clock.resolveIndex(stateAt(12), 400, 10, 200)).toBe(12);
  });

  it("never synthesizes progress or ticks when a synchronized boundary stalls", () => {
    const clock = new HighlightProgressClock();
    clock.observe(stateAt(0), 100);
    expect(clock.resolveIndex(stateAt(0), 6_000, 10, 200)).toBe(59);
    expect(clock.nextUpdateDelay(stateAt(0), 6_000)).toBe(90);
  });

  it("returns immediately to a resumed native boundary", () => {
    const clock = new HighlightProgressClock();
    clock.observe(stateAt(0), 100);
    expect(clock.resolveIndex(stateAt(0), 600, 10, 200)).toBe(5);
    clock.observe(stateAt(18), 650);
    expect(clock.resolveIndex(stateAt(18), 700, 10, 200)).toBe(18);
  });

  it("does not advance while paused", () => {
    const clock = new HighlightProgressClock();
    clock.observe(stateAt(null), 100);
    expect(clock.resolveIndex(stateAt(null), 600, 10, 200)).toBe(5);
    const paused = { ...stateAt(null), status: "paused" };
    clock.observe(paused, 600);
    expect(clock.resolveIndex(paused, 2_000, 10, 200)).toBe(5);
  });

  it("keeps estimated ticks exclusively for voices without synchronized boundaries", () => {
    const clock = new HighlightProgressClock();
    const unsynced = { ...stateAt(null), hasSyncedBoundaries: false };
    clock.observe(unsynced, 100);
    expect(clock.resolveIndex(unsynced, 300, 10, 200)).toBeNull();
    expect(clock.resolveIndex(unsynced, 600, 10, 200)).toBe(5);
    expect(clock.nextUpdateDelay(unsynced, 600)).toBe(90);
  });
});
