import type { RemiliaApiError } from "../../platform/auth/remilia-api";
import { normalizeRemiliaUsername } from "../../platform/auth/reminet-identity";
import { absoluteRemiliaMediaUrl } from "../../platform/media/remilia-media-allowlist";
import { exactXHandle, socialFailureState, type ProfileSocialClient } from "./profile-social";

/**
 * Opt-in, local-only X follow graph for RemiNet friend discovery (#51).
 *
 * Graph input is limited to rows the user already sees on their own X
 * Following/Followers lists: content sends the X handle plus the visible
 * "Following" button and "Follows you" label state for each rendered row.
 * milXdy never calls X APIs, never paginates or scrolls those lists, and never
 * reads anyone else's follow lists.
 *
 * Remote reads are the documented `POST /directory/resolve` (`x_handle`, at
 * most two 50-item batches per refresh) and `GET /users/{username}` for
 * `viewerContext.areFriends` (at most five profiles per refresh). Results are
 * suggestions only: content links to RemiliaNET and never sends a friend
 * request or changes an X follow.
 *
 * Stored data (chrome.storage.local, one key) is bounded: edges for at most
 * FOLLOW_GRAPH_EDGE_LIMIT handles with two booleans and a timestamp, directory
 * links and friend status with TTLs, and dismissed RemiNet usernames. Turning
 * the setting off or pressing Reset deletes the key.
 */
export const FOLLOW_DISCOVERY_SETTING_KEY = "milxdy.remistats.followDiscovery";
export const FOLLOW_GRAPH_STORAGE_KEY = "milxdy.remistats.followGraph";
export const FOLLOW_GRAPH_EDGE_LIMIT = 1500;
export const FOLLOW_GRAPH_OBSERVE_LIMIT = 50;
export const FOLLOW_DISCOVERY_RESOLVE_BATCHES = 2;
export const FOLLOW_DISCOVERY_PROFILE_READS = 5;
export const FOLLOW_DISCOVERY_RECOMMENDATIONS = 5;
export const FOLLOW_GRAPH_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const FOLLOW_GRAPH_MISS_TTL_MS = 24 * 60 * 60 * 1000;
export const FOLLOW_GRAPH_STATUS_TTL_MS = 12 * 60 * 60 * 1000;
const DIRECTORY_BATCH = 50;
const DISMISSED_LIMIT = 500;
const STATUS_LIMIT = 300;

export type FollowGraphEdge = { following: boolean; followsYou: boolean; seenAt: number };
export type FollowGraphLink = { username: string; checkedAt: number };
export type FollowGraphStatus = { state: "friend" | "notFriend" | "self"; displayName: string; avatarUrl: string; checkedAt: number };
export type FollowGraph = {
  version: 1;
  xSelf: string;
  account: string;
  edges: Record<string, FollowGraphEdge>;
  links: Record<string, FollowGraphLink>;
  statuses: Record<string, FollowGraphStatus>;
  dismissed: string[];
};

export type FollowObservation = { xHandle: string; following: boolean; followsYou: boolean };
export type FollowDiscoveryReason = "youFollow" | "followsYou" | "directoryLink";
export type FollowRecommendation = {
  remiliaUsername: string;
  xHandle: string;
  displayName: string;
  avatarUrl: string;
  reasons: FollowDiscoveryReason[];
};
export type FollowDiscoveryState = "ready" | "empty" | "disabled" | "unauthenticated" | "rateLimited" | "error";
export type FollowDiscoveryStats = { observed: number; onRemiNet: number; friends: number; pending: number };
export type FollowDiscoveryResult = {
  ok: true;
  source: "official";
  state: FollowDiscoveryState;
  recommendations: FollowRecommendation[];
  stats: FollowDiscoveryStats;
};

export type FollowGraphStorage = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
};

