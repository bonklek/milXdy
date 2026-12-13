import { expect, it } from "vitest";
import { bufferedSpeech } from "./buffered-speech";
import { splitHighlightParts } from "./highlight-tokens";
import { createMediaTimeline } from "./media-timeline";
import { wordSpans } from "./reading-segments";

it.each([
  ["今日は晴れ。", [0, 2, 3]],
  ["你好世界", [0, 2]],
  ["ภาษาไทยดี", [0, 4, 7]],
] as const)("keeps highlights, provider marks and seeks aligned for %s", (text, indices) => {
  const marks = indices.map((charIndex, time) => ({ charIndex, time }));
  const timeline = createMediaTimeline(text, marks, Infinity)!;
  expect(timeline.synced).toBe(true);
  for (const mode of ["word", "smooth"] as const) {
    const parts = splitHighlightParts(text, mode);
    expect(parts.join("")).toBe(text);
    expect(parts.map((_, i) => parts.slice(0, i).join("").length)).toEqual(indices);
  }
  indices.forEach((index, i) => expect(timeline.at(i)?.charIndex).toBe(index));
  expect(timeline.forCharacter(text.length - 1)?.charIndex).toBe(indices.at(-1));
});

it("preserves social tokens, accents, currency, whitespace and emoji", () => {
  const text = "  @東京 $12.50 café 👩‍🚀 https://example.org/日本語\n";
  expect(wordSpans(text).map(s => text.slice(s.start, s.end))).toEqual(text.trim().split(" "));
  const smooth = splitHighlightParts(text, "smooth");
  expect(smooth.join("")).toBe(text);
  expect(smooth.map(token => token.trim()).filter(Boolean)).toEqual(text.trim().split(" "));
});

it("buffers whole sentences and retains exact offsets through grapheme-safe cuts", () => {
  const first = "Hello " + "word ".repeat(35) + "end.";
  const text = "  " + first + "\n" + first + "\n" + "今日は晴れ。".repeat(45) + "👩‍🚀".repeat(100);
  const chunks = bufferedSpeech(text, 17);
  expect(chunks[0]).toEqual({ text: first, offset: 19 });
  expect(chunks.map(c => c.text).join("").replaceAll("\n", "")).toBe(text.trim().replaceAll("\n", ""));
  for (const chunk of chunks) {
    expect(chunk.text.length).toBeLessThanOrEqual(280);
    expect(text.slice(chunk.offset - 17, chunk.offset - 17 + chunk.text.length)).toBe(chunk.text);
    if (chunk.text.includes("👩")) expect(chunk.text.replaceAll("👩‍🚀", "")).toBe("");
  }
});
