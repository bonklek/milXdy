import type { AppRuntimeScheduler } from "../../platform/app-sdk/app-platform";

/** Live refresh never runs faster than this, regardless of stored preferences. */
export const LIVE_MIN_INTERVAL_MS = 30_000;
/** Consecutive failures (offline, 429, 5xx) back off up to this delay. */
export const LIVE_MAX_BACKOFF_MS = 5 * 60_000;

export type LivePollerOptions = {
  scheduler: Pick<AppRuntimeScheduler, "timeout">;
  /** Performs one bounded refresh; resolves false (or rejects) on failure. */
  run: () => Promise<boolean>;
  isVisible: () => boolean;
  now?: () => number;
};

/**
 * Single-flight, visibility-aware polling. A new tick is scheduled only after
 * the previous refresh settles, hidden tabs skip ticks until visible again, and
 * failures back off exponentially up to LIVE_MAX_BACKOFF_MS.
 */
export class LivePoller {
  private readonly options: LivePollerOptions;
  private readonly now: () => number;
  private active = false;
  private intervalMs = 0;
  private cancelTimer: (() => void) | null = null;
  private inFlight: Promise<void> | null = null;
  private pausedHidden = false;
  private failures = 0;
  private lastRunAt = 0;
  private disposed = false;

  constructor(options: LivePollerOptions) {
    this.options = options;
    this.now = options.now || Date.now;
  }

  get consecutiveFailures(): number {
    return this.failures;
  }

  get running(): boolean {
    return this.inFlight !== null;
  }

  /** Idempotent; safe to call on every render. intervalMs <= 0 turns live refresh off. */
  configure(active: boolean, intervalMs: number): void {
    const nextInterval = intervalMs > 0 ? Math.max(LIVE_MIN_INTERVAL_MS, intervalMs) : 0;
    const changed = active !== this.active || nextInterval !== this.intervalMs;
    this.active = active;
    this.intervalMs = nextInterval;
    if (!this.enabled) {
      this.clearTimer();
      this.pausedHidden = false;
      return;
    }
    if (this.inFlight || this.pausedHidden || (this.cancelTimer && !changed)) return;
    const elapsed = this.now() - this.lastRunAt;
    this.schedule(Math.max(0, this.nextDelay() - elapsed));
  }

  /** Runs immediately (manual refresh). Joins an in-flight refresh instead of overlapping it. */
  runNow(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    this.clearTimer();
    this.pausedHidden = false;
    const request = Promise.resolve()
      .then(() => this.options.run())
      .then((ok) => { this.failures = ok ? 0 : this.failures + 1; }, () => { this.failures += 1; })
      .finally(() => {
        this.inFlight = null;
        this.lastRunAt = this.now();
        this.schedule(this.nextDelay());
      });
    this.inFlight = request;
    return request;
  }

  handleVisibilityChange(): void {
    if (!this.pausedHidden || !this.enabled || !this.options.isVisible()) return;
    this.pausedHidden = false;
    this.schedule(0);
  }

  dispose(): void {
    this.disposed = true;
    this.active = false;
    this.clearTimer();
  }

  private get enabled(): boolean {
    return !this.disposed && this.active && this.intervalMs > 0;
  }

  private nextDelay(): number {
    if (!this.failures) return this.intervalMs;
    return Math.min(LIVE_MAX_BACKOFF_MS, this.intervalMs * 2 ** Math.min(this.failures, 4));
  }

  private schedule(delayMs: number): void {
    this.clearTimer();
    if (!this.enabled) return;
    this.cancelTimer = this.options.scheduler.timeout(() => {
      this.cancelTimer = null;
      if (!this.enabled) return;
      if (!this.options.isVisible()) {
        this.pausedHidden = true;
        return;
      }
      void this.runNow();
    }, delayMs);
  }

  private clearTimer(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
  }
}
