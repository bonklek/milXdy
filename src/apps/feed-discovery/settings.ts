export const ENABLED_KEY = "milxdy.feedDiscovery.enabled";
export const CADENCE_KEY = "milxdy.feedDiscovery.cadence";
export const SOURCES_KEY = "milxdy.feedDiscovery.sources";
export const HISTORY_KEY = "milxdy.feedDiscovery.history";

export const DISCOVERY_SOURCE_IDS = ["wiki", "arcade", "reminet"] as const;
export type DiscoverySourceId = typeof DISCOVERY_SOURCE_IDS[number];

/** Approximate average number of real posts between inserts. */
export const CADENCE_OPTIONS = [25, 35, 50, 75, 100, 150] as const;
export const DEFAULT_CADENCE = 50;
/** Guardrail: never denser than this, whatever storage says. */
export const MIN_CADENCE = CADENCE_OPTIONS[0];
export const MAX_CADENCE = CADENCE_OPTIONS[CADENCE_OPTIONS.length - 1];

/** Local sources are on by default; network-backed sources stay opt-in. */
export const DEFAULT_SOURCES: Readonly<Record<DiscoverySourceId, boolean>> = {
  wiki: true,
  arcade: true,
  reminet: false,
};

export type DiscoverySettings = {
  enabled: boolean;
  cadence: number;
  sources: Record<DiscoverySourceId, boolean>;
};

export function normalizeCadence(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_CADENCE;
  return Math.round(Math.max(MIN_CADENCE, Math.min(MAX_CADENCE, numeric)));
}

export function normalizeSources(value: unknown): Record<DiscoverySourceId, boolean> {
  const stored = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(DISCOVERY_SOURCE_IDS.map((id) => [
    id,
    typeof stored[id] === "boolean" ? stored[id] : DEFAULT_SOURCES[id],
  ])) as Record<DiscoverySourceId, boolean>;
}

export function normalizeSettings(stored: Record<string, unknown>): DiscoverySettings {
  return {
    enabled: stored[ENABLED_KEY] === true,
    cadence: normalizeCadence(stored[CADENCE_KEY]),
    sources: normalizeSources(stored[SOURCES_KEY]),
  };
}

export function enabledSourceIds(settings: DiscoverySettings): DiscoverySourceId[] {
  return DISCOVERY_SOURCE_IDS.filter((id) => settings.sources[id]);
}

/** Plain-language cadence label shared by settings copy and diagnostics. */
export function cadenceLabel(cadence: number): string {
  return `About once every ${normalizeCadence(cadence)} posts`;
}
