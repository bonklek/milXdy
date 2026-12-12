import { AudioCueVolumes } from "../../lib/audio-cue-volumes";
import { playPokeTone, playTone } from "./chat-sound-synthesis";
import { clampVolume } from "./chat-value-format";

/** Injected sync-settings reader so this module never touches browser storage directly. */
export type SyncSettingsReader = (defaults: Record<string, unknown>) => Promise<Record<string, unknown>>;

export type ChatSoundKind = "send" | "react" | "reactToMe" | "message" | "poke";

export const CHAT_SOUND_KEYS = {
  enabled: "milxdy.reminetChat.sounds.enabled",
  volume: "milxdy.reminetChat.sounds.volume",
  send: "milxdy.reminetChat.sounds.send",
  react: "milxdy.reminetChat.sounds.react",
  reactToMe: "milxdy.reminetChat.sounds.reactToMe",
  message: "milxdy.reminetChat.sounds.message",
  poke: "milxdy.reminetChat.sounds.poke",
} as const;

export type ChatSoundPreferences = {
  enabled: boolean;
  volume: number;
} & Record<ChatSoundKind, boolean>;

export const DEFAULT_CHAT_SOUND_PREFERENCES: ChatSoundPreferences = Object.freeze({
  enabled: true,
  volume: 0.55,
  send: true,
  react: true,
  reactToMe: true,
  message: true,
  poke: true,
});

const CUE_FOR_KIND = { send: "chatSend", react: "chatReact", reactToMe: "chatReactToMe", message: "chatMessage", poke: "chatPoke" } as const;
const SOUND_KINDS = Object.keys(CUE_FOR_KIND) as ChatSoundKind[];

export function chatSoundStorageDefaults(): Record<string, unknown> {
  return {
    [CHAT_SOUND_KEYS.enabled]: DEFAULT_CHAT_SOUND_PREFERENCES.enabled,
    [CHAT_SOUND_KEYS.volume]: DEFAULT_CHAT_SOUND_PREFERENCES.volume,
    ...Object.fromEntries(SOUND_KINDS.map((kind) => [CHAT_SOUND_KEYS[kind], true])),
  };
}

export function readChatSoundPreferences(stored: Record<string, unknown>): ChatSoundPreferences {
  return {
    enabled: stored[CHAT_SOUND_KEYS.enabled] !== false,
    volume: clampVolume(stored[CHAT_SOUND_KEYS.volume]),
    ...Object.fromEntries(SOUND_KINDS.map((kind) => [kind, stored[CHAT_SOUND_KEYS[kind]] !== false])) as Record<ChatSoundKind, boolean>,
  };
}

export function applyChatSoundChanges(
  current: ChatSoundPreferences,
  changes: Record<string, chrome.storage.StorageChange>,
): ChatSoundPreferences {
  const next = { ...current };
  if (changes[CHAT_SOUND_KEYS.enabled]) next.enabled = changes[CHAT_SOUND_KEYS.enabled].newValue !== false;
  if (changes[CHAT_SOUND_KEYS.volume]) next.volume = clampVolume(changes[CHAT_SOUND_KEYS.volume].newValue);
  for (const kind of SOUND_KINDS) {
    if (changes[CHAT_SOUND_KEYS[kind]]) next[kind] = changes[CHAT_SOUND_KEYS[kind]].newValue !== false;
  }
  return next;
}

/** Lazily creates one page AudioContext; returns null when Web Audio is unavailable. */
export function createLazyAudioContext(host: Window & typeof globalThis = window): () => AudioContext | null {
  let context: AudioContext | null = null;
  return () => {
    if (context) return context;
    const Ctor = host.AudioContext || (host as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      context = new Ctor();
    } catch {
      return null;
    }
    return context;
  };
}

export class ChatSoundController {
  preferences: ChatSoundPreferences = { ...DEFAULT_CHAT_SOUND_PREFERENCES };
  readonly cueVolumes = new AudioCueVolumes(Object.values(CUE_FOR_KIND));

  constructor(readonly audioContext: () => AudioContext | null) {}

  /** Loads chat sound preferences alongside any extra sync keys the caller needs. */
  async load(readSync: SyncSettingsReader, extraDefaults: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const stored: Record<string, unknown> = await readSync({ ...chatSoundStorageDefaults(), ...extraDefaults })
      .catch(() => ({}));
    this.preferences = readChatSoundPreferences(stored);
    return stored;
  }

  applyChanges(changes: Record<string, chrome.storage.StorageChange>): void {
    this.preferences = applyChatSoundChanges(this.preferences, changes);
  }

  play(kind: ChatSoundKind): void {
    const prefs = this.preferences;
    if (!prefs.enabled || prefs.volume <= 0 || !prefs[kind]) return;
    const volume = prefs.volume * this.cueVolumes.get(CUE_FOR_KIND[kind]);
    if (volume <= 0) return;
    const context = this.audioContext();
    if (!context) return;
    if (context.state === "suspended") void context.resume().catch(() => undefined);
    const now = context.currentTime + 0.01;
    if (kind === "send") playTone(context, now, [520, 700], 0.055, "triangle", 0.8, volume);
    if (kind === "react") playTone(context, now, [860, 620], 0.045, "square", 0.45, volume);
    if (kind === "reactToMe") playTone(context, now, [480, 720, 960], 0.05, "sine", 0.75, volume);
    if (kind === "message") playTone(context, now, [660, 880], 0.065, "sine", 0.65, volume);
    if (kind === "poke") playPokeTone(context, now, volume);
  }
}
