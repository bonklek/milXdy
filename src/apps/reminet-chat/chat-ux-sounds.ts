import { calmPresetActive } from "../../lib/audio-cue-volumes";
/**
 * Optional pentatonic generative UX sounds (#240), inspired by RemiNet v0.1's
 * UX-categorized cues on a pentatonic scale with slower ambient tones from the
 * same palette. Everything is synthesized with Web Audio at runtime: no audio
 * files are shipped or downloaded. Off by default; ambient is a separate opt-in.
 */

export const UX_SOUND_CATEGORIES = ["open", "close", "select", "success", "warning", "error"] as const;
export type UxSoundCategory = typeof UX_SOUND_CATEGORIES[number];

/** C major pentatonic (C D E G A) semitone offsets, rooted at C4. */
export const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9] as const;
export const PENTATONIC_ROOT_HZ = 261.63;

export type UxMotif = {
  /** Scale-step indexes: 0 = root, 5 = root one octave up, -5 = one octave down. */
  steps: readonly number[];
  stepSeconds: number;
  wave: OscillatorType;
  gain: number;
};

/** Documented palette: every cue is a short phrase drawn only from the scale. */
export const UX_SOUND_MOTIFS: Readonly<Record<UxSoundCategory, UxMotif>> = Object.freeze({
  open: { steps: [0, 2, 4], stepSeconds: 0.07, wave: "sine", gain: 0.7 },
  close: { steps: [4, 2, 0], stepSeconds: 0.07, wave: "sine", gain: 0.6 },
  select: { steps: [7], stepSeconds: 0.06, wave: "triangle", gain: 0.5 },
  success: { steps: [5, 7, 9], stepSeconds: 0.075, wave: "sine", gain: 0.75 },
  warning: { steps: [3, 3], stepSeconds: 0.09, wave: "triangle", gain: 0.6 },
  error: { steps: [1, -2], stepSeconds: 0.12, wave: "triangle", gain: 0.7 },
});

/** Slow ambient tones stay one octave below the cue register. */
export const UX_AMBIENT_STEPS = [-5, -4, -3, -2, -1, 0] as const;
export const UX_AMBIENT_TONE_SECONDS = 4;
export const UX_AMBIENT_GAP_MS = { min: 6_000, max: 11_000 } as const;
export const UX_CUE_MIN_GAP_MS = 140;
const UX_CATEGORY_MIN_GAP_MS = 400;

export function pentatonicFrequency(step: number, rootHz = PENTATONIC_ROOT_HZ): number {
  const octave = Math.floor(step / PENTATONIC_SEMITONES.length);
  const degree = ((step % PENTATONIC_SEMITONES.length) + PENTATONIC_SEMITONES.length) % PENTATONIC_SEMITONES.length;
  const semitones = octave * 12 + PENTATONIC_SEMITONES[degree];
  return Math.round(rootHz * 2 ** (semitones / 12) * 100) / 100;
}

export const UX_SOUND_KEYS = {
  enabled: "milxdy.reminetChat.uxSounds.enabled",
  volume: "milxdy.reminetChat.uxSounds.volume",
  ambient: "milxdy.reminetChat.uxSounds.ambient",
  ambientVolume: "milxdy.reminetChat.uxSounds.ambientVolume",
} as const;

export type UxSoundPreferences = { enabled: boolean; volume: number; ambient: boolean; ambientVolume: number };

export const DEFAULT_UX_SOUND_PREFERENCES: UxSoundPreferences = Object.freeze({
  enabled: false,
  volume: 0.5,
  ambient: false,
  ambientVolume: 0.3,
});

const DEFAULT_UX_SOUND_PREFERENCES_STORAGE: Record<string, unknown> = {
  [UX_SOUND_KEYS.enabled]: DEFAULT_UX_SOUND_PREFERENCES.enabled,
  [UX_SOUND_KEYS.volume]: DEFAULT_UX_SOUND_PREFERENCES.volume,
  [UX_SOUND_KEYS.ambient]: DEFAULT_UX_SOUND_PREFERENCES.ambient,
  [UX_SOUND_KEYS.ambientVolume]: DEFAULT_UX_SOUND_PREFERENCES.ambientVolume,
};

function cueVolume(value: unknown, fallback: number): number {
  const numeric = Number(value);
  return value !== null && value !== "" && Number.isFinite(numeric) ? Math.max(0, Math.min(2, numeric)) : fallback;
}

export function readUxSoundPreferences(stored: Record<string, unknown>): UxSoundPreferences {
  return {
    enabled: stored[UX_SOUND_KEYS.enabled] === true,
    volume: cueVolume(stored[UX_SOUND_KEYS.volume], DEFAULT_UX_SOUND_PREFERENCES.volume),
    ambient: stored[UX_SOUND_KEYS.ambient] === true,
    ambientVolume: cueVolume(stored[UX_SOUND_KEYS.ambientVolume], DEFAULT_UX_SOUND_PREFERENCES.ambientVolume),
  };
}

export type UxSoundEnvironment = {
  now(): number;
  /** Document hidden: no cues or ambient for background activity. */
  hidden(): boolean;
  /** prefers-reduced-motion: suppresses ambient tones and keeps cues to one note. */
  reducedMotion(): boolean;
  /** False until the page has had a user gesture (autoplay policy). */
  userActivated(): boolean;
  /** Activation-scoped timer; returns a cancel function. */
  setTimer(handler: () => void, delayMs: number): () => void;
  random(): number;
};

