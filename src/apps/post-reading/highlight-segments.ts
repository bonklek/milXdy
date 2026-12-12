import { postReadingPerformancePolicy } from "./performance-policy";
import { estimateHighlightTokenCount } from "./highlightEngine";

export type HighlightTarget = {
  body: HTMLElement;
  bodies?: HTMLElement[];
  kind: "quote" | "main";
  start: number;
  end: number;
  text: string;
  segments?: HighlightSegment[];
  segmentSurface?: HTMLElement;
  activeSegment?: HighlightSegment;
};

export type HighlightSegment = {
  body: HTMLElement;
  start: number;
  end: number;
  text: string;
};

const SMOOTH_SEGMENT_TEXT_THRESHOLD = 1400;
const SMOOTH_SEGMENT_MAX_CHARS = 720;
const SMOOTH_SEGMENT_MIN_BREAK_CHARS = 280;

export function applySegmentSurfaceStyle(source: HTMLElement, surface: HTMLElement): void {
  const style = window.getComputedStyle(source);
  const properties = [
    "box-sizing",
    "color",
    "direction",
    "font-family",
    "font-feature-settings",
    "font-kerning",
    "font-optical-sizing",
    "font-size",
    "font-size-adjust",
    "font-stretch",
    "font-style",
    "font-synthesis",
    "font-variant",
    "font-variant-caps",
    "font-variant-east-asian",
    "font-variant-ligatures",
    "font-variant-numeric",
    "font-variation-settings",
    "font-weight",
    "letter-spacing",
    "line-height",
    "tab-size",
    "text-align",
    "text-decoration-color",
    "text-decoration-line",
    "text-decoration-style",
    "text-decoration-thickness",
    "text-indent",
    "text-rendering",
    "text-shadow",
    "text-transform",
    "unicode-bidi",
    "word-break",
    "word-spacing",
  ];
  for (const property of properties) {
    const value = style.getPropertyValue(property);
    if (value) surface.style.setProperty(property, value);
  }
  surface.style.setProperty("display", blockLikeDisplay(style.display));
  surface.style.setProperty("white-space", style.whiteSpace === "normal" ? "pre-wrap" : style.whiteSpace);
  surface.style.setProperty("overflow-wrap", style.overflowWrap || "anywhere");
  surface.style.setProperty("width", style.width);
  surface.style.setProperty("max-width", style.maxWidth);
  if (source.getAttribute("dir")) surface.setAttribute("dir", source.getAttribute("dir") || "");
  if (source.getAttribute("lang")) surface.setAttribute("lang", source.getAttribute("lang") || "");
}

function blockLikeDisplay(display: string): string {
  if (display === "inline" || display === "contents") return "block";
  if (display.includes("flex") || display.includes("grid") || display === "none") return "block";
  return display || "block";
}

export function buildSmoothHighlightSegments(target: HighlightTarget): HighlightSegment[] | undefined {
  if (target.kind !== "main") return undefined;
  if (target.text.length < SMOOTH_SEGMENT_TEXT_THRESHOLD && estimateHighlightTokenCount(target.text) <= postReadingPerformancePolicy().maxHighlightTokens) {
    return undefined;
  }
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  while (cursor < target.text.length) {
    const end = nextSmoothSegmentEnd(target.text, cursor);
    if (end <= cursor) break;
    const text = target.text.slice(cursor, end);
    if (text) {
      segments.push({
        body: target.body,
        start: target.start + cursor,
        end: target.start + end,
        text,
      });
    }
    cursor = end;
  }
  return segments.length > 1 ? segments : undefined;
}

function nextSmoothSegmentEnd(text: string, start: number): number {
  const maxEnd = Math.min(text.length, start + SMOOTH_SEGMENT_MAX_CHARS);
  if (maxEnd >= text.length) return text.length;
  const minEnd = Math.min(maxEnd, start + SMOOTH_SEGMENT_MIN_BREAK_CHARS);
  const slice = text.slice(start, maxEnd);
  const candidates = [
    slice.lastIndexOf("\n\n"),
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
    slice.lastIndexOf("; "),
    slice.lastIndexOf(", "),
  ].filter((index) => index >= SMOOTH_SEGMENT_MIN_BREAK_CHARS);
  const boundary = candidates.length > 0 ? Math.max(...candidates) + 2 : -1;
  if (boundary > 0) return start + boundary;
  const whitespace = slice.lastIndexOf(" ");
  if (whitespace >= minEnd - start) return start + whitespace + 1;
  return maxEnd;
}
