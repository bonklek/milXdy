import type { AppStorageFacade, MilxdyContentAppContext } from "../../platform/app-sdk/app-platform";
import {
  USAGE_DAILY_MINUTES_KEY,
  USAGE_NUDGES_KEY,
  USAGE_PRESET_KEY,
  USAGE_PRESET_LABELS,
  USAGE_SESSION_MINUTES_KEY,
  USAGE_STATE_KEY,
  USAGE_STATS_KEY,
  normalizeSettings,
  normalizeState,
  normalizeStats,
  nudgeMessage,
  type UsagePreset,
} from "./model";
import { createUsageMonitor, type UsageMonitor, type UsageNudge, type UsageSnapshot } from "./monitor";
import { button, createUsagePanel } from "./panel";
import { applyUsagePreset } from "./presets";

const UI_CLASS = "milxdy-usage-monitor-ui";
const STYLE_ID = "milxdy-usage-monitor-style";
const NUDGE_ID = "milxdy-usage-monitor-nudge";
const BADGE_ID = "milxdy-usage-monitor-badge";
const SETTINGS_KEYS = [USAGE_SESSION_MINUTES_KEY, USAGE_DAILY_MINUTES_KEY, USAGE_NUDGES_KEY, USAGE_PRESET_KEY] as const;

let booted = false;
let storage: AppStorageFacade | null = null;
let monitor: UsageMonitor | null = null;
let panelRoot: HTMLElement | null = null;
let managedWindow: { open(): void; close(): void; dispose(): void; readonly isOpen: boolean } | null = null;
let addRuntimeDisposable: MilxdyContentAppContext["addDisposable"] = () => undefined;
let activation = 0;
let panel: ReturnType<typeof createUsagePanel> | null = null;

export async function boot(context: MilxdyContentAppContext): Promise<void> {
  if (booted) return;
  if (!context?.storage || !context.windows) throw new Error("Usage Monitor requires an SDK app context");
  booted = true;
  const generation = ++activation;
  storage = context.storage;
  addRuntimeDisposable = context.addDisposable;
  const rawSettings = await storage.local.get(Object.fromEntries(SETTINGS_KEYS.map((key) => [key, null])) as Record<string, unknown>);
  if (generation !== activation || context.signal.aborted) return;

  injectStyles();
  const area = storage.local;
  monitor = createUsageMonitor({
    now: () => Date.now(),
    isForeground: () => document.visibilityState === "visible" && document.hasFocus(),
    loadStats: async () => normalizeStats((await area.get({ [USAGE_STATS_KEY]: null }))[USAGE_STATS_KEY]),
    loadState: async () => normalizeState((await area.get({ [USAGE_STATE_KEY]: null }))[USAGE_STATE_KEY]),
    saveStats: (stats) => area.set({ [USAGE_STATS_KEY]: stats }),
    saveState: (state) => area.set({ [USAGE_STATE_KEY]: state }),
    showNudge,
    hideNudge: removeNudge,
    applyPreset: renderPreset,
    onUpdate: renderPanel,
    schedule: (callback, delayMs) => context.scheduler.timeout(callback, delayMs),
    tickMs: document.documentElement.dataset.milxdyPerformanceMode === "fast" ? 15_000 : 5_000,
  }, normalizeSettings(rawSettings));

  registerActivityListeners();
  addRuntimeDisposable(area.onChanged((changes) => {
    if (!monitor) return;
    if (SETTINGS_KEYS.some((key) => changes[key])) {
      void area.get(Object.fromEntries(SETTINGS_KEYS.map((key) => [key, null])) as Record<string, unknown>)
        .then((values) => monitor?.updateSettings(normalizeSettings(values)));
    }
    const statsChange = changes[USAGE_STATS_KEY];
    if (statsChange) monitor.replaceStats(normalizeStats(statsChange.newValue));
  }));
  createPanel(context);
  await monitor.start();
}

export async function enable(): Promise<void> {
  await monitor?.start();
}

export async function disable(): Promise<void> {
  await monitor?.stop();
  removeNudge();
  renderPreset(null);
}

export function open(): void {
  managedWindow?.open();
  if (monitor) renderPanel(monitor.snapshot());
}

export function close(): void {
  managedWindow?.close();
}

export async function dispose(): Promise<void> {
  ++activation;
  const current = monitor;
  monitor = null;
  await current?.stop();
  removeNudge();
  renderPreset(null);
  managedWindow?.dispose();
  managedWindow = null;
  panelRoot?.remove();
  panelRoot = null;
  panel = null;
  document.getElementById(STYLE_ID)?.remove();
  storage = null;
  addRuntimeDisposable = () => undefined;
  booted = false;
}

