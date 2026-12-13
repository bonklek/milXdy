import {
  USAGE_IDLE_MS,
  USAGE_SESSION_GAP_MS,
  USAGE_SNOOZE_MS,
  dayKey,
  emptyDay,
  emptyState,
  emptyStats,
  mergeStats,
  pruneStats,
  recentDays,
  type UsageDay,
  type UsagePreset,
  type UsageSession,
  type UsageSettings,
  type UsageState,
  type UsageStats,
  type UsageThresholdKind,
} from "./model";

export type UsageNudge = {
  kind: UsageThresholdKind | "reminder";
  minutes: number;
};

export type UsageSnapshot = {
  today: UsageDay;
  session: UsageSession | null;
  recent: Array<{ day: string } & UsageDay>;
  settings: UsageSettings;
  activePreset: UsagePreset | null;
  remindAt: number | null;
  pausedToday: boolean;
};

export type UsageMonitorDeps = {
  now: () => number;
  /** True only while this tab is visible and focused, so parallel tabs do not double count. */
  isForeground: () => boolean;
  loadStats: () => Promise<UsageStats>;
  loadState: () => Promise<UsageState>;
  saveStats: (stats: UsageStats) => Promise<void>;
  saveState: (state: UsageState) => Promise<void>;
  showNudge: (nudge: UsageNudge) => void;
  hideNudge: () => void;
  applyPreset: (preset: UsagePreset | null) => void;
  onUpdate?: (snapshot: UsageSnapshot) => void;
  /** Activation-scoped one-shot timer (context.scheduler.timeout); returns a cancel function. */
  schedule: (callback: () => void, delayMs: number) => () => void;
  tickMs: number;
  flushMs?: number;
};

export function createUsageMonitor(deps: UsageMonitorDeps, settings: UsageSettings): UsageMonitor {
  return new UsageMonitor(deps, settings);
}

/**
 * DOM-free usage controller. The content layer supplies foreground detection,
 * storage, and view callbacks; this class owns time accounting, thresholds,
 * nudge/snooze state, and preset activation.
 */
export class UsageMonitor {
  private base = emptyStats();
  /** This tab's unsaved additions; flushed by re-reading storage so tabs never overwrite each other. */
  private pending = emptyStats();
  private state = emptyState();
  private isRunning = false;
  private timers = new Map<string, () => void>();
  private lastTickAt = 0;
  private lastInputAt = 0;
  private lastScrollAt = 0;
  private wasForeground = false;
  private activePreset: UsagePreset | null = null;
  private nudgeVisible = false;
  private flushing: Promise<void> = Promise.resolve();
  private stateDirty = false;

  constructor(private readonly deps: UsageMonitorDeps, private settings: UsageSettings) {}

  get running(): boolean {
    return this.isRunning;
  }

  private generation = 0;

  async start(): Promise<void> {
    if (this.isRunning) return;
    const generation = ++this.generation;
    const [stats, state] = await Promise.all([this.deps.loadStats(), this.deps.loadState()]);
    if (this.isRunning || generation !== this.generation) return;
    const now = this.deps.now();
    this.base = pruneStats(stats, now);
    this.state = state;
    this.isRunning = true;
    this.lastTickAt = now;
    this.lastInputAt = now;
    this.wasForeground = this.deps.isForeground();
    this.repeat("tick", this.deps.tickMs, () => this.tick());
    this.repeat("flush", this.deps.flushMs ?? 30_000, () => { void this.flush(); });
    this.refreshPreset();
    this.emit();
  }

  async stop(): Promise<void> {
    this.generation++;
    if (!this.isRunning) return;
    this.isRunning = false;
    for (const cancel of this.timers.values()) cancel();
    this.timers.clear();
    this.hideNudge();
    this.refreshPreset();
    await this.flush();
  }

  noteActivity(kind: "input" | "scroll"): void {
    const now = this.deps.now();
    this.lastInputAt = now;
    if (kind === "scroll") this.lastScrollAt = now;
  }