export function browserUxSoundEnvironment(setTimer: UxSoundEnvironment["setTimer"]): UxSoundEnvironment {
  return {
    now: () => Date.now(),
    hidden: () => document.hidden,
    reducedMotion: () => Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    userActivated: () => (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive !== false,
    setTimer,
    random: () => Math.random(),
  };
}

function scheduleNote(context: AudioContext, when: number, frequency: number, duration: number, wave: OscillatorType, peak: number, attack: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(frequency, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(when);
  oscillator.stop(when + duration + 0.02);
}

export class ChatUxSoundController {
  preferences: UxSoundPreferences = { ...DEFAULT_UX_SOUND_PREFERENCES };
  private lastCueAt = Number.NEGATIVE_INFINITY;
  private readonly lastCategoryAt = new Map<UxSoundCategory, number>();
  private ambientTimer: (() => void) | null = null;
  private ambientRequested = false;

  constructor(
    private readonly audioContext: () => AudioContext | null,
    private readonly env: UxSoundEnvironment,
  ) {}

  async load(readSync: (defaults: Record<string, unknown>) => Promise<Record<string, unknown>>): Promise<void> {
    const stored: Record<string, unknown> = await readSync(DEFAULT_UX_SOUND_PREFERENCES_STORAGE)
      .catch(() => ({}));
    this.preferences = readUxSoundPreferences(stored);
  }

  applyChanges(changes: Record<string, chrome.storage.StorageChange>): void {
    if (!Object.values(UX_SOUND_KEYS).some((key) => changes[key])) return;
    const merged: Record<string, unknown> = {
      [UX_SOUND_KEYS.enabled]: this.preferences.enabled,
      [UX_SOUND_KEYS.volume]: this.preferences.volume,
      [UX_SOUND_KEYS.ambient]: this.preferences.ambient,
      [UX_SOUND_KEYS.ambientVolume]: this.preferences.ambientVolume,
    };
    for (const key of Object.values(UX_SOUND_KEYS)) if (changes[key]) merged[key] = changes[key].newValue;
    this.preferences = readUxSoundPreferences(merged);
    if (!this.ambientAllowed()) this.stopAmbient(false);
  }

  /** Plays one category cue. Returns false when it stayed silent for any reason. */
  play(category: UxSoundCategory): boolean {
    const prefs = this.preferences;
    if (calmPresetActive() || !prefs.enabled || prefs.volume <= 0 || this.env.hidden() || !this.env.userActivated()) return false;
    const now = this.env.now();
    if (now - this.lastCueAt < UX_CUE_MIN_GAP_MS) return false;
    if (now - (this.lastCategoryAt.get(category) ?? Number.NEGATIVE_INFINITY) < UX_CATEGORY_MIN_GAP_MS) return false;
    const context = this.runningContext();
    if (!context) return false;
    this.lastCueAt = now;
    this.lastCategoryAt.set(category, now);
    const motif = UX_SOUND_MOTIFS[category];
    const steps = this.env.reducedMotion() ? motif.steps.slice(0, 1) : motif.steps;
    const start = context.currentTime + 0.01;
    steps.forEach((step, index) => {
      scheduleNote(context, start + index * motif.stepSeconds, pentatonicFrequency(step), motif.stepSeconds, motif.wave, prefs.volume * 0.07 * motif.gain, 0.01);
    });
    return true;
  }

  /** Call only from an explicit user action (opening the chat). */
  startAmbient(): void {
    this.ambientRequested = true;
    if (this.ambientTimer === null && this.ambientAllowed()) this.queueAmbient(800);
  }

  stopAmbient(clearRequest = true): void {
    if (clearRequest) this.ambientRequested = false;
    this.ambientTimer?.();
    this.ambientTimer = null;
  }

  get ambientActive(): boolean {
    return this.ambientTimer !== null;
  }

  private ambientAllowed(): boolean {
    const prefs = this.preferences;
    return !calmPresetActive() && prefs.enabled && prefs.ambient && prefs.ambientVolume > 0 && !this.env.reducedMotion();
  }

  private queueAmbient(delayMs: number): void {
    this.ambientTimer = this.env.setTimer(() => {
      this.ambientTimer = null;
      if (!this.ambientRequested || !this.ambientAllowed()) return;
      if (!this.env.hidden()) this.playAmbientTone();
      const span = UX_AMBIENT_GAP_MS.max - UX_AMBIENT_GAP_MS.min;
      this.queueAmbient(UX_AMBIENT_GAP_MS.min + Math.floor(this.env.random() * span));
    }, delayMs);
  }

  private playAmbientTone(): void {
    const context = this.runningContext();
    if (!context) return;
    const step = UX_AMBIENT_STEPS[Math.floor(this.env.random() * UX_AMBIENT_STEPS.length) % UX_AMBIENT_STEPS.length];
    const peak = this.preferences.ambientVolume * 0.025;
    scheduleNote(context, context.currentTime + 0.05, pentatonicFrequency(step), UX_AMBIENT_TONE_SECONDS, "sine", peak, 1.2);
  }

  /** Never queues notes into a suspended (autoplay-blocked) context: skip instead of bursting later. */
  private runningContext(): AudioContext | null {
    let context: AudioContext | null = null;
    try {
      context = this.audioContext();
    } catch {
      return null;
    }
    if (!context) return null;
    if (context.state === "running") return context;
    void context.resume?.().catch(() => undefined);
    return null;
  }
}
