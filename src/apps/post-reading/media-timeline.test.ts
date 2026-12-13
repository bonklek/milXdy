import { expect, it } from "vitest";
import { createMediaTimeline } from "./media-timeline";
import { HighlightProgressClock } from "./highlightProgress";

it("holds Samantha's first word through the measured 753 ms pause", () => {
  const text = "Start. Internationalization,";
  const timeline = createMediaTimeline(text, [
    { charIndex: 7, elapsedTime: 0.75328798 }, { charIndex: 0, time: 0, endTime: 0.36 },
  ], 2.22)!;
  const clock = new HighlightProgressClock();
  const state = { status: "speaking", chunkStart: 0, chunkIndex: 1, text, charIndex: 0, hasSyncedBoundaries: true, mediaTimed: true };
  expect(timeline.synced).toBe(true);
  expect(timeline.at(0.51)?.endTime).toBe(0.36);
  for (const t of [0, 420, 510, 690, 753]) {
    expect(timeline.at(t / 1000)?.charIndex).toBe(0);
    expect(clock.resolveIndex(state, t, 13, text.length)).toBe(0);
  }
  expect(timeline.at(0.754)?.charIndex).toBe(7);
  expect(clock.nextUpdateDelay(state, 5000)).toBeNull();
  expect(clock.resolveIndex({ ...state, charIndex: null }, 5000, 13, text.length)).toBeNull();
});

it("groups reordered currency, individual characters and UTF-16 emoji into source words", () => {
  const t = createMediaTimeline("🧭 $12.50 go", [
    { charIndex: 0, charLength: 2, time: 0.2 },
    { charIndex: 4, charLength: 2, time: 1 },
    { charIndex: 3, charLength: 1, time: 1.4 },
    { charIndex: 7, charLength: 2, time: 1.8, endTime: 2.2 },
    { charIndex: 10, time: 2.5 }, { charIndex: 11, time: 2.6 },
  ], 3)!;
  expect(t.synced).toBe(true);
  expect(t.at(0.1)).toBeUndefined();
  expect(t.at(1.9)).toEqual({ charIndex: 3, charLength: 6, elapsedTime: 1, endTime: 2.2 });
  expect(t.forCharacter(6)).toBe(t.at(1));
  expect(t.at(2.5)?.charIndex).toBe(10);
  expect(t.forCharacter(12)).toBeUndefined();
});

it.each([[], [0], [0, 1], [0, 3.5], [0, 8], [0, -2], [3, 0]])
("rejects sparse, split surrogate, fractional, out-of-bounds or reversed spans %j", (...input) => {
  const marks = input.map((item, i) => typeof item === "number" ? { charIndex: item, time: i } : item);
  expect(createMediaTimeline("🧭 next", marks, 2)?.synced).toBe(false);
});

it("does not trust non-finite timestamps, ties or markers beyond the recording", () => {
  for (const time of [NaN, Infinity, 0, 2, 3]) {
    expect(createMediaTimeline("one two", [{ charIndex: 0, time: 0 }, { charIndex: 4, time }], 2)?.synced).toBe(false);
  }
  expect(createMediaTimeline("one", [], Infinity)).toBeNull();
});

it.each([["utf8", 7, 4], ["codepoint", 3, 1], ["utf16", 4, 2]] as const)(
  "maps %s offsets after an emoji and accented character", (offsetUnit, next, emojiLength) => {
    const t = createMediaTimeline("🧭é go", [
      { charIndex: 0, charLength: emojiLength, offsetUnit, time: 0 },
      { charIndex: next, charLength: 2, offsetUnit, time: 1 },
    ], 2)!;
    expect(t.synced).toBe(true);
    expect(t.at(1)?.charIndex).toBe(4);
  },
);

it("rejects byte offsets inside a UTF-8 sequence and a lone sentence marker", () => {
  const invalid = [{ charIndex: 0, charLength: 2, offsetUnit: "utf8", time: 0 }, { charIndex: 3, time: 1 }];
  expect(createMediaTimeline("🧭 go", invalid, 2)?.synced).toBe(false);
  expect(createMediaTimeline("🧭 go", [{ charIndex: 0, charLength: 5, time: 0 }], 2)?.synced).toBe(false);
});

it("aligns translated byte, tick, character and named speech marks to identical tokens", () => {
  const text = "Café 🧭 go";
  const fixtures = [
    [[0, 5, 0], [6, 10, 520], [11, 13, 890]].map(([start, end, ms]) =>
      ({ charIndex: start, charLength: end - start, time: ms / 1000, offsetUnit: "utf8" })),
    [[0, 4, 0], [5, 2, 5200000], [8, 2, 8900000]].map(([charIndex, charLength, ticks]) =>
      ({ charIndex, charLength, elapsedTime: ticks / 1e7 })),
    Array.from(text, (_, charIndex) => ({ charIndex, time: charIndex / 10, offsetUnit: "codepoint" })),
    [0, 5, 8].map((charIndex, i) => ({ charIndex, time: [0, 0.52, 0.89][i] })),
  ];
  for (const marks of fixtures) {
    const timeline = createMediaTimeline(text, marks, 1.4)!;
    expect(timeline.synced).toBe(true);
    expect([0, 0.52, 0.89].map(time => timeline.at(time)?.charIndex)).toEqual([0, 5, 8]);
  }
});
