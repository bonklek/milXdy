import {
  USAGE_DAILY_MINUTES_KEY,
  USAGE_NUDGES_KEY,
  USAGE_PRESETS,
  USAGE_PRESET_KEY,
  USAGE_PRESET_LABELS,
  USAGE_SESSION_MINUTES_KEY,
  formatMinutes,
  type UsageSettings,
} from "./model";
import type { UsageSnapshot } from "./monitor";

export type UsagePanelActions = {
  restorePreset: () => void;
  pauseToday: () => void;
  resumeNudges: () => void;
  resetStats: () => void;
  saveSetting: (key: string, value: number | boolean | string) => void;
};

export function button(label: string, onClick: () => void, variant: "primary" | "quiet" = "quiet"): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.dataset.variant = variant;
  element.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return element;
}

type SettingControl = { key: string; control: HTMLInputElement | HTMLSelectElement; read: (settings: UsageSettings) => string | boolean };

/**
 * App-surface panel: live stats plus the app-owned preferences. The settings
 * form is built once so periodic stat refreshes never steal focus.
 */
export function createUsagePanel(root: HTMLElement, actions: UsagePanelActions) {
  const stats = document.createElement("div");
  const controls: SettingControl[] = [];
  const form = settingsForm(actions, controls);
  root.append(stats, form);
  let resetArmedUntil = 0;
  let last: UsageSnapshot | null = null;

  const resetButton = () => button(Date.now() < resetArmedUntil ? "Confirm reset" : "Reset stats", () => {
    if (Date.now() < resetArmedUntil) {
      resetArmedUntil = 0;
      actions.resetStats();
      return;
    }
    resetArmedUntil = Date.now() + 5_000;
    if (last) render(last);
  });

  function render(snapshot: UsageSnapshot): void {
    last = snapshot;
    stats.replaceChildren(...statsView(snapshot, actions, resetButton()));
    for (const { control, read } of controls) {
      if (control === document.activeElement) continue;
      const value = read(snapshot.settings);
      if (control instanceof HTMLInputElement && control.type === "checkbox") control.checked = value === true;
      else control.value = String(value);
    }
  }

  return { render };
}

function statsView(snapshot: UsageSnapshot, actions: UsagePanelActions, reset: HTMLButtonElement): HTMLElement[] {
  const heading = element("h2", "Usage Monitor");
  const note = element("p", "Stored only in this browser for up to 14 days. Tracks time and approximate scrolling, never posts, handles, DMs, or media.", "milxdy-usage-monitor-note");
  const summary = element("div", "", "milxdy-usage-monitor-summary");
  summary.append(
    statRow("Today", formatMinutes(snapshot.today.activeMs)),
    statRow("Scrolling today", formatMinutes(snapshot.today.scrollMs)),
    statRow("Current session", formatMinutes(snapshot.session?.activeMs ?? 0)),
    statRow("Sessions today", String(snapshot.today.sessions)),
  );
  const recent = element("ol", "", "milxdy-usage-monitor-recent");
  const peak = Math.max(1, ...snapshot.recent.map((day) => day.activeMs));
  for (const day of snapshot.recent) {
    const bar = element("span", "", "milxdy-usage-monitor-bar");
    bar.style.setProperty("--usage-share", String(day.activeMs / peak));
    const nudges = day.thresholds.length ? ` · ${day.thresholds.length} threshold${day.thresholds.length === 1 ? "" : "s"}` : "";
    const item = element("li", "");
    item.append(element("span", day.day.slice(5)), bar, element("span", `${formatMinutes(day.activeMs)}${nudges}`));
    recent.append(item);
  }
  const buttons = element("div", "", "milxdy-usage-monitor-actions");
  if (snapshot.activePreset) buttons.append(button("Restore page", actions.restorePreset, "primary"));
  buttons.append(snapshot.pausedToday ? button("Resume nudges", actions.resumeNudges) : button("Pause nudges today", actions.pauseToday), reset);
  return [heading, note, summary, element("h3", "Recent days"), recent, element("p", statusText(snapshot), "milxdy-usage-monitor-note"), buttons];
}

function settingsForm(actions: UsagePanelActions, controls: SettingControl[]): HTMLElement {
  const form = document.createElement("form");
  form.className = "milxdy-usage-monitor-settings";
  form.addEventListener("submit", (event) => event.preventDefault());
  const number = (label: string, key: string, max: number, read: (settings: UsageSettings) => number) => {
    const input = document.createElement("input");
    Object.assign(input, { type: "number", min: "0", max: String(max), step: "5" });
    input.addEventListener("change", () => {
      const value = Math.max(0, Math.min(max, Math.round(Number(input.value) || 0)));
      input.value = String(value);
      actions.saveSetting(key, value);
    });
    controls.push({ key, control: input, read: (settings) => String(read(settings)) });
    return field(label, input);
  };
  const nudges = document.createElement("input");
  nudges.type = "checkbox";
  nudges.addEventListener("change", () => actions.saveSetting(USAGE_NUDGES_KEY, nudges.checked));
  controls.push({ key: USAGE_NUDGES_KEY, control: nudges, read: (settings) => settings.nudges });
  const preset = document.createElement("select");
  for (const value of USAGE_PRESETS) preset.append(new Option(value === "none" ? "Nothing" : USAGE_PRESET_LABELS[value], value));
  preset.addEventListener("change", () => actions.saveSetting(USAGE_PRESET_KEY, preset.value));
  controls.push({ key: USAGE_PRESET_KEY, control: preset, read: (settings) => settings.preset });
  form.append(
    element("h3", "Settings"),
    number("Session threshold (min, 0 = off)", USAGE_SESSION_MINUTES_KEY, 480, (settings) => settings.sessionMinutes),
    number("Daily threshold (min, 0 = off)", USAGE_DAILY_MINUTES_KEY, 1440, (settings) => settings.dailyMinutes),
    field("Show gentle nudges", nudges),
    field("After a threshold", preset),
  );
  return form;
}

function field(label: string, control: HTMLElement): HTMLLabelElement {
  const wrapper = document.createElement("label");
  wrapper.className = "milxdy-usage-monitor-field";
  wrapper.append(element("span", label), control);
  return wrapper;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function statRow(label: string, value: string): HTMLElement {
  const row = element("div", "", "milxdy-usage-monitor-stat");
  row.append(element("span", label), element("strong", value));
  return row;
}

function statusText(snapshot: UsageSnapshot): string {
  if (snapshot.activePreset) return `Preset active: ${USAGE_PRESET_LABELS[snapshot.activePreset]}.`;
  if (!snapshot.settings.nudges) return "Nudges are off.";
  if (snapshot.pausedToday) return "Nudges are paused for the rest of today.";
  if (snapshot.remindAt && snapshot.remindAt > Date.now()) {
    return `Snoozed until ${new Date(snapshot.remindAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`;
  }
  return "Nudges are on.";
}
