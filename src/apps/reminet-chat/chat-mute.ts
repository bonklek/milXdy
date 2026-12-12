/**
 * reminet-mute add-on policy (#238).
 *
 * Behavior is adapted from veryretarted/reminet-mute v0.13.0 (CC0-1.0,
 * commit 69a9c662117f8b984d7f673a1d73769dc95f839a): local-only handle mutes and
 * contains/whole-word keyword blocks for RemiNet global chat. The upstream
 * "Remove coal" preset, stats, replacement modes, import/export, and network-free
 * popup are intentionally not adopted. Preferences live in one
 * chrome.storage.local record shared by the milXdy chat popout (X) and the
 * RemiliaNET site bridge, so both surfaces observe the same state.
 */

export const CHAT_MUTE_STORAGE_KEY = "milxdy.reminetChat.mute.v1";
export const CHAT_MUTE_MAX_HANDLES = 500;
export const CHAT_MUTE_MAX_KEYWORDS = 200;
export const CHAT_MUTE_MAX_KEYWORD_LENGTH = 80;

export type ChatMuteKeyword = { text: string; partial: boolean };

export type ChatMutePreferences = {
  version: 1;
  /** Add-on enabled. Off by default; disabling never deletes lists. */
  enabled: boolean;
  /** Temporary pause while keeping the add-on enabled. */
  paused: boolean;
  handles: string[];
  keywords: ChatMuteKeyword[];
};

export const DEFAULT_CHAT_MUTE_PREFERENCES: ChatMutePreferences = Object.freeze({
  version: 1,
  enabled: false,
  paused: false,
  handles: [],
  keywords: [],
}) as ChatMutePreferences;

export type ChatMuteCandidate = { handle?: string | null; body?: string | null };

export function normalizeMuteHandle(value: unknown): string {
  const clean = String(value ?? "").trim().replace(/^[~@]+/, "").toLowerCase();
  return /^[a-z0-9_.-]{1,64}$/.test(clean) ? clean : "";
}

export function normalizeMuteKeyword(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, CHAT_MUTE_MAX_KEYWORD_LENGTH);
}

export function normalizeChatMutePreferences(value: unknown): ChatMutePreferences {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const handles = Array.isArray(record.handles) ? record.handles : [];
  const keywords = Array.isArray(record.keywords) ? record.keywords : [];
  const seenKeywords = new Set<string>();
  return {
    version: 1,
    enabled: record.enabled === true,
    paused: record.paused === true,
    handles: Array.from(new Set(handles.map(normalizeMuteHandle).filter(Boolean))).slice(0, CHAT_MUTE_MAX_HANDLES),
    keywords: keywords.flatMap((entry): ChatMuteKeyword[] => {
      const raw = typeof entry === "string" ? { text: entry, partial: true } : entry as Record<string, unknown> | null;
      const text = normalizeMuteKeyword(raw?.text);
      if (!text || seenKeywords.has(text)) return [];
      seenKeywords.add(text);
      return [{ text, partial: raw?.partial !== false }];
    }).slice(0, CHAT_MUTE_MAX_KEYWORDS),
  };
}

export function chatMuteIsFiltering(preferences: ChatMutePreferences): boolean {
  return preferences.enabled && !preferences.paused
    && (preferences.handles.length > 0 || preferences.keywords.length > 0);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function keywordMatches(body: string, keyword: ChatMuteKeyword): boolean {
  const text = body.toLowerCase();
  if (keyword.partial) return text.includes(keyword.text);
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRegExp(keyword.text)}(?=$|[^\\p{L}\\p{N}_])`, "u").test(text);
}

export type ChatMuteReason = "handle" | "keyword";

export function chatMuteReason(preferences: ChatMutePreferences, candidate: ChatMuteCandidate): ChatMuteReason | null {
  if (!chatMuteIsFiltering(preferences)) return null;
  const handle = normalizeMuteHandle(candidate.handle);
  if (handle && preferences.handles.includes(handle)) return "handle";
  const body = String(candidate.body ?? "");
  if (body && preferences.keywords.some((keyword) => keywordMatches(body, keyword))) return "keyword";
  return null;
}

export function withMutedHandle(preferences: ChatMutePreferences, handle: unknown, muted: boolean): ChatMutePreferences {
  const clean = normalizeMuteHandle(handle);
  if (!clean) return preferences;
  const handles = preferences.handles.filter((item) => item !== clean);
  return normalizeChatMutePreferences({ ...preferences, handles: muted ? [...handles, clean] : handles });
}

export function withKeyword(preferences: ChatMutePreferences, text: unknown, partial: boolean | null): ChatMutePreferences {
  const clean = normalizeMuteKeyword(text);
  if (!clean) return preferences;
  const keywords = preferences.keywords.filter((item) => item.text !== clean);
  return normalizeChatMutePreferences({ ...preferences, keywords: partial === null ? keywords : [...keywords, { text: clean, partial }] });
}

export type ChatMuteStorage = {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
};

export async function readChatMutePreferences(storage: ChatMuteStorage): Promise<ChatMutePreferences> {
  try {
    const stored = await storage.get(CHAT_MUTE_STORAGE_KEY);
    return normalizeChatMutePreferences(stored[CHAT_MUTE_STORAGE_KEY]);
  } catch {
    return { ...DEFAULT_CHAT_MUTE_PREFERENCES };
  }
}

export async function writeChatMutePreferences(storage: ChatMuteStorage, preferences: ChatMutePreferences): Promise<boolean> {
  try {
    await storage.set({ [CHAT_MUTE_STORAGE_KEY]: normalizeChatMutePreferences(preferences) });
    return true;
  } catch {
    return false;
  }
}

export function chatMuteSummary(preferences: ChatMutePreferences, hiddenCount: number): string {
  if (!preferences.enabled) return "Mute add-on off";
  if (preferences.paused) return "Mute paused: showing everyone";
  const rules = preferences.handles.length + preferences.keywords.length;
  if (rules === 0) return "Mute on: no users or keywords yet";
  return `Mute on: ${hiddenCount} hidden`;
}
