import { afterEach, expect, it, vi } from "vitest";
import { playMedia } from "./media-playback";
import { DEFAULT_SETTINGS } from "./shared/defaults";
import { SpeechController } from "./speech";

class TestAudio extends EventTarget {
  currentTime = 0;
  duration = 5;
  paused = true;
  play = vi.fn(async () => { this.paused = false; });
  pause() { this.paused = true; }
  removeAttribute() {}
  load = vi.fn();
}

function fixture() {
  const audio = new TestAudio();
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  vi.stubGlobal("document", new EventTarget());
  const queue = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal("window", {
    setTimeout, clearTimeout,
    requestAnimationFrame(cb: FrameRequestCallback) { queue.set(++id, cb); return id; },
    cancelAnimationFrame(n: number) { queue.delete(n); },
  });
  const request = {
    text: "one two three", settings: { ...DEFAULT_SETTINGS, customTtsEndpoint: "http://localhost:8787/speak" },
    onStart: vi.fn(), onBoundary: vi.fn(), onError: vi.fn(), onEnd: vi.fn(),
  };
  const payload = {
    audioUrl: "http://localhost:8787/audio", revokeUrl: false,
    boundaries: [{ charIndex: 0, time: 0.2, endTime: 1 }, { charIndex: 4, time: 2 }, { charIndex: 8, time: 3 }],
  };
  return { audio, request, payload, queue };
}
afterEach(() => vi.unstubAllGlobals());

it("follows the media position during silence, stalls, tab recovery, rate changes and cancellation", async () => {
  const { audio, request, payload, queue } = fixture();
  const session = await playMedia(request, payload);
  expect(request.onBoundary).not.toHaveBeenCalled();
  audio.currentTime = 0.6;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(session.mediaProgress?.()).toBeCloseTo(0.5);
  for (let frame = 0; frame < 5; frame++) {
    const pending = [...queue.values()];
    queue.clear();
    pending.forEach(cb => cb(frame * 1000));
  }
  expect(request.onBoundary).toHaveBeenCalledOnce();
  expect(session.mediaProgress?.()).toBeCloseTo(0.5);
  audio.currentTime = 1.4;
  audio.dispatchEvent(new Event("ratechange"));
  expect(session.mediaProgress?.()).toBe(1);
  audio.currentTime = 3.3;
  document.dispatchEvent(new Event("visibilitychange"));
  expect(request.onBoundary.mock.calls.map(([x]) => x.charIndex)).toEqual([0, 8]);
  session.pause();
  expect(queue.size).toBe(0);
  expect(session.seekToCharIndex?.(5)).toBe(true);
  expect(audio.currentTime).toBe(2);
  expect(audio.paused).toBe(true);
  session.stop();
  audio.dispatchEvent(new Event("ended"));
  expect(request.onEnd).not.toHaveBeenCalled();
  expect(audio.load).toHaveBeenCalledOnce();
});

it("honors audio-only mode and reports failed resume exactly once", async () => {
  const { audio, request, payload } = fixture();
  request.settings.customTtsTimingMode = "off";
  const session = await playMedia(request, payload);
  expect(session.hasSyncedBoundaries).toBe(false);
  expect(session.seekToCharIndex).toBeUndefined();
  expect(request.onBoundary.mock.calls[0][0].estimated).toBe(true);
  session.pause();
  audio.play.mockRejectedValueOnce(new Error("blocked"));
  session.resume();
  await vi.waitFor(() => expect(request.onError).toHaveBeenCalledOnce());
  audio.dispatchEvent(new Event("error"));
  expect(request.onError).toHaveBeenCalledOnce();
});

it("seeks in a paused controller without a second synthesis request and keeps chunk offsets", async () => {
  const { audio, payload, request } = fixture();
  const fetch = vi.fn(async () => ({ ok: true, json: async () => payload }));
  vi.stubGlobal("fetch", fetch);
  const controller = new SpeechController({ ...request.settings, ttsEngine: "custom-http" });
  controller.speak("  " + request.text, "Test");
  await vi.waitFor(() => expect(controller.getState().mediaTimed).toBe(true));
  expect(controller.getState().charIndex).toBeNull();
  controller.pauseOrResume();
  controller.jumpToCharIndex(7);
  expect(controller.getState()).toMatchObject({ status: "paused", charIndex: 6, hasSyncedBoundaries: true });
  expect(audio.currentTime).toBe(2);
  expect(fetch).toHaveBeenCalledOnce();
  controller.stop();
});

it("tracks complete cues before duration is known and limits seeks to playable ranges", async () => {
  const { request, audio, payload } = fixture();
  audio.duration = Infinity;
  Object.assign(audio, { seekable: { length: 1, start: () => 0, end: () => 2.5 } });
  const session = await playMedia(request, payload);
  expect(session.hasSyncedBoundaries).toBe(true);
  expect(session.seekToCharIndex?.(8)).toBe(false);
  expect(session.seekToCharIndex?.(4)).toBe(true);
  expect(audio.currentTime).toBe(2);
  audio.currentTime = 4;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(request.onBoundary).toHaveBeenLastCalledWith(expect.objectContaining({ charIndex: 8, estimated: false }));
  expect(session.mediaProgress?.()).toBe(0);
  audio.duration = 5;
  audio.dispatchEvent(new Event("durationchange"));
  expect(session.mediaProgress?.()).toBe(0.5);
  session.stop();
});

it("holds incomplete timing until metadata arrives and removes listeners on stop", async () => {
  const { request, audio, payload, queue } = fixture();
  audio.duration = NaN;
  audio.currentTime = 2;
  const session = await playMedia(request, { ...payload, boundaries: [] });
  expect(request.onStart).toHaveBeenCalledWith(true);
  expect(request.onBoundary).not.toHaveBeenCalled();
  expect(queue.size).toBe(0);
  audio.duration = 5;
  audio.dispatchEvent(new Event("durationchange"));
  expect(request.onBoundary).toHaveBeenCalledWith(expect.objectContaining({ charIndex: 4, estimated: true }));
  session.stop();
  audio.duration = 10;
  audio.dispatchEvent(new Event("durationchange"));
  expect(request.onBoundary).toHaveBeenCalledOnce();
  expect(queue.size).toBe(0);
});

it("advances buffered sentences with absolute positions and stops before the next request", async () => {
  const { request, audio, payload } = fixture();
  const sentence = "A".repeat(170) + ".";
  const text = "  " + sentence + "\n" + sentence + "\n" + sentence;
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
    ...payload, boundaries: [{ charIndex: 0, time: 0 }],
  }) }));
  vi.stubGlobal("fetch", fetch);
  const controller = new SpeechController({ ...request.settings, ttsEngine: "custom-http" });
  controller.speak(text, "Test");
  await vi.waitFor(() => expect(controller.getState().charIndex).toBe(2));
  expect(fetch).toHaveBeenCalledOnce();
  audio.dispatchEvent(new Event("ended"));
  await vi.waitFor(() => expect(controller.getState().charIndex).toBe(3 + sentence.length));
  controller.stop();
  audio.dispatchEvent(new Event("ended"));
  expect(fetch).toHaveBeenCalledTimes(2);
});