  tick(): void {
    if (!this.isRunning) return;
    const now = this.deps.now();
    const elapsed = Math.max(0, Math.min(now - this.lastTickAt, this.deps.tickMs * 2));
    this.lastTickAt = now;
    const foreground = this.deps.isForeground();
    if (foreground && !this.wasForeground) this.lastInputAt = Math.max(this.lastInputAt, now);
    this.wasForeground = foreground;
    if (foreground && now - this.lastInputAt <= USAGE_IDLE_MS && elapsed > 0) {
      this.accumulate(now, elapsed);
      this.evaluate(now);
    }
    this.refreshPreset();
    this.emit();
  }

  snapshot(): UsageSnapshot {
    const now = this.deps.now();
    const merged = this.stats();
    return {
      today: merged.days[dayKey(now)] ?? emptyDay(),
      session: this.state.session ? { ...this.state.session } : null,
      recent: recentDays(merged, now),
      settings: this.settings,
      activePreset: this.activePreset,
      remindAt: this.state.remindAt,
      pausedToday: this.state.pausedDay === dayKey(now),
    };
  }

  updateSettings(next: UsageSettings): void {
    this.settings = next;
    if (!next.nudges) this.hideNudge();
    this.refreshPreset();
    this.emit();
  }

  /** Applies a storage change from another tab or an Apps & Features reset. */
  replaceStats(next: UsageStats): void {
    this.base = next;
    if (Object.keys(next.days).length === 0) this.pending = emptyStats();
    this.emit();
  }

  dismissNudge(): void {
    this.updateState({ remindAt: null });
  }

  snoozeNudge(ms = USAGE_SNOOZE_MS): void {
    this.updateState({ remindAt: this.deps.now() + ms });
  }

  pauseToday(): void {
    this.updateState({ pausedDay: dayKey(this.deps.now()), remindAt: null });
  }

  resumeNudges(): void {
    this.updateState({ pausedDay: null }, false);
  }

  restorePreset(): void {
    const session = this.state.session ?? this.ensureSession(this.deps.now());
    this.updateState({ presetReleasedSession: session.id }, false);
    this.refreshPreset();
    this.emit();
  }

  async resetStats(): Promise<void> {
    this.base = emptyStats();
    this.pending = emptyStats();
    this.state = emptyState();
    this.stateDirty = false;
    this.hideNudge();
    this.refreshPreset();
    await this.flushing;
    await this.deps.saveStats(this.base);
    await this.deps.saveState(this.state);
    this.emit();
  }

  flush(): Promise<void> {
    this.flushing = this.flushing.then(() => this.writePending());
    return this.flushing;
  }

  private async writePending(): Promise<void> {
    const delta = this.pending;
    const saveState = this.stateDirty;
    this.pending = emptyStats();
    this.stateDirty = false;
    if (Object.keys(delta.days).length > 0) {
      try {
        this.base = pruneStats(mergeStats(await this.deps.loadStats(), delta), this.deps.now());
        await this.deps.saveStats(this.base);
      } catch {
        this.pending = mergeStats(delta, this.pending);
      }
    }
    if (saveState) await this.deps.saveState(this.state).catch(() => { this.stateDirty = true; });
  }

  private repeat(name: string, delayMs: number, callback: () => void): void {
    this.timers.set(name, this.deps.schedule(() => {
      if (!this.isRunning) return;
      callback();
      this.repeat(name, delayMs, callback);
    }, delayMs));
  }

  private updateState(patch: Partial<UsageState>, hide = true): void {
    if (hide) this.hideNudge();
    this.state = { ...this.state, ...patch };
    this.stateDirty = true;
    this.emit();
  }

  private stats(): UsageStats {
    return mergeStats(this.base, this.pending);
  }

  private pendingDay(key: string): UsageDay {
    this.pending.days[key] ??= emptyDay();
    return this.pending.days[key];
  }

