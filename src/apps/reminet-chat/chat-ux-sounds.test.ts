import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { FIRST_PARTY_APPS } from "../../platform/app-sdk/first-party-registry";
import {
  ChatUxSoundController,
  DEFAULT_UX_SOUND_PREFERENCES,
  PENTATONIC_ROOT_HZ,
  PENTATONIC_SEMITONES,
  UX_AMBIENT_STEPS,
  UX_SOUND_CATEGORIES,
  UX_SOUND_KEYS,
  UX_SOUND_MOTIFS,
  pentatonicFrequency,
  readUxSoundPreferences,
  type UxSoundEnvironment,
} from "./chat-ux-sounds";

function fakeAudioContext(state: AudioContextState = "running") {
  const notes: { frequency: number; type: OscillatorType }[] = [];
  const param = () => ({ setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const context = {
    state,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createGain: () => ({ gain: param(), connect: vi.fn() }),
    createOscillator: () => {
      const oscillator = {
        type: "sine" as OscillatorType,
        frequency: { ...param(), setValueAtTime: vi.fn((value: number) => notes.push({ frequency: value, type: oscillator.type })) },
        connect: vi.fn(), start: vi.fn(), stop: vi.fn(),
      };
      return oscillator;
    },
  };
  return { context: context as unknown as AudioContext, notes, raw: context };
}

function fakeEnv(overrides: Partial<UxSoundEnvironment> = {}) {
  let now = 1_000;
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const env: UxSoundEnvironment = {
    now: () => now,
    hidden: () => false,
    reducedMotion: () => false,
    userActivated: () => true,
    setTimer: (handler) => { const id = nextTimer++; timers.set(id, handler); return () => { timers.delete(id); }; },
    random: () => 0,
    ...overrides,
  };
  const runTimers = () => { const pending = [...timers.entries()]; timers.clear(); pending.forEach(([, run]) => run()); };
  return { env, timers, runTimers, advance: (ms: number) => { now += ms; } };
}

function enabledController(options: { state?: AudioContextState; env?: Partial<UxSoundEnvironment>; ambient?: boolean } = {}) {
  const audio = fakeAudioContext(options.state);
  const env = fakeEnv(options.env);
  const controller = new ChatUxSoundController(() => audio.context, env.env);
  controller.preferences = { ...DEFAULT_UX_SOUND_PREFERENCES, enabled: true, ambient: options.ambient === true };
  return { controller, audio, ...env };
}

const scaleFrequencies = new Set(Array.from({ length: 30 }, (_, index) => pentatonicFrequency(index - 10)));

describe("pentatonic palette", () => {
  it("maps scale steps onto C major pentatonic across octaves", () => {
    expect(PENTATONIC_SEMITONES).toEqual([0, 2, 4, 7, 9]);
    expect(pentatonicFrequency(0)).toBe(PENTATONIC_ROOT_HZ);
    expect(pentatonicFrequency(5)).toBeCloseTo(PENTATONIC_ROOT_HZ * 2, 1);
    expect(pentatonicFrequency(-5)).toBeCloseTo(PENTATONIC_ROOT_HZ / 2, 1);
    expect(pentatonicFrequency(3)).toBeCloseTo(392, 0);
  });

  it("defines a short motif for every documented UX category using only scale tones", () => {
    expect(UX_SOUND_CATEGORIES).toEqual(["open", "close", "select", "success", "warning", "error"]);
    for (const category of UX_SOUND_CATEGORIES) {
      const motif = UX_SOUND_MOTIFS[category];
      expect(motif.steps.length).toBeGreaterThan(0);
      expect(motif.steps.length * motif.stepSeconds).toBeLessThan(0.4);
      for (const step of motif.steps) expect(scaleFrequencies.has(pentatonicFrequency(step))).toBe(true);
    }
    for (const step of UX_AMBIENT_STEPS) expect(pentatonicFrequency(step)).toBeLessThanOrEqual(PENTATONIC_ROOT_HZ);
  });
});

describe("pentatonic UX sound preferences", () => {
  it("defaults to off with ambient independently off", () => {
    expect(readUxSoundPreferences({})).toEqual(DEFAULT_UX_SOUND_PREFERENCES);
    expect(DEFAULT_UX_SOUND_PREFERENCES.enabled).toBe(false);
    expect(DEFAULT_UX_SOUND_PREFERENCES.ambient).toBe(false);
    expect(readUxSoundPreferences({ [UX_SOUND_KEYS.enabled]: "true", [UX_SOUND_KEYS.volume]: 9 })).toMatchObject({ enabled: false, volume: 2 });
  });

  it("declares off-by-default audio settings with independent volumes in the chat manifest", () => {
    const chat = FIRST_PARTY_APPS.find((app) => app.id === "reminetChat")!;
    for (const key of Object.values(UX_SOUND_KEYS)) {
      expect(chat.storageKeys.sync).toContain(key);
      const setting = chat.settings!.find((candidate) => candidate.storage.key === key)!;
      expect(setting.presets).toContain("audio");
      if (setting.control.type === "toggle") expect(setting.defaultValue).toBe(false);
    }
  });

  it("applies live setting changes and stops ambient when disabled", () => {
    const { controller, runTimers } = enabledController({ ambient: true });
    controller.startAmbient();
    expect(controller.ambientActive).toBe(true);
    controller.applyChanges({ [UX_SOUND_KEYS.ambient]: { newValue: false } });
    expect(controller.ambientActive).toBe(false);
    runTimers();
    controller.applyChanges({ [UX_SOUND_KEYS.enabled]: { newValue: false } });
    expect(controller.play("success")).toBe(false);
  });
});

describe("pentatonic UX sound playback", () => {
  it("stays silent while disabled", () => {
    const audio = fakeAudioContext();
    const controller = new ChatUxSoundController(() => audio.context, fakeEnv().env);
    expect(controller.play("open")).toBe(false);
    expect(audio.notes).toHaveLength(0);
  });

  it("plays the category motif when enabled", () => {
    const { controller, audio } = enabledController();
    expect(controller.play("success")).toBe(true);
    expect(audio.notes.map((note) => note.frequency)).toEqual(UX_SOUND_MOTIFS.success.steps.map((step) => pentatonicFrequency(step)));
  });

  it("respects autoplay restrictions without queueing a late burst", () => {
    const suspended = enabledController({ state: "suspended" });
    expect(suspended.controller.play("open")).toBe(false);
    expect(suspended.audio.raw.resume).toHaveBeenCalled();
    expect(suspended.audio.notes).toHaveLength(0);
    const inactive = enabledController({ env: { userActivated: () => false } });
    expect(inactive.controller.play("open")).toBe(false);
  });

  it("fails silently when Web Audio is unavailable or throws", () => {
    const env = fakeEnv();
    const none = new ChatUxSoundController(() => null, env.env);
    none.preferences = { ...DEFAULT_UX_SOUND_PREFERENCES, enabled: true };
    expect(none.play("error")).toBe(false);
    const throwing = new ChatUxSoundController(() => { throw new Error("blocked"); }, env.env);
    throwing.preferences = { ...DEFAULT_UX_SOUND_PREFERENCES, enabled: true };
    expect(throwing.play("error")).toBe(false);
  });

  it("does not play for hidden documents or overlap rapid repeats", () => {
    const hidden = enabledController({ env: { hidden: () => true } });
    expect(hidden.controller.play("open")).toBe(false);
    const { controller, advance } = enabledController();
    expect(controller.play("select")).toBe(true);
    expect(controller.play("warning")).toBe(false);
    advance(200);
    expect(controller.play("select")).toBe(false);
    expect(controller.play("warning")).toBe(true);
    advance(500);
    expect(controller.play("select")).toBe(true);
  });

  it("keeps reduced-motion cues to one note and never starts ambient", () => {
    const { controller, audio } = enabledController({ ambient: true, env: { reducedMotion: () => true } });
    controller.play("open");
    expect(audio.notes).toHaveLength(1);
    controller.startAmbient();
    expect(controller.ambientActive).toBe(false);
  });

  it("plays slow ambient tones only after an explicit start and stops on close", () => {
    const { controller, audio, runTimers } = enabledController({ ambient: true });
    runTimers();
    expect(audio.notes).toHaveLength(0);
    controller.startAmbient();
    runTimers();
    expect(audio.notes).toHaveLength(1);
    expect(audio.notes[0].type).toBe("sine");
    expect(UX_AMBIENT_STEPS.map((step) => pentatonicFrequency(step))).toContain(audio.notes[0].frequency);
    controller.stopAmbient();
    runTimers();
    expect(audio.notes).toHaveLength(1);
  });
});

describe("pentatonic UX sound integration", () => {
  it("pairs every warning and error cue with visible composer text and limits ambient to explicit opens", async () => {
    const source = await readFile(new URL("./content.ts", import.meta.url), "utf8");
    const lines = source.split("\n");
    const statusCues = lines.flatMap((line, index) => /chatUxSounds\.play\(.*(warning|error)/.test(line) ? [index] : []);
    expect(statusCues.length).toBeGreaterThanOrEqual(2);
    for (const index of statusCues) expect(lines[index - 1]).toContain("state.composerError =");
    const ambientStarts = lines.filter((line) => line.includes("chatUxSounds.startAmbient()"));
    expect(ambientStarts).toHaveLength(1);
    const open = source.slice(source.indexOf("export function open()"), source.indexOf("export async function stageLocalAttachment"));
    expect(open).toContain("chatUxSounds.startAmbient()");
    const close = source.slice(source.indexOf("function closeChatPanel()"), source.indexOf("function updateDockState()"));
    expect(close).toContain("chatUxSounds.stopAmbient()");
  });
});

it("keeps Calm silent without overwriting the user's sound preferences", () => {
  vi.stubGlobal("document", { documentElement: { getAttribute: () => "calm" } });
  try {
    const { controller, audio } = enabledController({ ambient: true });
    expect(controller.play("open")).toBe(false);
    controller.startAmbient();
    expect(controller.ambientActive).toBe(false);
    expect(controller.preferences.enabled).toBe(true);
    expect(audio.notes).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
