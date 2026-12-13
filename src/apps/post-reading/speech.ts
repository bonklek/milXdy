import { bufferedSpeech } from "./buffered-speech";
import type { PostReadingSettings, SpeechState, SpeechStatus } from "./shared/types";
import { createTtsEngine, type TtsEngine, type TtsSession } from "./ttsEngines";

const SUPERSEDED_VOICE_PROBE = Symbol("superseded voice recheck");
type Listener = (state: SpeechState) => void;
type SpeechChunk = {
  text: string;
  offset: number;
};
export type BoundarySupport = "supported" | "unsupported" | "unknown";

export class SpeechController {
  private settings: PostReadingSettings;
  private listeners = new Set<Listener>();
  private engine: TtsEngine;
  private session: TtsSession | null = null;
  private chunks: SpeechChunk[] = [];
  private index = 0;
  private generation = 0;
  private pendingAbort: AbortController | null = null;
  private primingAbort: AbortController | null = null;
  private voiceProbeAbort: AbortController | null = null;
  private currentStartPrimed = false;
  private activeHasSyncedBoundaries = false;
  private activeStarted = false;
  private mediaTimed = false;
  private startWatchdog: number | null = null;
  private state: SpeechState = {
    status: "idle",
    title: "",
    text: "",
    error: null,
    chunkIndex: 0,
    chunkCount: 0,
    chunkStart: null,
    charIndex: null,
    charLength: null,
    boundaryElapsedTime: null,
    hasSyncedBoundaries: false,
    hasStarted: false,
  };
  private onEnded: (() => void) | null = null;
  private onObservedBoundary: ((voiceURI: string) => void) | null = null;
  private observedVoiceURI: string | null = null;

  constructor(settings: PostReadingSettings) {
    this.settings = settings;
    this.engine = createTtsEngine(settings);
  }

  setSettings(settings: PostReadingSettings): void {
    this.settings = settings;
    this.engine = createTtsEngine(settings);
  }

