import { wordSpans } from "./reading-segments";

const limit = 280;

// Prefer complete sentences, then words. Only split an oversized word at
// a grapheme boundary, even if one grapheme exceeds the target size.
export function bufferedSpeech(text: string, offset = 0) {
  const chunks: { text: string; offset: number }[] = [];
  const emit = (start: number, end: number) => {
    const raw = text.slice(start, end);
    if (raw.trim()) chunks.push({ text: raw.trim(), offset: offset + start + raw.search(/\S/u) });
  };
  if (text.length <= limit || typeof Intl.Segmenter !== "function") {
    emit(0, text.length);
    return chunks;
  }
  const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let start = 0;
  const fit = (index: number, end: number) => {
    if (end - start > limit) {
      emit(start, index);
      start = index;
    }
  };
  for (const { index, segment } of sentences.segment(text)) {
    fit(index, index + segment.length);
    if (segment.length <= limit) continue;
    for (const word of wordSpans(segment)) {
      fit(index + word.start, index + word.end);
      if (word.end - word.start <= limit) continue;
      for (const part of graphemes.segment(segment.slice(word.start, word.end))) {
        const at = index + word.start + part.index;
        fit(at, at + part.segment.length);
      }
    }
  }
  emit(start, text.length);
  return chunks;
}
