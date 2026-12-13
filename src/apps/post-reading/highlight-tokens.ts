import type { HighlightTokenMode } from "./highlightEngine";

export function createHighlightToken(
  text: string,
  mode: HighlightTokenMode,
  index: number,
  start: number,
  useReadableLength: boolean,
): HTMLElement {
  const span = document.createElement("span");
  if (mode === "word") {
    span.dataset.postReadingWord = "true";
  } else {
    span.dataset.postReadingSmoothWord = "true";
    span.dataset.postReadingTokenKind = /^\s+$/.test(text) ? "space" : "word";
    if (useReadableLength) span.dataset.postReadingReadableLength = String(readableTokenLength(text));
  }
  span.dataset.postReadingWordIndex = String(index);
  span.dataset.postReadingStart = String(start);
  span.dataset.postReadingLength = String(text.length);
  span.textContent = text;
  return span;
}

export { splitHighlightParts, splitSmoothParts } from "./reading-segments";

function readableTokenLength(value: string): number {
  const match = value.match(/[\s\u00a0]+$/);
  return Math.max(1, value.length - (match?.[0].length || 0));
}
