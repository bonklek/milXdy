/**
 * Local-only usage statistics for the opt-in Usage Monitor.
 *
 * Records contain only local calendar-day keys, durations, session counts, and
 * threshold timestamps. They never contain URLs, handles, post text, media, or
 * account identifiers.
 */

export const USAGE_ENABLED_KEY = "milxdy.usageMonitor.enabled";
export const USAGE_SESSION_MINUTES_KEY = "milxdy.usageMonitor.sessionMinutes";
export const USAGE_DAILY_MINUTES_KEY = "milxdy.usageMonitor.dailyMinutes";
export const USAGE_NUDGES_KEY = "milxdy.usageMonitor.nudges";
export const USAGE_PRESET_KEY = "milxdy.usageMonitor.preset";
export const USAGE_STATS_KEY = "milxdy.usageMonitor.stats";
export const USAGE_STATE_KEY = "milxdy.usageMonitor.state";

export const USAGE_RETENTION_DAYS = 14;
export const USAGE_IDLE_MS = 90_000;
export const USAGE_SESSION_GAP_MS = 15 * 60_000;
export const USAGE_SNOOZE_MS = 15 * 60_000;
export const MAX_THRESHOLD_EVENTS_PER_DAY = 24;

export const USAGE_PRESETS = ["none", "grayscale", "soften", "hideMedia", "dimFeed", "calm"] as const;
export type UsagePreset = typeof USAGE_PRESETS[number];
export type UsageThresholdKind = "session" | "daily";

export const USAGE_PRESET_LABELS: Record<UsagePreset, string> = {
  none: "None",
  grayscale: "Grayscale page",
  soften: "Soften feed visuals",
  hideMedia: "Hide images and videos",
  dimFeed: "De-emphasize feed posts",
  calm: "Calm milXdy animations and sounds",
};

export type UsageSettings = {
  sessionMinutes: number;
  dailyMinutes: number;
  nudges: boolean;
  preset: UsagePreset;
};

export const DEFAULT_USAGE_SETTINGS: UsageSettings = {
  sessionMinutes: 45,
  dailyMinutes: 120,
  nudges: true,
  preset: "none",
};

export type UsageThresholdEvent = { kind: UsageThresholdKind; at: number };

export type UsageDay = {
  activeMs: number;
  scrollMs: number;
  sessions: number;
  thresholds: UsageThresholdEvent[];
};

export type UsageStats = { version: 1; days: Record<string, UsageDay> };

export type UsageSession = {
  id: string;
  startedAt: number;
  lastActiveAt: number;
  activeMs: number;
  scrollMs: number;
};

export type UsageState = {
  session: UsageSession | null;
  /** Session id whose session threshold has already been recorded. */
  sessionThresholdFor: string | null;
  /** Day key whose daily threshold has already been recorded. */
  dailyThresholdFor: string | null;
  /** Snoozed reminder time; null when no reminder is pending. */
  remindAt: number | null;
  /** Day key on which nudges were paused by the user. */
  pausedDay: string | null;
  /** Session id for which the user restored the engagement preset. */
  presetReleasedSession: string | null;
};

export function emptyStats(): UsageStats {
  return { version: 1, days: {} };
}

export function emptyDay(): UsageDay {
  return { activeMs: 0, scrollMs: 0, sessions: 0, thresholds: [] };
}

export function emptyState(): UsageState {
  return {
    session: null,
    sessionThresholdFor: null,
    dailyThresholdFor: null,
    remindAt: null,
    pausedDay: null,
    presetReleasedSession: null,
  };
}

/** Local calendar day, e.g. 2026-10-22. */
export function dayKey(time: number): string {
  const date = new Date(time);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function normalizeSettings(raw: Record<string, unknown>): UsageSettings {
  return {
    sessionMinutes: clampMinutes(raw[USAGE_SESSION_MINUTES_KEY], 480, DEFAULT_USAGE_SETTINGS.sessionMinutes),
    dailyMinutes: clampMinutes(raw[USAGE_DAILY_MINUTES_KEY], 1440, DEFAULT_USAGE_SETTINGS.dailyMinutes),
    nudges: typeof raw[USAGE_NUDGES_KEY] === "boolean" ? raw[USAGE_NUDGES_KEY] as boolean : DEFAULT_USAGE_SETTINGS.nudges,
    preset: normalizePreset(raw[USAGE_PRESET_KEY]),
  };
}

export function normalizePreset(value: unknown): UsagePreset {
  return (USAGE_PRESETS as readonly unknown[]).includes(value) ? value as UsagePreset : "none";
}

function clampMinutes(value: unknown, max: number, fallback: number): number {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(max, Math.round(numeric)));
}