  private todayActiveMs(now: number): number {
    return this.stats().days[dayKey(now)]?.activeMs ?? 0;
  }

  private ensureSession(now: number): UsageSession {
    const current = this.state.session;
    if (current && now - current.lastActiveAt <= USAGE_SESSION_GAP_MS) return current;
    const session: UsageSession = { id: `s${now.toString(36)}`, startedAt: now, lastActiveAt: now, activeMs: 0, scrollMs: 0 };
    this.state.session = session;
    this.state.remindAt = null;
    this.pendingDay(dayKey(now)).sessions += 1;
    this.stateDirty = true;
    return session;
  }

  private accumulate(now: number, elapsed: number): void {
    const session = this.ensureSession(now - elapsed);
    const day = this.pendingDay(dayKey(now));
    day.activeMs += elapsed;
    session.activeMs += elapsed;
    session.lastActiveAt = now;
    if (now - this.lastScrollAt <= this.deps.tickMs * 1.5) {
      day.scrollMs += elapsed;
      session.scrollMs += elapsed;
    }
    this.stateDirty = true;
  }

  private crossedThresholds(now: number): UsageThresholdKind[] {
    const { session } = this.state;
    const today = dayKey(now);
    const crossed: UsageThresholdKind[] = [];
    if (session && this.settings.sessionMinutes > 0 && session.activeMs >= this.settings.sessionMinutes * 60_000 && this.state.sessionThresholdFor !== session.id) {
      this.state.sessionThresholdFor = session.id;
      crossed.push("session");
    }
    if (this.settings.dailyMinutes > 0 && this.todayActiveMs(now) >= this.settings.dailyMinutes * 60_000 && this.state.dailyThresholdFor !== today) {
      this.state.dailyThresholdFor = today;
      crossed.push("daily");
    }
    for (const kind of crossed) this.pendingDay(today).thresholds.push({ kind, at: now });
    return crossed;
  }

  private evaluate(now: number): void {
    const crossed = this.crossedThresholds(now);
    if (crossed.length) {
      const kind: UsageThresholdKind = crossed.includes("daily") ? "daily" : "session";
      this.state.remindAt = null;
      this.maybeShowNudge({ kind, minutes: this.minutesFor(kind, now) });
      return;
    }
    if (this.state.remindAt !== null && now >= this.state.remindAt && this.thresholdReached(now)) {
      this.state.remindAt = null;
      this.maybeShowNudge({ kind: "reminder", minutes: this.minutesFor("session", now) });
    }
  }

  private minutesFor(kind: UsageThresholdKind, now: number): number {
    const ms = kind === "daily" ? this.todayActiveMs(now) : this.state.session?.activeMs ?? 0;
    return Math.floor(ms / 60_000);
  }

  private thresholdReached(now: number): boolean {
    const { session } = this.state;
    return Boolean(session && this.state.sessionThresholdFor === session.id) || this.state.dailyThresholdFor === dayKey(now);
  }

  private maybeShowNudge(nudge: UsageNudge): void {
    const now = this.deps.now();
    if (!this.settings.nudges || this.state.pausedDay === dayKey(now)) return;
    if (this.state.remindAt !== null && now < this.state.remindAt) return;
    this.nudgeVisible = true;
    this.deps.showNudge(nudge);
  }

  private hideNudge(): void {
    if (!this.nudgeVisible) return;
    this.nudgeVisible = false;
    this.deps.hideNudge();
  }

  private refreshPreset(): void {
    const { session } = this.state;
    const released = Boolean(session && this.state.presetReleasedSession === session.id);
    const next = this.isRunning && this.settings.preset !== "none" && this.thresholdReached(this.deps.now()) && !released
      ? this.settings.preset
      : null;
    if (next === this.activePreset) return;
    this.activePreset = next;
    this.deps.applyPreset(next);
  }

  private emit(): void {
    this.deps.onUpdate?.(this.snapshot());
  }
}