function registerActivityListeners(): void {
  const input = () => monitor?.noteActivity("input");
  const scroll = () => monitor?.noteActivity("scroll");
  const flush = () => {
    if (document.visibilityState !== "visible") void monitor?.flush();
  };
  const pagehide = () => { void monitor?.flush(); };
  const options = { capture: true, passive: true } as const;
  window.addEventListener("scroll", scroll, options);
  window.addEventListener("wheel", scroll, options);
  window.addEventListener("touchmove", scroll, options);
  window.addEventListener("keydown", input, options);
  window.addEventListener("pointerdown", input, options);
  document.addEventListener("visibilitychange", flush);
  window.addEventListener("pagehide", pagehide);
  addRuntimeDisposable(() => {
    window.removeEventListener("scroll", scroll, options);
    window.removeEventListener("wheel", scroll, options);
    window.removeEventListener("touchmove", scroll, options);
    window.removeEventListener("keydown", input, options);
    window.removeEventListener("pointerdown", input, options);
    document.removeEventListener("visibilitychange", flush);
    window.removeEventListener("pagehide", pagehide);
  });
}

/** The runtime registers the rail item from manifest dock metadata and calls open()/close(). */
function createPanel(context: MilxdyContentAppContext): void {
  panelRoot = document.createElement("section");
  panelRoot.className = `${UI_CLASS} milxdy-usage-monitor-panel`;
  panelRoot.setAttribute("aria-label", "Usage Monitor");
  const area = context.storage.local;
  panel = createUsagePanel(panelRoot, {
    restorePreset: () => monitor?.restorePreset(),
    pauseToday: () => monitor?.pauseToday(),
    resumeNudges: () => monitor?.resumeNudges(),
    resetStats: () => { void monitor?.resetStats(); },
    saveSetting: (key, value) => { void area.set({ [key]: value }); },
  });
  managedWindow = context.windows.create({
    id: "usage-monitor",
    title: "Usage Monitor",
    content: panelRoot,
    initialBounds: { width: 340, height: 460, side: "right" },
    minWidth: 300,
    minHeight: 320,
    resizable: true,
  });
}

/** Follows X's own background so UI stays readable in light, dim, and dark themes. */
function currentTheme(): "light" | "dark" {
  const color = getComputedStyle(document.body ?? document.documentElement).backgroundColor;
  const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  if (a === 0) return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5 ? "light" : "dark";
}

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
    || document.documentElement.dataset.milxdyPerformanceMode === "fast";
}

function showNudge(nudge: UsageNudge): void {
  removeNudge();
  const card = document.createElement("aside");
  card.id = NUDGE_ID;
  card.className = UI_CLASS;
  card.setAttribute("role", "status");
  card.setAttribute("aria-live", "polite");
  card.dataset.theme = currentTheme();
  card.dataset.motion = reducedMotion() ? "reduced" : "full";
  const character = document.createElement("img");
  character.className = "milxdy-usage-monitor-character";
  character.alt = "";
  character.src = characterImage();
  const body = document.createElement("div");
  body.className = "milxdy-usage-monitor-nudge-body";
  const title = document.createElement("strong");
  title.textContent = "Gentle check-in";
  const text = document.createElement("p");
  text.textContent = nudgeMessage(nudge.kind, nudge.minutes);
  const actions = document.createElement("div");
  actions.className = "milxdy-usage-monitor-actions";
  actions.append(
    button("Thanks", () => monitor?.dismissNudge(), "primary"),
    button("Snooze 15 min", () => monitor?.snoozeNudge()),
    button("No more today", () => monitor?.pauseToday()),
  );
  body.append(title, text, actions);
  card.append(character, body);
  document.documentElement.appendChild(card);
}

function removeNudge(): void {
  document.getElementById(NUDGE_ID)?.remove();
}

function renderPreset(preset: UsagePreset | null): void {
  applyUsagePreset(document, preset);
  document.getElementById(BADGE_ID)?.remove();
  if (!preset || preset === "none") return;
  const badge = document.createElement("div");
  badge.id = BADGE_ID;
  badge.className = UI_CLASS;
  badge.setAttribute("role", "status");
  badge.dataset.theme = currentTheme();
  const label = document.createElement("span");
  label.textContent = `Usage preset on: ${USAGE_PRESET_LABELS[preset]}`;
  badge.append(label, button("Restore", () => monitor?.restorePreset(), "primary"));
  document.documentElement.appendChild(badge);
}

function svgData(markup: string): string {
  return `data:image/svg+xml,${encodeURIComponent(markup)}`;
}