  applySettings(settings: PostReadingSettings): void {
    const previous = this.settings;
    const voiceChanged = previous.speed !== settings.speed ||
      previous.voiceURI !== settings.voiceURI ||
      previous.autoVoice !== settings.autoVoice ||
      previous.ttsEngine !== settings.ttsEngine;
    const shouldRestart = (
      voiceChanged ||
      previous.volume !== settings.volume ||
      previous.customTtsEndpoint !== settings.customTtsEndpoint ||
      previous.customTtsTimingMode !== settings.customTtsTimingMode
    ) && (this.state.status === "speaking" || this.state.status === "paused") && this.state.text;

    const wasPaused = this.state.status === "paused";
    const restartAt = this.state.charIndex ?? this.chunks[this.index]?.offset ?? 0;
    const title = this.state.title;
    const text = this.state.text;
    this.settings = settings;
    if (voiceChanged) this.engine = createTtsEngine(settings);

    if (!shouldRestart) return;

    this.restartFrom(text, title, restartAt, wasPaused);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  getState(): SpeechState {
    return this.state;
  }

  getVoices(): SpeechSynthesisVoice[] {
    return this.engine.getVoices?.() ?? [];
  }

  getPreferredVoice(): SpeechSynthesisVoice | null {
    return this.engine.getPreferredVoice?.() ?? null;
  }

  async probeBoundarySupport(voice: SpeechSynthesisVoice, signal?: AbortSignal, peers: readonly SpeechController[] = []): Promise<boolean> {
    if (signal?.aborted || !this.engine.probeBoundarySupport) return false;
    const abort = new AbortController();
    const cancel = () => abort.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const restores = [...new Set([this, ...peers])].map(controller => controller.suspendForVoiceProbe(abort));
    try {
      // Let cancelled Web Speech session promises settle before the probe owns the global queue.
      await Promise.resolve();
      return abort.signal.aborted ? false : await this.engine.probeBoundarySupport(voice, abort.signal);
    }
    finally { signal?.removeEventListener("abort", cancel); restores.forEach(restore => restore()); }
  }

  private suspendForVoiceProbe(abort: AbortController): () => void {
    const { status, text, title, charIndex } = this.state;
    const active = Boolean(text && (status === "speaking" || status === "paused"));
    const position = charIndex ?? this.chunks[this.index]?.offset ?? 0;
    this.stopActiveSession();
    const generation = this.generation;
    this.voiceProbeAbort = abort;
    if (active) this.setState(status, title, text, null, position, null, null, true);
    return () => {
      if (this.voiceProbeAbort === abort) this.voiceProbeAbort = null;
      if (!active || generation !== this.generation) return;
      if (abort.signal.reason === SUPERSEDED_VOICE_PROBE) this.stop();
      else if (this.state.status === "paused") this.setState("paused", title, text, null, position, null);
      else this.restartFrom(text, title, position, false);
    };
  }

  onComplete(callback: (() => void) | null): void {
    this.onEnded = callback;
  }

  onBoundaryObserved(callback: ((voiceURI: string) => void) | null): void {
    this.onObservedBoundary = callback;
  }

  private transportChunks(text: string, offset = 0) {
    return this.settings.ttsEngine === "custom-http" && typeof Intl.Segmenter === "function"
      ? bufferedSpeech(text, offset) : splitSpeechText(text, offset);
  }

  speak(text: string, title: string): void {
    this.stopActiveSession();
    this.index = 0;
    this.chunks = this.transportChunks(text);
    this.activeHasSyncedBoundaries = false;
    this.activeStarted = false;
    this.currentStartPrimed = false;
    if (this.chunks.length === 0) {
      this.setState("idle", title, text, null);
      return;
    }
    this.setState("speaking", title, text, null);
    this.startCurrentChunk(title, text);
  }

  private restartFrom(text: string, title: string, charIndex: number, pauseAfterStart: boolean, exact = false): void {
    const startAt = Math.max(0, Math.min(text.length, exact ? charIndex : findRestartBoundary(text, charIndex)));
    const remaining = text.slice(startAt).trimStart();
    if (!remaining) {
      this.stop();
      this.onEnded?.();
      return;
    }
    const trimOffset = text.slice(startAt).length - remaining.length;
    this.stopActiveSession();
    this.index = 0;
    this.chunks = this.transportChunks(remaining, startAt + trimOffset);
    this.activeHasSyncedBoundaries = false;
    this.activeStarted = false;
    this.currentStartPrimed = false;
    this.setState(pauseAfterStart ? "paused" : "speaking", title, text, null, startAt + trimOffset, null);
    const restartGeneration = this.generation;
    // Web Speech must observe cancel before its replacement is queued.
    // A macrotask also keeps stale cancellation callbacks from reviving it.
    (globalThis.window?.setTimeout || globalThis.setTimeout)(() => {
      if (restartGeneration !== this.generation) return;
      this.startCurrentChunk(title, text, pauseAfterStart);
    }, 0);
  }

  nextChunk(): void {
    this.jumpChunk(1);
  }

  jumpToCharIndex(charIndex: number): void {
    if (!this.state.text) return;
    const chunk = this.chunks[this.index];
    if (chunk && charIndex >= chunk.offset && charIndex < chunk.offset + chunk.text.length &&
        this.session?.seekToCharIndex?.(charIndex - chunk.offset)) return;
    const wasPaused = this.state.status === "paused";
    this.restartFrom(this.state.text, this.state.title || "Post-reading", charIndex, wasPaused, true);
  }

  previousChunk(): void {
    this.jumpChunk(-1);
  }

  pauseOrResume(): void {
    const probe = this.voiceProbeAbort;
    if (this.state.status === "paused") {
      if (!this.session) { this.restartFrom(this.state.text, this.state.title, this.state.charIndex ?? this.chunks[this.index]?.offset ?? 0, false); return; }
      this.session.resume();
      this.setState("speaking", this.state.title, this.state.text, null, this.state.charIndex, this.state.charLength, this.state.boundaryElapsedTime);
    } else if (this.state.status === "speaking") {
      const pauseAt = this.mediaTimed ? this.state.charIndex : this.state.charIndex ?? this.state.chunkStart;
      const charLength = this.state.charLength;
      const boundaryElapsedTime = this.state.boundaryElapsedTime;
      const title = this.state.title;
      const text = this.state.text;
      this.session?.pause();
      this.setState("paused", title, text, null, pauseAt, charLength, boundaryElapsedTime);
    } else if (this.state.text) {
      this.speak(this.state.text, this.state.title || "Post-reading");
    }
    probe?.abort();
  }

  stop(): void {
    this.stopActiveSession();
    this.chunks = [];
    this.index = 0;
    this.setState("idle", "", "", null);
  }

  private jumpChunk(direction: 1 | -1): void {
    if (this.chunks.length === 0) return;
    const nextIndex = Math.min(this.chunks.length - 1, Math.max(0, this.index + direction));
    if (nextIndex === this.index && direction > 0) {
      this.onEnded?.();
      return;
    }
    this.stopActiveSession();
    this.index = nextIndex;
    this.setState("speaking", this.state.title, this.state.text, null, this.chunks[this.index]?.offset ?? null, null);
    this.startCurrentChunk(this.state.title, this.state.text);
  }

  private startCurrentChunk(title: string, fullText: string, pauseAfterStart = false): void {
    const chunk = this.chunks[this.index];
    if (!chunk) return;
    if (this.index === 0 && !this.currentStartPrimed && this.engine.primeSelectedVoice) {
      this.currentStartPrimed = true;
      // The probe deliberately produces no post highlight progress, but the
      // player must make this short initialization visible.
      this.setState("speaking", title, fullText, null, this.state.charIndex ?? chunk.offset, null, null, true);
      const primeGeneration = ++this.generation;
      const primingAbort = new AbortController();
      this.primingAbort = primingAbort;
      this.startWatchdog = (globalThis.window?.setTimeout || globalThis.setTimeout)(() => {
        if (primeGeneration !== this.generation) return;
        this.setState("error", title, fullText, "The selected browser voice could not be prepared. Choose another voice in Settings and retry.");
        this.stopActiveSession();
      }, 5_000);
      void this.engine.primeSelectedVoice(this.settings, primingAbort.signal).then(() => {
        if (this.primingAbort === primingAbort) this.primingAbort = null;
        if (primingAbort.signal.aborted || primeGeneration !== this.generation) return;
        this.clearStartWatchdog();
        (globalThis.window?.setTimeout || globalThis.setTimeout)(() => {
          if (primeGeneration === this.generation && !primingAbort.signal.aborted) this.startCurrentChunk(title, fullText, pauseAfterStart);
        }, 0);
      }, (error) => {
        if (primeGeneration !== this.generation || primingAbort.signal.aborted) return;
        this.setState("error", title, fullText, error instanceof Error ? error.message : "The selected browser voice could not be prepared.");
        this.stopActiveSession();
      });
      return;
    }
    const generation = ++this.generation;
    const pendingAbort = new AbortController();
    this.pendingAbort = pendingAbort;
    const failPlayback = (message: string) => this.failPlayback(generation, title, fullText, message);
    this.engine.speak({
      text: chunk.text,
      settings: this.settings,
      signal: pendingAbort.signal,
      onStart: (timed) => this.acknowledgeStart(generation, title, fullText, timed),
      onBoundary: (event) => {
        if (generation !== this.generation) return;
        this.observeBoundary(event.estimated);
        const charIndex = chunk.offset + event.charIndex;
        this.setState(this.state.status === "paused" ? "paused" : "speaking", title, fullText, null, charIndex, event.charLength, event.elapsedTime ?? null);
      },
      onEnd: () => {
        if (generation !== this.generation) return;
        this.index += 1;
        if (this.index < this.chunks.length) {
          this.activeStarted = false;
          this.setState("speaking", title, fullText, null);
          this.startCurrentChunk(title, fullText);
          return;
        }
        this.setState("idle", title, fullText, null);
        this.onEnded?.();
      },
      onError: failPlayback,
    }).then((session) => {
      if (this.pendingAbort === pendingAbort) this.pendingAbort = null;
      if (generation !== this.generation) {
        session.stop();
        return;
      }
      this.session = session;
      this.activeHasSyncedBoundaries = session.hasSyncedBoundaries && this.activeHasSyncedBoundaries;
      this.setState(this.state.status, title, fullText, null, this.state.charIndex, this.state.charLength, this.state.boundaryElapsedTime);
      this.startWatchdog = (globalThis.window?.setTimeout || globalThis.setTimeout)(() => {
        if (this.activeStarted) return;
        failPlayback("Speech playback did not start. Choose another voice in Settings and retry.");
      }, 5_000);
      if (pauseAfterStart || this.state.status === "paused") {
        session.pause();
      }
    }).catch((error) => {
      if (this.pendingAbort === pendingAbort) this.pendingAbort = null;
      failPlayback(error instanceof Error ? error.message : "Speech playback failed.");
    });
  }

  private failPlayback(generation: number, title: string, fullText: string, message: string): void {
    if (generation !== this.generation) return;
    const fallback = !this.activeStarted && this.state.status === "speaking"
      ? this.engine.getLocalFallback?.()
      : null;
    this.stopActiveSession();
    if (!fallback) {
      this.setState("error", title, fullText, message);
      return;
    }
    this.engine = fallback;
    this.currentStartPrimed = true;
    const retryGeneration = this.generation;
    // Allow Chrome to process cancellation before replacing its native utterance.
    (globalThis.window?.setTimeout || globalThis.setTimeout)(() => {
      if (retryGeneration === this.generation) this.startCurrentChunk(title, fullText);
    }, 0);
  }

  mediaProgress(): (() => number) | undefined {
    return this.mediaTimed ? this.session?.mediaProgress : undefined;
  }

  private acknowledgeStart(generation: number, title: string, fullText: string, timed = false): void {
    if (generation !== this.generation) return;
    this.activeStarted = true;
    this.mediaTimed = timed;
    this.clearStartWatchdog();
    if (timed) {
      this.activeHasSyncedBoundaries = false;
      this.setState(this.state.status, title, fullText, null);
    } else {
      const { status, charIndex, charLength, boundaryElapsedTime } = this.state;
      this.setState(status, title, fullText, null, charIndex, charLength, boundaryElapsedTime);
    }
  }

  private observeBoundary(estimated = false): void {
    this.activeStarted = true;
    this.activeHasSyncedBoundaries = !estimated;
    const voiceURI = this.engine.getPreferredVoice?.()?.voiceURI || null;
    if (voiceURI && this.observedVoiceURI !== voiceURI) {
      this.observedVoiceURI = voiceURI;
      this.onObservedBoundary?.(voiceURI);
    }
    this.clearStartWatchdog();
  }

  private stopActiveSession(): void {
    this.generation += 1;
    this.voiceProbeAbort?.abort(SUPERSEDED_VOICE_PROBE);
    this.voiceProbeAbort = null;
    this.primingAbort?.abort();
    this.primingAbort = null;
    this.pendingAbort?.abort();
    this.pendingAbort = null;
    this.session?.stop();
    this.session = null;
    this.mediaTimed = false;
    this.clearStartWatchdog();
    this.activeHasSyncedBoundaries = false;
    this.activeStarted = false;
    this.observedVoiceURI = null;
  }

  hasSyncedBoundaries(): boolean {
    return this.activeHasSyncedBoundaries;
  }

  private clearStartWatchdog(): void {
    if (this.startWatchdog !== null) (globalThis.window?.clearTimeout || globalThis.clearTimeout)(this.startWatchdog);
    this.startWatchdog = null;
  }

  private setState(
    status: SpeechStatus,
    title: string,
    text: string,
    error: string | null,
    charIndex: number | null = null,
    charLength: number | null = null,
    boundaryElapsedTime: number | null = null,
    isPriming = false,
  ): void {
    this.state = {
      status,
      title,
      text,
      error,
      chunkIndex: this.chunks.length > 0 ? this.index + 1 : 0,
      chunkCount: this.chunks.length,
      chunkStart: this.chunks[this.index]?.offset ?? null,
      charIndex: typeof charIndex === "number" && Number.isFinite(charIndex) && charIndex >= 0 ? charIndex : null,
      charLength,
      boundaryElapsedTime,
      mediaTimed: this.mediaTimed,
      hasSyncedBoundaries: this.hasSyncedBoundaries(),
      hasStarted: this.activeStarted,
      isPriming,
    };
    for (const listener of this.listeners) listener(this.state);
  }
}

export function splitSpeechText(text: string, absoluteOffset = 0): SpeechChunk[] {
  const normalized = text.trim();
  if (!normalized) return [];
  const leadingTrim = text.search(/\S/);
  const baseOffset = absoluteOffset + (leadingTrim >= 0 ? leadingTrim : 0);
  const maxChunkLength = 1200;
  const minBoundaryLength = 650;
  if (normalized.length <= maxChunkLength) return [{ text: normalized, offset: baseOffset }];

  const chunks: SpeechChunk[] = [];
  let remaining = normalized;
  let offset = baseOffset;
  while (remaining.length > 0) {
    if (remaining.length <= maxChunkLength) {
      const finalText = remaining.trim();
      const localTrim = remaining.search(/\S/);
      if (finalText) chunks.push({ text: finalText, offset: offset + Math.max(0, localTrim) });
      break;
    }
    const slice = remaining.slice(0, maxChunkLength);
    const paragraphBoundary = slice.lastIndexOf("\n\n");
    const sentenceBoundary = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "));
    const softBoundary = Math.max(paragraphBoundary, sentenceBoundary);
    const fallbackBoundary = slice.lastIndexOf(", ");
    const boundary = softBoundary > minBoundaryLength
      ? softBoundary
      : fallbackBoundary > minBoundaryLength
        ? fallbackBoundary
        : maxChunkLength;
    const end = boundary < maxChunkLength ? boundary + 1 : Math.min(maxChunkLength, remaining.length);
    const rawChunk = remaining.slice(0, end);
    const chunkText = rawChunk.trim();
    const localTrim = rawChunk.search(/\S/);
    if (chunkText) chunks.push({ text: chunkText, offset: offset + Math.max(0, localTrim) });
    const nextRemaining = remaining.slice(end);
    offset += end + (nextRemaining.match(/^\s+/)?.[0].length ?? 0);
    remaining = nextRemaining.trimStart();
  }
  return chunks;
}

function findRestartBoundary(text: string, charIndex: number): number {
  const left = text.slice(0, charIndex);
  const sentence = Math.max(left.lastIndexOf(". "), left.lastIndexOf("! "), left.lastIndexOf("? "));
  if (sentence >= 0 && charIndex - sentence < 160) return sentence + 2;
  const word = left.search(/\S+\s*$/);
  return word >= 0 ? word : charIndex;
}