export class RemiStatsFollowDiscoveryService {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly client: ProfileSocialClient,
    private readonly storage: FollowGraphStorage,
    private readonly isEnabled: () => Promise<boolean>,
    private readonly authUsername: () => Promise<string>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records visible rows from the user's own Following/Followers list. */
  observe(selfXHandleInput: string, observations: readonly FollowObservation[]): Promise<{ ok: boolean; observed: number }> {
    return this.serial(async () => {
      const xSelf = exactXHandle(selfXHandleInput);
      if (!xSelf || !(await this.isEnabled())) return { ok: false, observed: 0 };
      const graph = await this.load(xSelf);
      const at = this.now();
      for (const observation of observations.slice(0, FOLLOW_GRAPH_OBSERVE_LIMIT)) {
        const xHandle = exactXHandle(observation.xHandle);
        if (!xHandle || xHandle === xSelf) continue;
        if (!observation.following && !observation.followsYou) {
          delete graph.edges[xHandle];
          continue;
        }
        graph.edges[xHandle] = { following: observation.following === true, followsYou: observation.followsYou === true, seenAt: at };
      }
      if (!(await this.isEnabled())) return { ok: false, observed: 0 };
      pruneGraph(graph);
      await this.storage.set(FOLLOW_GRAPH_STORAGE_KEY, graph);
      return { ok: true, observed: Object.keys(graph.edges).length };
    });
  }

  /** Resolves a bounded slice of the local graph and ranks explainable suggestions. */
  recommendations(selfXHandleInput: string): Promise<FollowDiscoveryResult> {
    return this.serial(async () => {
      const xSelf = exactXHandle(selfXHandleInput);
      if (!xSelf || !(await this.isEnabled())) return discoveryResult("disabled", [], emptyStats());
      const account = await this.authUsername();
      const graph = await this.load(xSelf, account);
      if (!account) return discoveryResult("unauthenticated", [], statsFor(graph));
      let failure: RemiliaApiError | null = null;
      let changed = false;
      try {
        changed = await this.resolveLinks(graph);
        changed = await this.checkStatuses(graph, account) || changed;
      } catch (error) {
        failure = error as RemiliaApiError;
        changed = true;
      }
      if (!(await this.isEnabled())) return discoveryResult("disabled", [], emptyStats());
      if (changed) {
        pruneGraph(graph);
        await this.storage.set(FOLLOW_GRAPH_STORAGE_KEY, graph);
      }
      const recommendations = rankedRecommendations(graph);
      const state: FollowDiscoveryState = recommendations.length ? "ready" : failure ? socialFailureState(failure as RemiliaApiError) : "empty";
      return discoveryResult(state, recommendations, statsFor(graph));
    });
  }

  dismiss(usernameInput: string): Promise<{ ok: boolean }> {
    return this.serial(async () => {
      const username = normalizeRemiliaUsername(usernameInput);
      const stored = await this.storage.get(FOLLOW_GRAPH_STORAGE_KEY);
      const graph = parseFollowGraph(stored);
      if (!username || !graph || !(await this.isEnabled())) return { ok: false };
      graph.dismissed = [...graph.dismissed.filter((entry) => entry !== username), username].slice(-DISMISSED_LIMIT);
      await this.storage.set(FOLLOW_GRAPH_STORAGE_KEY, graph);
      return { ok: true };
    });
  }