function characterImage(): string {
  return svgData([
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
    '<ellipse cx="32" cy="58" rx="18" ry="3" fill="#000" opacity=".12"/>',
    '<path d="M12 34c0-13 9-24 20-24s20 11 20 24-9 22-20 22-20-9-20-22z" fill="#ffe9f2" stroke="#5b4a6b" stroke-width="2.5"/>',
    '<path d="M12 30c2-14 12-21 20-21s18 7 20 21c-6-6-12-9-20-9s-14 3-20 9z" fill="#5b4a6b"/>',
    '<circle cx="25" cy="36" r="2.6" fill="#2b2233"/><circle cx="39" cy="36" r="2.6" fill="#2b2233"/>',
    '<circle cx="21" cy="42" r="3" fill="#ff9fc2" opacity=".6"/><circle cx="43" cy="42" r="3" fill="#ff9fc2" opacity=".6"/>',
    '<path d="M28 44q4 3 8 0" fill="none" stroke="#2b2233" stroke-width="2" stroke-linecap="round"/>',
    "</svg>",
  ].join(""));
}

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${NUDGE_ID} {
      position: fixed; right: 20px; bottom: 20px; z-index: 2147483002;
      display: flex; gap: 10px; align-items: flex-start; max-width: 320px; padding: 12px;
      color: #eef0ff; background: rgba(14, 15, 19, 0.96);
      border: 1px solid rgba(159, 216, 196, 0.35); border-radius: 10px;
      box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.28);
      font: 13px/1.4 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #${NUDGE_ID}[data-theme="light"], .milxdy-usage-monitor-panel[data-theme="light"], #${BADGE_ID}[data-theme="light"] {
      color: #202336; background: rgba(247, 248, 250, 0.98); border-color: rgba(70, 74, 108, 0.22);
    }
    #${NUDGE_ID}[data-motion="full"] { animation: milxdy-usage-pop 260ms ease-out both; }
    #${NUDGE_ID}[data-motion="full"] .milxdy-usage-monitor-character { animation: milxdy-usage-bob 1.8s ease-in-out 2; }
    @keyframes milxdy-usage-pop { from { opacity: 0; transform: translateY(12px) scale(0.96); } to { opacity: 1; transform: none; } }
    @keyframes milxdy-usage-bob { 50% { transform: translateY(-3px) rotate(-3deg); } }
    @media (prefers-reduced-motion: reduce) { #${NUDGE_ID}, #${NUDGE_ID} * { animation: none !important; } }
    .milxdy-usage-monitor-character { flex: 0 0 auto; width: 48px; height: 48px; }
    .milxdy-usage-monitor-nudge-body strong { display: block; margin-bottom: 2px; }
    .${UI_CLASS} p { margin: 0 0 8px; }
    .milxdy-usage-monitor-actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .milxdy-usage-monitor-actions button, #${BADGE_ID} button {
      min-height: 28px; padding: 0 10px; border-radius: 7px; cursor: pointer;
      border: 1px solid rgba(159, 216, 196, 0.35); background: rgba(255, 255, 255, 0.06); color: inherit; font: inherit;
    }
    .${UI_CLASS} button[data-variant="primary"] { background: rgba(159, 216, 196, 0.22); }
    .${UI_CLASS} button:focus-visible { outline: 2px solid #9fd8c4; outline-offset: 2px; }
    #${BADGE_ID} {
      position: fixed; left: 50%; bottom: 14px; z-index: 2147483001; transform: translateX(-50%);
      display: flex; gap: 10px; align-items: center; padding: 6px 8px 6px 12px;
      color: #eef0ff; background: rgba(14, 15, 19, 0.92); border: 1px solid rgba(159, 216, 196, 0.35); border-radius: 999px;
      font: 12px/1.3 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .milxdy-usage-monitor-panel {
      box-sizing: border-box; height: 100%; overflow: auto; padding: 14px;
      color: #eef0ff; background: rgba(14, 15, 19, 0.96);
      font: 13px/1.4 TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .milxdy-usage-monitor-panel h2 { margin: 0 0 4px; font-size: 16px; }
    .milxdy-usage-monitor-panel h3 { margin: 12px 0 6px; font-size: 13px; }
    .milxdy-usage-monitor-note { opacity: 0.72; font-size: 12px; }
    .milxdy-usage-monitor-stat { display: flex; justify-content: space-between; gap: 8px; padding: 3px 0; }
    .milxdy-usage-monitor-recent { margin: 0 0 10px; padding: 0; list-style: none; }
    .milxdy-usage-monitor-recent li { display: grid; grid-template-columns: 44px 1fr auto; gap: 8px; align-items: center; padding: 2px 0; font-size: 12px; }
    .milxdy-usage-monitor-bar { height: 6px; border-radius: 3px; background: rgba(159, 216, 196, 0.15); position: relative; overflow: hidden; }
    .milxdy-usage-monitor-bar::after { content: ""; position: absolute; inset: 0; transform-origin: left; transform: scaleX(var(--usage-share, 0)); background: #9fd8c4; }
    .milxdy-usage-monitor-settings { margin-top: 12px; border-top: 1px solid rgba(159, 216, 196, 0.2); }
    .milxdy-usage-monitor-field { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 0; }
    .milxdy-usage-monitor-field input[type="number"], .milxdy-usage-monitor-field select {
      max-width: 170px; min-height: 26px; border-radius: 6px; border: 1px solid rgba(159, 216, 196, 0.35);
      background: rgba(255, 255, 255, 0.06); color: inherit; font: inherit;
    }
    .milxdy-usage-monitor-field input[type="number"] { width: 72px; }
    .milxdy-usage-monitor-field select option { color: #202336; }
  `;
  document.documentElement.appendChild(style);
}

function renderPanel(snapshot: UsageSnapshot): void {
  if (!panelRoot || !panel || !managedWindow?.isOpen) return;
  panelRoot.dataset.theme = currentTheme();
  panel.render(snapshot);
}
