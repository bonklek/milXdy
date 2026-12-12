// Provider offsets refer to the submitted chunk in UTF-16 units. All times are
// seconds in the decoded media, including any leading silence.
export type MediaCue = { charIndex: number; charLength: number; elapsedTime: number; endTime: number };
type Mark = Omit<MediaCue, "endTime"> & { endTime?: number };
type Span = { start: number; end: number };

function splitsPair(text: string, index: number) {
  return index > 0 && /[\uD800-\uDBFF]/.test(text[index - 1]) && /[\uDC00-\uDFFF]/.test(text[index] ?? "");
}

// Build conversion tables lazily, once per chunk. An offset inside an
// encoded character must never round into the adjacent word.
function offsetsFor(text: string) {
  const tables = new Map<string, Map<number, number>>();
  return (unit: unknown, index: number) => {
    if (unit === undefined || unit === "utf16") return splitsPair(text, index) ? undefined : index;
    if (unit !== "utf8" && unit !== "codepoint") return undefined;
    if (!tables.has(unit)) {
      const offsets = new Map([[0, 0]]);
      let source = 0, target = 0;
      const encoder = new TextEncoder();
      for (const character of text) {
        source += unit === "utf8" ? encoder.encode(character).length : 1;
        target += character.length;
        offsets.set(source, target);
      }
      tables.set(unit, offsets);
    }
    return tables.get(unit)?.get(index);
  };
}

function readMark(value: unknown, text: string, duration: number, convert: ReturnType<typeof offsetsFor>): Mark | null {
  if (!value || typeof value !== "object") return null;
  const { charIndex, charLength, elapsedTime, time, endTime, offsetUnit } = value as Record<string, unknown>;
  const start = elapsedTime ?? time;
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0 || start >= duration) return null;
  if (typeof charIndex !== "number" || !Number.isInteger(charIndex) || charIndex < 0) return null;
  const from = convert(offsetUnit, charIndex);
  if (from === undefined || from >= text.length) return null;
  if (charLength != null && (typeof charLength !== "number" || !Number.isInteger(charLength) || charLength <= 0)) return null;
  const to = charLength == null ? from + (text.codePointAt(from)! > 0xffff ? 2 : 1) : convert(offsetUnit, charIndex + charLength);
  if (to === undefined || to > text.length) return null;
  if (endTime != null && (typeof endTime !== "number" || !Number.isFinite(endTime) || endTime <= start || endTime > duration)) return null;
  return { charIndex: from, charLength: to - from, elapsedTime: start, endTime: endTime ?? undefined };
}

function wordSpans(text: string): Span[] {
  return Array.from(text.matchAll(/\S+/gu), match => ({ start: match.index, end: match.index + match[0].length }));
}

function upperBound<T>(items: readonly T[], value: number, key: (item: T) => number) {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (key(items[mid]) <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Several sounds can belong to one visual word, even in reverse character
// order (e.g. "twelve dollars"). Do not advance to the next word for each sound.
function groupMarks(spans: Span[], marks: Mark[]): Mark[] {
  const groups: Mark[] = [];
  let covered = 0;
  for (const mark of marks.sort((a, b) => a.elapsedTime - b.elapsedTime)) {
    const first = upperBound(spans, mark.charIndex, span => span.end);
    const last = upperBound(spans, mark.charIndex + mark.charLength - 1, span => span.start) - 1;
    if (last < first) continue;
    const prior = groups.at(-1);
    const start = spans[first].start, end = spans[last].end;
    if (first > covered || (prior && start < prior.charIndex)) return [];
    if (prior && first < covered) {
      prior.charLength = Math.max(prior.charLength, end - prior.charIndex);
      prior.endTime = mark.endTime;
    } else {
      if (prior && prior.elapsedTime === mark.elapsedTime) return [];
      groups.push({ ...mark, charIndex: start, charLength: end - start });
    }
    covered = Math.max(covered, last + 1);
  }
  return covered === spans.length ? groups : [];
}

export function createMediaTimeline(text: string, input: unknown, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const spans = wordSpans(text);
  if (!spans.length) return null;
  const convert = offsetsFor(text);
  const marks = Array.isArray(input) && input.length <= text.length * 8
    ? input.map(value => readMark(value, text, duration, convert)) : [];
  const groups = marks.every((mark): mark is Mark => mark !== null) ? groupMarks(spans, marks) : [];
  const synced = groups.length > 0 && (spans.length === 1 || groups.length > 1);
  // Missing or incomplete metadata still follows the media clock, with no
  // assumption that estimated word positions are suitable for exact seeking.
  const starts: Mark[] = synced ? groups : spans.map(({ start, end }) => ({
    charIndex: start, charLength: end - start, elapsedTime: start / text.length * duration,
  }));
  const cues: MediaCue[] = starts.map((mark, index) => {
    const next = starts[index + 1]?.elapsedTime ?? duration;
    return { ...mark, endTime: Math.min(mark.endTime ?? next, next) };
  });
  return {
    synced,
    at(seconds: number): MediaCue | undefined {
      return cues[upperBound(cues, seconds, cue => cue.elapsedTime) - 1];
    },
    forCharacter(index: number): MediaCue | undefined {
      return cues[upperBound(cues, index, cue => cue.charIndex + cue.charLength)];
    },
  };
}
