import wikiConcepts from "../wiki-links/concepts.json";
import type { DiscoverySourceId } from "./settings";

/** Actions only open the item's source; they never trigger an X mutation. */
export type DiscoveryItemAction = { kind: "link"; label: string; url: string };

/** Normalized model every source adapter produces; one rendering path consumes it. */
export type DiscoveryItem = {
  /** Stable, source-prefixed identity used for dedupe and dismissal. */
  id: string;
  sourceId: DiscoverySourceId;
  /** Visible provenance shown next to the milXdy badge. */
  sourceLabel: string;
  title: string;
  body: string;
  media?: { url: string; alt: string };
  action?: DiscoveryItemAction;
  /** When the underlying data was observed. */
  freshAt: number;
  expiresAt: number;
};

export type DiscoverySourceLoadContext = { signal: AbortSignal; now: number };

export type DiscoverySourceAdapter = {
  id: DiscoverySourceId;
  label: string;
  /** True when loading may reach a remote service. Shown in settings copy and diagnostics. */
  network: boolean;
  ttlMs: number;
  load(context: DiscoverySourceLoadContext): Promise<DiscoveryItem[]>;
};

const HOUR = 60 * 60 * 1000;
const WIKI_ORIGIN = "https://wiki.remilia.org/";

export function createWikiSource(entries: ReadonlyArray<{ title?: unknown; url?: unknown }> = wikiConcepts): DiscoverySourceAdapter {
  return {
    id: "wiki",
    label: "Remilia Wiki",
    network: false,
    ttlMs: 24 * HOUR,
    async load({ now }) {
      const pages = new Map<string, string>();
      for (const entry of entries) {
        if (typeof entry.title !== "string" || typeof entry.url !== "string") continue;
        if (!entry.url.startsWith(WIKI_ORIGIN) || pages.has(entry.title)) continue;
        pages.set(entry.title, entry.url.split("#")[0]);
      }
      return Array.from(pages, ([title, url]) => ({
        id: `wiki:${title.toLowerCase()}`,
        sourceId: "wiki" as const,
        sourceLabel: "Remilia Wiki",
        title,
        body: "Featured page from the Remilia Wiki.",
        action: { kind: "link" as const, label: "Read on the wiki", url },
        freshAt: now,
        expiresAt: now + 24 * HOUR,
      }));
    },
  };
}

/** Bundled highlights; readers open apps from the milXdy side rail, not through this feature. */
const ARCADE_HIGHLIGHTS: ReadonlyArray<{ appId: string; title: string; body: string }> = [
  { appId: "beetol", title: "Beetol", body: "Hunt beetles and grow your RemiStats collection. Open Beetol from the milXdy side rail." },
  { appId: "reminetChat", title: "RemiNet Chat", body: "Join RemiliaNET global chat without leaving X. Open RemiNet Chat from the milXdy side rail." },
  { appId: "miladychanSpotlight", title: "Miladychan Portal", body: "Browse public Miladychan boards and threads. Open the portal from the milXdy side rail." },
  { appId: "music", title: "Music", body: "Play your local library and radio. Open Music from the milXdy side rail." },
  { appId: "wikiSidebar", title: "Remilia Wiki", body: "Read the Remilia Wiki in a docked panel. Open it from the milXdy side rail." },
];

export function createArcadeSource(): DiscoverySourceAdapter {
  return {
    id: "arcade",
    label: "Social Arcade",
    network: false,
    ttlMs: 24 * HOUR,
    async load({ now }) {
      return ARCADE_HIGHLIGHTS.map((highlight) => ({
        id: `arcade:${highlight.appId}`,
        sourceId: "arcade" as const,
        sourceLabel: "Social Arcade",
        title: highlight.title,
        body: highlight.body,
        freshAt: now,
        expiresAt: now + 24 * HOUR,
      }));
    },
  };
}

export type RemiNetStatsReader = () => Promise<
  | { ok: true; data: unknown }
  | { ok: false; error: { code: string; status: number } }
>;

/**
 * Network-backed: one official `getMyStats` read through the host capability broker
 * per TTL. Sends no feed content or browsing history; failures yield no items.
 */
export function createRemiNetSource(readStats: RemiNetStatsReader | null): DiscoverySourceAdapter {
  return {
    id: "reminet",
    label: "RemiNet",
    network: true,
    ttlMs: 30 * 60 * 1000,
    async load({ now }) {
      if (!readStats) throw new DiscoverySourceError("unavailable");
      const result = await readStats();
      if (!result.ok) throw new DiscoverySourceError(result.error.status === 401 ? "unauthenticated" : result.error.status === 429 ? "rate-limited" : "failed");
      const stats = remiNetStatsSummary(result.data);
      if (!stats) throw new DiscoverySourceError("malformed");
      const tier = stats.tier ? ` · ${stats.tier}` : "";
      return [{
        id: `reminet:score:${stats.score}`,
        sourceId: "reminet",
        sourceLabel: "RemiNet",
        title: `Your RemiNet score: ${stats.score.toLocaleString("en-US")}`,
        body: `Signed in as ${stats.handle}${tier}.`,
        action: { kind: "link", label: "Open RemiNet", url: "https://www.remilia.net/" },
        freshAt: now,
        expiresAt: now + 30 * 60 * 1000,
      }];
    },
  };
}

export function remiNetStatsSummary(data: unknown): { handle: string; score: number; tier: string | null } | null {
  if (!data || typeof data !== "object") return null;
  const value = data as { handle?: unknown; aggregate_scores?: { total?: unknown }; stats?: { ethereum?: { cult_tier?: unknown } } };
  const score = value.aggregate_scores?.total;
  if (typeof value.handle !== "string" || !value.handle || typeof score !== "number" || !Number.isFinite(score)) return null;
  const tier = value.stats?.ethereum?.cult_tier;
  return { handle: value.handle.slice(0, 40), score: Math.round(score), tier: typeof tier === "string" && tier ? tier.slice(0, 40) : null };
}

export class DiscoverySourceError extends Error {
  constructor(readonly code: "unavailable" | "unauthenticated" | "rate-limited" | "failed" | "malformed") {
    super(code);
  }
}
