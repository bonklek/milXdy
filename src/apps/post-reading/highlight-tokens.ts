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

export function splitHighlightParts(text: string, mode: HighlightTokenMode): string[] {
  return mode === "smooth" ? splitSmoothParts(text) : text.match(/\S+|\s+/g) || [];
}

export function splitSmoothParts(text: string): string[] {
  const raw = text.match(/[\p{L}\p{N}_'-]+[^\s\p{L}\p{N}_'-]*(?:[\s\u00a0]+)?|[^\s\p{L}\p{N}_'-]+(?:[\s\u00a0]+)?|[\s\u00a0]+/gu) || [];
  const parts: string[] = [];
  for (const part of raw) {
    if (!part) continue;
    const last = parts[parts.length - 1];
    if (/^\s+$/.test(part) && last && !/\s$/.test(last)) parts[parts.length - 1] += part;
    else parts.push(part);
  }
  return parts;
}

function readableTokenLength(value: string): number {
  const match = value.match(/[\s\u00a0]+$/);
  return Math.max(1, value.length - (match?.[0].length || 0));
}
