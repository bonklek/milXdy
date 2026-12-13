const dictionaries = new Map<string, Intl.Segmenter>();

function dictionaryFor(run: string) {
  if (typeof Intl.Segmenter !== "function" || /^(?:https?:\/\/|www\.|[@#])/iu.test(run)) return;
  const locale = /\p{Script=Hiragana}|\p{Script=Katakana}/u.test(run) ? "ja"
    : /\p{Script=Han}/u.test(run) ? "zh"
    : /\p{Script=Thai}/u.test(run) ? "th"
    : /\p{Script=Khmer}/u.test(run) ? "km"
    : /\p{Script=Lao}/u.test(run) ? "lo"
    : /\p{Script=Myanmar}/u.test(run) ? "my" : undefined;
  if (!locale) return;
  if (!dictionaries.has(locale)) dictionaries.set(locale, new Intl.Segmenter(locale, { granularity: "word" }));
  return dictionaries.get(locale);
}

// Keep punctuation with its neighbor and retain original UTF-16 positions.
function splitRun(run: string): string[] {
  const dictionary = dictionaryFor(run);
  if (!dictionary) return [run];
  const parts: string[] = [];
  let start = 0, seen = false;
  for (const word of dictionary.segment(run)) {
    if (!word.isWordLike) continue;
    if (seen) {
      parts.push(run.slice(start, word.index));
      start = word.index;
    }
    seen = true;
  }
  parts.push(run.slice(start));
  return parts;
}

export function wordSpans(text: string) {
  const spans: { start: number; end: number }[] = [];
  for (const match of text.matchAll(/\S+/gu)) {
    let start = match.index;
    for (const part of splitRun(match[0])) {
      spans.push({ start, end: start + part.length });
      start += part.length;
    }
  }
  return spans;
}

export function splitHighlightParts(text: string, mode: "word" | "smooth"): string[] {
  return mode === "smooth" ? splitSmoothParts(text) : (text.match(/\S+|\s+/gu) ?? []).flatMap(splitRun);
}

export function splitSmoothParts(text: string): string[] {
  const parts: string[] = [];
  for (const [run] of text.matchAll(/\S+|\s+/gu)) {
    if (/^\s/u.test(run) && parts.length) parts[parts.length - 1] += run;
    else parts.push(...splitRun(run));
  }
  return parts;
}