function finiteMs(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Accepts only the documented shape; anything else is dropped. */
export function normalizeStats(raw: unknown): UsageStats {
  const stats = emptyStats();
  const days = raw && typeof raw === "object" ? (raw as { days?: unknown }).days : null;
  if (!days || typeof days !== "object") return stats;
  for (const [key, value] of Object.entries(days as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== "object") continue;
    const day = value as Partial<UsageDay>;
    stats.days[key] = {
      activeMs: finiteMs(day.activeMs),
      scrollMs: finiteMs(day.scrollMs),
      sessions: Math.floor(finiteMs(day.sessions)),
      thresholds: Array.isArray(day.thresholds)
        ? day.thresholds
          .filter((event): event is UsageThresholdEvent => Boolean(event)
            && (event.kind === "session" || event.kind === "daily")
            && finiteMs(event.at) > 0)
          .slice(-MAX_THRESHOLD_EVENTS_PER_DAY)
          .map((event) => ({ kind: event.kind, at: event.at }))
        : [],
    };
  }
  return stats;
}

export function normalizeState(raw: unknown): UsageState {
  const state = emptyState();
  if (!raw || typeof raw !== "object") return state;
  const value = raw as Partial<UsageState>;
  const session = value.session;
  if (session && typeof session === "object" && typeof session.id === "string" && finiteMs(session.startedAt) > 0) {
    state.session = {
      id: session.id,
      startedAt: session.startedAt,
      lastActiveAt: finiteMs(session.lastActiveAt) || session.startedAt,
      activeMs: finiteMs(session.activeMs),
      scrollMs: finiteMs(session.scrollMs),
    };
  }
  state.sessionThresholdFor = typeof value.sessionThresholdFor === "string" ? value.sessionThresholdFor : null;
  state.dailyThresholdFor = typeof value.dailyThresholdFor === "string" ? value.dailyThresholdFor : null;
  state.remindAt = finiteMs(value.remindAt) || null;
  state.pausedDay = typeof value.pausedDay === "string" ? value.pausedDay : null;
  state.presetReleasedSession = typeof value.presetReleasedSession === "string" ? value.presetReleasedSession : null;
  return state;
}

/** Adds every day in `delta` onto `base` without mutating either. */
export function mergeStats(base: UsageStats, delta: UsageStats): UsageStats {
  const merged = emptyStats();
  for (const [key, day] of Object.entries(base.days)) merged.days[key] = { ...day, thresholds: [...day.thresholds] };
  for (const [key, day] of Object.entries(delta.days)) {
    const target = merged.days[key] ?? emptyDay();
    merged.days[key] = {
      activeMs: target.activeMs + day.activeMs,
      scrollMs: target.scrollMs + day.scrollMs,
      sessions: target.sessions + day.sessions,
      thresholds: [...target.thresholds, ...day.thresholds].slice(-MAX_THRESHOLD_EVENTS_PER_DAY),
    };
  }
  return merged;
}

/** Keeps only the most recent retention window, counted from `now`. */
export function pruneStats(stats: UsageStats, now: number, retentionDays = USAGE_RETENTION_DAYS): UsageStats {
  const keep = new Set<string>();
  for (let offset = 0; offset < retentionDays; offset += 1) keep.add(dayKey(shiftDays(now, -offset)));
  const pruned = emptyStats();
  for (const [key, day] of Object.entries(stats.days)) if (keep.has(key)) pruned.days[key] = day;
  return pruned;
}

export function recentDays(stats: UsageStats, now: number, count = 7): Array<{ day: string } & UsageDay> {
  return Array.from({ length: count }, (_, offset) => {
    const key = dayKey(shiftDays(now, -offset));
    return { day: key, ...(stats.days[key] ?? emptyDay()) };
  });
}

function shiftDays(time: number, days: number): number {
  const date = new Date(time);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function formatMinutes(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function nudgeMessage(kind: UsageThresholdKind | "reminder", minutes: number): string {
  if (kind === "daily") return `You've spent about ${minutes} min on X today. No pressure, just a gentle check-in.`;
  if (kind === "reminder") return `Still scrolling: about ${minutes} min this session. Maybe a good moment to wrap up?`;
  return `Heads up: this session has been about ${minutes} min. Maybe a stretch or a sip of water?`;
}
