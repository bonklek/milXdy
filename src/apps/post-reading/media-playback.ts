import { createMediaTimeline, type MediaCue } from "./media-timeline";
import type { TtsRequest, TtsSession } from "./ttsEngines";

type Payload = { audioUrl: string; revokeUrl: boolean; boundaries: unknown };

async function startAudio(audio: HTMLAudioElement, signal?: AbortSignal) {
  signal?.throwIfAborted();
  let deadline: number | undefined;
  let cancel: (() => void) | undefined;
  const pending = new Promise<never>((_, reject) => {
    cancel = () => reject(new DOMException("Speech canceled", "AbortError"));
    signal?.addEventListener("abort", cancel, { once: true });
    deadline = window.setTimeout(() => reject(new Error("Custom TTS audio playback timed out")), 15_000);
  });
  try {
    await Promise.race([audio.play(), pending]);
    signal?.throwIfAborted();
  } finally {
    if (deadline !== undefined) window.clearTimeout(deadline);
    if (cancel) signal?.removeEventListener("abort", cancel);
  }
}

function progressAt(audio: HTMLAudioElement, cue?: MediaCue) {
  if (!cue) return 0;
  return Math.max(0, Math.min(1, (audio.currentTime - cue.elapsedTime) / (cue.endTime - cue.elapsedTime)));
}

function finishMedia(signal: AbortSignal, stop: () => void, request: TtsRequest, ended: boolean) {
  if (signal.aborted) return;
  stop();
  if (ended) request.onEnd();
  else request.onError("Custom TTS audio playback failed.");
}

export async function playMedia(request: TtsRequest, payload: Payload): Promise<TtsSession> {
  const audio = new Audio(payload.audioUrl);
  const events = new AbortController();
  const options = { signal: events.signal };
  let frame: number | undefined;
  let current: MediaCue | undefined;
  let paused = false;
  const stop = () => {
    if (events.signal.aborted) return;
    events.abort();
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (payload.revokeUrl) URL.revokeObjectURL(payload.audioUrl);
  };
  try {
    audio.volume = request.settings.volume;
    await startAudio(audio, request.signal);
  } catch (error) {
    stop();
    throw error;
  }

  const timeline = createMediaTimeline(request.text,
    request.settings.customTtsTimingMode === "engine" ? payload.boundaries : null, audio.duration);
  const sample = () => {
    if (!timeline || events.signal.aborted) return;
    const cue = timeline.at(audio.currentTime);
    if (cue === current) return;
    current = cue;
    if (cue) request.onBoundary({ ...cue, estimated: !timeline.synced });
    else request.onStart(true); // A seek back into the initial silence.
  };
  const tick = () => {
    frame = undefined;
    sample();
    if (timeline && !paused && !events.signal.aborted && !audio.paused && !audio.ended) {
      frame = window.requestAnimationFrame(tick);
    }
  };
  const refresh = () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    tick();
  };
  const finish = (ended: boolean) => finishMedia(events.signal, stop, request, ended);
  const fail = () => finish(false);
  audio.addEventListener("ended", () => finish(true), options);
  audio.addEventListener("error", fail, options);
  for (const name of ["playing", "seeked", "ratechange", "timeupdate"]) audio.addEventListener(name, refresh, options);
  document.addEventListener("visibilitychange", refresh, options);
  request.signal?.addEventListener("abort", stop, options);
  request.onStart(Boolean(timeline));
  refresh();

  return {
    hasSyncedBoundaries: Boolean(timeline?.synced),
    mediaProgress: timeline ? () => progressAt(audio, current) : undefined,
    pause() {
      paused = true;
      audio.pause();
      refresh();
    },
    resume() {
      if (events.signal.aborted) return;
      paused = false;
      void audio.play().then(refresh, () => { if (!paused) fail(); });
    },
    stop,
    seekToCharIndex: timeline?.synced ? index => {
      const cue = timeline.forCharacter(index);
      if (!cue || events.signal.aborted) return false;
      audio.currentTime = cue.elapsedTime;
      current = undefined;
      refresh();
      return true;
    } : undefined,
  };
}
