import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRuntimeScheduler } from "../../platform/app-sdk/app-platform";
import { LIVE_MAX_BACKOFF_MS, LIVE_MIN_INTERVAL_MS, LivePoller } from "./live-poller";

const scheduler: Pick<AppRuntimeScheduler, "timeout"> = {
  timeout(callback, delayMs) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

describe("Miladychan live poller", () => {
  let visible = true;
  beforeEach(() => {
    vi.useFakeTimers();
    visible = true;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const createPoller = (run: () => Promise<boolean>) => new LivePoller({ scheduler, run, isVisible: () => visible, now: () => Date.now() });

  it("does nothing while live refresh is off or inactive", async () => {
    const run = vi.fn(async () => true);
    const poller = createPoller(run);
    poller.configure(true, 0);
    poller.configure(false, 60_000);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(run).not.toHaveBeenCalled();
  });

  it("clamps the interval and schedules the next tick only after a refresh settles", async () => {
    let release: (ok: boolean) => void = () => undefined;
    const run = vi.fn(() => new Promise<boolean>((resolve) => { release = resolve; }));
    const poller = createPoller(run);
    poller.configure(true, 1_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5 * LIVE_MIN_INTERVAL_MS);
    expect(run).toHaveBeenCalledTimes(1);
    const joined = poller.runNow();
    expect(run).toHaveBeenCalledTimes(1);
    release(true);
    await joined;
    await vi.advanceTimersByTimeAsync(LIVE_MIN_INTERVAL_MS - 1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("joins an in-flight manual refresh instead of overlapping it", async () => {
    let release: (ok: boolean) => void = () => undefined;
    const run = vi.fn(() => new Promise<boolean>((resolve) => { release = resolve; }));
    const poller = createPoller(run);
    const first = poller.runNow();
    const second = poller.runNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    release(true);
    await Promise.all([first, second]);
    expect(poller.running).toBe(false);
  });

  it("skips ticks while hidden and resumes once visible", async () => {
    const run = vi.fn(async () => true);
    const poller = createPoller(run);
    await poller.runNow();
    poller.configure(true, 60_000);
    visible = false;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(run).toHaveBeenCalledTimes(1);
    poller.handleVisibilityChange();
    expect(run).toHaveBeenCalledTimes(1);
    visible = true;
    poller.handleVisibilityChange();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("backs off after failures and recovers after success", async () => {
    const results = [false, false, true];
    const run = vi.fn(async () => results.shift() ?? true);
    const poller = createPoller(run);
    poller.configure(true, 60_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(poller.consecutiveFailures).toBe(1);
    await vi.advanceTimersByTimeAsync(119_999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poller.consecutiveFailures).toBe(2);
    await vi.advanceTimersByTimeAsync(240_000);
    expect(run).toHaveBeenCalledTimes(3);
    expect(poller.consecutiveFailures).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("caps backoff and treats rejected refreshes as failures", async () => {
    const run = vi.fn(async () => { throw new Error("HTTP 429"); });
    const poller = createPoller(run);
    poller.configure(true, 120_000);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(LIVE_MAX_BACKOFF_MS);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(LIVE_MAX_BACKOFF_MS);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("stops scheduling after dispose", async () => {
    const run = vi.fn(async () => true);
    const poller = createPoller(run);
    poller.configure(true, 30_000);
    await vi.advanceTimersByTimeAsync(0);
    poller.dispose();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await poller.runNow();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
