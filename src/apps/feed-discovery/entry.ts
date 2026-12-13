import { isDiscoveryRoute } from "./feed-eligibility";
import type { MilxdyContentAppContext } from "../../platform/app-sdk/app-platform";
import type { TwitterSurface } from "../../platform/scanner/twitter-scanner";
import { normalizeHistory, type DiscoveryHistory } from "./cadence";
import { createDiscoveryController, type DiscoveryController } from "./controller";
import {
  CADENCE_KEY,
  DEFAULT_CADENCE,
  ENABLED_KEY,
  HISTORY_KEY,
  SOURCES_KEY,
  enabledSourceIds,
  normalizeSettings,
  type DiscoverySourceId,
} from "./settings";
import { createSourceCache, type SourceCache } from "./source-cache";
import { createArcadeSource, createRemiNetSource, createWikiSource, type RemiNetStatsReader } from "./sources";
import { removeDiscoveryStyles } from "./view";

const HISTORY_SAVE_DELAY_MS = 2000;
const DIAGNOSTIC_DELAY_MS = 5000;

let context: MilxdyContentAppContext | null = null;
let controller: DiscoveryController | null = null;
let cache: SourceCache | null = null;
let pendingHistory: DiscoveryHistory | null = null;
let cancelHistorySave: (() => void) | null = null;
let cancelDiagnostic: (() => void) | null = null;
let generation = 0;
let activePath = "";

export async function boot(appContext?: MilxdyContentAppContext): Promise<void> {
  if (!appContext?.storage || !appContext.scheduler) throw new Error("Discovery Inserts requires an SDK app context");
  teardown();
  const current = ++generation;
  context = appContext;
  const stored = await appContext.storage.local.get({
    [ENABLED_KEY]: false,
    [CADENCE_KEY]: DEFAULT_CADENCE,
    [SOURCES_KEY]: {},
    [HISTORY_KEY]: null,
  });
  if (current !== generation || appContext.signal.aborted) return;
  const settings = normalizeSettings(stored);
  if (!settings.enabled) return;
  cache = createSourceCache([
    createWikiSource(),
    createArcadeSource(),
    createRemiNetSource(remiNetReader(appContext)),
  ]);
  controller = createDiscoveryController({
    settings,
    history: normalizeHistory(stored[HISTORY_KEY], settings.cadence, Date.now()),
    cache,
    now: Date.now,
    pathname: () => window.location.pathname,
    saveHistory: scheduleHistorySave,
    hideSource,
  });
  activePath = location.pathname;
  if (isDiscoveryRoute(activePath)) cache.warm(enabledSourceIds(settings));
  appContext.addDisposable(appContext.storage.local.onChanged((changes) => {
    if (!changes[CADENCE_KEY] && !changes[SOURCES_KEY]) return;
    void appContext.storage.local.get({ [CADENCE_KEY]: DEFAULT_CADENCE, [SOURCES_KEY]: {} }).then((next) => {
      if (current !== generation) return;
      controller?.updateSettings(normalizeSettings({ ...next, [ENABLED_KEY]: true }));
      scheduleDiagnostic();
    });
  }));
}

export function onRouteChange(): void {
  if (!controller || activePath === location.pathname) return;
  activePath = location.pathname;
  cache?.abortAll();
  controller.removeAll();
  if (isDiscoveryRoute(activePath)) controller.warm();
}

export function onSurface(surface: TwitterSurface): void {
  if (!controller || surface.kind !== "tweet") return;
  onRouteChange();
  controller.handleSurface(surface);
  scheduleDiagnostic();
}

export function disable(): void {
  teardown();
}

export function dispose(): void {
  teardown();
  removeDiscoveryStyles();
}

function teardown(): void {
  generation += 1;
  flushHistory();
  cancelDiagnostic?.();
  cancelDiagnostic = null;
  cache?.abortAll();
  controller?.removeAll();
  controller = null;
  cache = null;
  context = null;
}

/** Only the official, declared stats read. No feed content or browsing history is sent. */
function remiNetReader(appContext: MilxdyContentAppContext): RemiNetStatsReader | null {
  const invoke = appContext.invokeRemiliaCapability;
  if (!invoke) return null;
  return async () => {
    const result = await invoke("getMyStats", {});
    return result.ok ? { ok: true, data: result.data } : { ok: false, error: { code: result.error.code, status: result.error.status } };
  };
}

function hideSource(sourceId: DiscoverySourceId): void {
  const storage = context?.storage;
  if (!storage) return;
  void storage.local.get({ [SOURCES_KEY]: {} }).then((stored) => {
    const sources = stored[SOURCES_KEY] && typeof stored[SOURCES_KEY] === "object" ? stored[SOURCES_KEY] as Record<string, unknown> : {};
    return storage.local.set({ [SOURCES_KEY]: { ...sources, [sourceId]: false } });
  }).catch(() => undefined);
}

function scheduleHistorySave(history: DiscoveryHistory): void {
  pendingHistory = history;
  if (cancelHistorySave || !context) return;
  cancelHistorySave = context.scheduler.timeout(flushHistory, HISTORY_SAVE_DELAY_MS);
}

function flushHistory(): void {
  cancelHistorySave?.();
  cancelHistorySave = null;
  const history = pendingHistory;
  pendingHistory = null;
  if (history && context) void context.storage.local.set({ [HISTORY_KEY]: history }).catch(() => undefined);
}

function scheduleDiagnostic(): void {
  if (cancelDiagnostic || !context) return;
  cancelDiagnostic = context.scheduler.timeout(() => {
    cancelDiagnostic = null;
    // Counts and reasons only; never post text, handles or URLs.
    if (controller) context?.recordDiagnostic("feedDiscovery", controller.diagnostics());
  }, DIAGNOSTIC_DELAY_MS);
}