  reset(): Promise<{ ok: true }> {
    return this.serial(async () => {
      await this.storage.remove(FOLLOW_GRAPH_STORAGE_KEY);
      return { ok: true as const };
    });
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Loads the graph for this X account; a different X or RemiNet account starts fresh. */
  private async load(xSelf: string, account?: string): Promise<FollowGraph> {
    const graph = parseFollowGraph(await this.storage.get(FOLLOW_GRAPH_STORAGE_KEY));
    if (!graph || graph.xSelf !== xSelf) return emptyGraph(xSelf, account ?? "");
    if (account !== undefined && graph.account !== account) {
      if (graph.account) {
        graph.statuses = {};
        graph.dismissed = [];
      }
      graph.account = account;
    }
    return graph;
  }

  private async resolveLinks(graph: FollowGraph): Promise<boolean> {
    const at = this.now();
    const stale = orderedHandles(graph).filter((xHandle) => !linkFresh(graph.links[xHandle], at))
      .slice(0, DIRECTORY_BATCH * FOLLOW_DISCOVERY_RESOLVE_BATCHES);
    let changed = false;
    for (let index = 0; index < stale.length; index += DIRECTORY_BATCH) {
      const batch = stale.slice(index, index + DIRECTORY_BATCH);
      if (!(await this.isEnabled())) return false;
      const directory = await this.client.resolveDirectory(batch.map((value) => ({ type: "x_handle" as const, value })));
      if (!directory.ok) {
        if (changed) return true;
        throw directory.error;
      }
      const matches = new Map<string, Set<string>>();
      for (const item of directory.data.results) {
        const queried = item.query.type === "x_handle" ? exactXHandle(item.query.value) : "";
        const username = normalizeRemiliaUsername(item.identity?.handle);
        if (!queried || !username) continue;
        matches.set(queried, (matches.get(queried) ?? new Set()).add(username));
      }
      for (const xHandle of batch) {
        const usernames = matches.get(xHandle);
        graph.links[xHandle] = { username: usernames?.size === 1 ? [...usernames][0] : "", checkedAt: at };
      }
      changed = true;
    }
    return changed;
  }

  /** Re-reads friend state only for the top-ranked candidates whose cached state is missing or stale. */
  private async checkStatuses(graph: FollowGraph, account: string): Promise<boolean> {
    const at = this.now();
    const dismissed = new Set(graph.dismissed);
    const usernames: string[] = [];
    const visited = new Set<string>();
    let freshSuggestions = 0;
    let changed = false;
    for (const xHandle of orderedHandles(graph)) {
      const username = graph.links[xHandle]?.username;
      if (!username || dismissed.has(username) || visited.has(username)) continue;
      visited.add(username);
      if (username === account) {
        if (graph.statuses[username]?.state !== "self") changed = true;
        graph.statuses[username] = { state: "self", displayName: "", avatarUrl: "", checkedAt: at };
        continue;
      }
      const status = graph.statuses[username];
      if (status && at - status.checkedAt < FOLLOW_GRAPH_STATUS_TTL_MS) {
        if (status.state === "notFriend") freshSuggestions += 1;
      } else {
        usernames.push(username);
      }
      if (freshSuggestions + usernames.length >= FOLLOW_DISCOVERY_RECOMMENDATIONS || usernames.length >= FOLLOW_DISCOVERY_PROFILE_READS) break;
    }
    for (const username of usernames) {
      if (!(await this.isEnabled())) return false;
      const profile = await this.client.getUserProfile(username, { authenticated: true });
      if (!profile.ok) {
        if (profile.error.status === 404) {
          for (const link of Object.values(graph.links)) if (link.username === username) link.username = "";
          changed = true;
          continue;
        }
        if (changed) return true;
        throw profile.error;
      }
      const user = profile.data.user;
      const areFriends = profile.data.viewerContext?.areFriends;
      if (normalizeRemiliaUsername(user.username) !== username || profile.data.isAuthenticated !== true) continue;
      if (profile.data.isOwnProfile !== true && typeof areFriends !== "boolean") continue;
      graph.statuses[username] = {
        state: profile.data.isOwnProfile === true ? "self" : areFriends ? "friend" : "notFriend",
        displayName: typeof user.displayName === "string" ? user.displayName.trim().slice(0, 80) : "",
        avatarUrl: typeof user.pfpUrl === "string" ? absoluteRemiliaMediaUrl(user.pfpUrl) : "",
        checkedAt: at,
      };
      changed = true;
    }
    return changed;
  }
}

/** Mutual X follows rank first, then accounts you follow, then followers; newest sightings break ties. */
export function edgeScore(edge: FollowGraphEdge): number {
  return (edge.following ? 2 : 0) + (edge.followsYou ? 1 : 0);
}

export function rankedRecommendations(graph: FollowGraph): FollowRecommendation[] {
  const dismissed = new Set(graph.dismissed);
  const seen = new Set<string>();
  const recommendations: FollowRecommendation[] = [];
  for (const xHandle of orderedHandles(graph)) {
    const username = graph.links[xHandle]?.username;
    const status = username ? graph.statuses[username] : undefined;
    if (!username || !status || status.state !== "notFriend" || dismissed.has(username) || seen.has(username)) continue;
    seen.add(username);
    const edge = graph.edges[xHandle];
    const reasons: FollowDiscoveryReason[] = [];
    if (edge.following) reasons.push("youFollow");
    if (edge.followsYou) reasons.push("followsYou");
    reasons.push("directoryLink");
    recommendations.push({ remiliaUsername: username, xHandle, displayName: status.displayName || username, avatarUrl: status.avatarUrl, reasons });
    if (recommendations.length >= FOLLOW_DISCOVERY_RECOMMENDATIONS) break;
  }
  return recommendations;
}

export function parseFollowGraph(value: unknown): FollowGraph | null {
  if (!isRecord(value) || value.version !== 1 || typeof value.xSelf !== "string" || !exactXHandle(value.xSelf)) return null;
  const graph = emptyGraph(exactXHandle(value.xSelf), typeof value.account === "string" ? normalizeRemiliaUsername(value.account) : "");
  for (const [key, edge] of Object.entries(isRecord(value.edges) ? value.edges : {})) {
    const xHandle = exactXHandle(key);
    if (!xHandle || !isRecord(edge) || typeof edge.seenAt !== "number") continue;
    if (edge.following !== true && edge.followsYou !== true) continue;
    graph.edges[xHandle] = { following: edge.following === true, followsYou: edge.followsYou === true, seenAt: edge.seenAt };
  }
  for (const [key, link] of Object.entries(isRecord(value.links) ? value.links : {})) {
    const xHandle = exactXHandle(key);
    if (!xHandle || !isRecord(link) || typeof link.checkedAt !== "number" || typeof link.username !== "string") continue;
    graph.links[xHandle] = { username: normalizeRemiliaUsername(link.username), checkedAt: link.checkedAt };
  }
  for (const [key, status] of Object.entries(isRecord(value.statuses) ? value.statuses : {})) {
    const username = normalizeRemiliaUsername(key);
    if (!username || !isRecord(status) || typeof status.checkedAt !== "number") continue;
    if (status.state !== "friend" && status.state !== "notFriend" && status.state !== "self") continue;
    graph.statuses[username] = {
      state: status.state,
      displayName: typeof status.displayName === "string" ? status.displayName.slice(0, 80) : "",
      avatarUrl: typeof status.avatarUrl === "string" ? status.avatarUrl : "",
      checkedAt: status.checkedAt,
    };
  }
  graph.dismissed = (Array.isArray(value.dismissed) ? value.dismissed : [])
    .map((entry) => normalizeRemiliaUsername(entry)).filter(Boolean).slice(-DISMISSED_LIMIT);
  return graph;
}

/** Keeps the newest edges and drops links/statuses no remaining edge references. */
export function pruneGraph(graph: FollowGraph): void {
  const handles = Object.keys(graph.edges).sort((a, b) => graph.edges[b].seenAt - graph.edges[a].seenAt);
  for (const xHandle of handles.slice(FOLLOW_GRAPH_EDGE_LIMIT)) delete graph.edges[xHandle];
  for (const xHandle of Object.keys(graph.links)) if (!graph.edges[xHandle]) delete graph.links[xHandle];
  const referenced = new Set(Object.values(graph.links).map((link) => link.username).filter(Boolean));
  for (const username of Object.keys(graph.statuses)) if (!referenced.has(username)) delete graph.statuses[username];
  const statuses = Object.keys(graph.statuses).sort((a, b) => graph.statuses[b].checkedAt - graph.statuses[a].checkedAt);
  for (const username of statuses.slice(STATUS_LIMIT)) delete graph.statuses[username];
}

function orderedHandles(graph: FollowGraph): string[] {
  return Object.keys(graph.edges).sort((a, b) => {
    const left = graph.edges[a];
    const right = graph.edges[b];
    return edgeScore(right) - edgeScore(left) || right.seenAt - left.seenAt || a.localeCompare(b);
  });
}

function linkFresh(link: FollowGraphLink | undefined, at: number): boolean {
  if (!link) return false;
  return at - link.checkedAt < (link.username ? FOLLOW_GRAPH_LINK_TTL_MS : FOLLOW_GRAPH_MISS_TTL_MS);
}

function statsFor(graph: FollowGraph): FollowDiscoveryStats {
  const handles = Object.keys(graph.edges);
  const usernames = new Set(handles.map((xHandle) => graph.links[xHandle]?.username).filter(Boolean) as string[]);
  return {
    observed: handles.length,
    onRemiNet: usernames.size,
    friends: [...usernames].filter((username) => graph.statuses[username]?.state === "friend").length,
    pending: handles.filter((xHandle) => !graph.links[xHandle]).length,
  };
}

function emptyStats(): FollowDiscoveryStats {
  return { observed: 0, onRemiNet: 0, friends: 0, pending: 0 };
}

function emptyGraph(xSelf: string, account: string): FollowGraph {
  return { version: 1, xSelf, account, edges: {}, links: {}, statuses: {}, dismissed: [] };
}

function discoveryResult(state: FollowDiscoveryState, recommendations: FollowRecommendation[], stats: FollowDiscoveryStats): FollowDiscoveryResult {
  return { ok: true, source: "official", state, recommendations, stats };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
