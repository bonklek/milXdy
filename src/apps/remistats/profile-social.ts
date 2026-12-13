import type { RemiliaApiClient, RemiliaApiError } from "../../platform/auth/remilia-api";
import { normalizeRemiliaUsername, normalizeXHandle } from "../../platform/auth/reminet-identity";
import { identifiersFromConnections } from "../../platform/auth/reminet-identity-service";
import { absoluteRemiliaMediaUrl } from "../../platform/media/remilia-media-allowlist";

/**
 * Background-only RemiNet relationship reads for the viewed X profile.
 *
 * Identity mapping uses only the documented `POST /directory/resolve`
 * `x_handle` lookup. Friend state uses the documented `viewerContext.areFriends`
 * and `isOwnProfile` fields of `GET /users/{username}` with the delegated user
 * token held by the background API client. No token, auth state, or raw
 * service response crosses into content code. Without a verified delegated write
 * flow, content offers a visible RemiliaNET profile handoff
 * instead of performing the relationship change.
 *
 * Besties (top friends) come from the `friendsDisplayed` and `connections`
 * fields that `GET /users/{username}` returns but API v1 does not yet
 * document. A bestie is shown only when its profile names exactly one X
 * account AND the documented directory resolves that X handle back to the
 * same RemiNet username. Nothing is guessed from names or handles.
 */
export const PROFILE_FRIEND_STATE_TTL_MS = 2 * 60 * 1000;
export const PROFILE_SOCIAL_NEGATIVE_TTL_MS = 60 * 1000;
export const PROFILE_BESTIES_TTL_MS = 10 * 60 * 1000;
export const PROFILE_BESTIES_LIMIT = 5;
const PROFILE_SOCIAL_CACHE_LIMIT = 200;

export type ProfileFriendState =
  | "friend" | "notFriend" | "self" | "unauthenticated" | "unresolved" | "rateLimited" | "error";

export type ProfileFriendStateResult = {
  ok: true;
  source: "official";
  xHandle: string;
  state: ProfileFriendState;
  remiliaUsername?: string;
  retryAfterMs?: number;
};

export type ProfileBestie = {
  remiliaUsername: string;
  xHandle: string;
  displayName: string;
  avatarUrl: string;
};

export type ProfileBestiesState = "ready" | "empty" | "unauthenticated" | "unresolved" | "rateLimited" | "error";

export type ProfileBestiesResult = {
  ok: true;
  source: "official";
  xHandle: string;
  state: ProfileBestiesState;
  besties: ProfileBestie[];
  remiliaUsername?: string;
};

type BestieCandidate = { username: string; xHandle: string; displayName: string; avatarUrl: string };

export type ProfileSocialClient = Pick<RemiliaApiClient, "resolveDirectory" | "getUserProfile">;

type CacheEntry<T> = { expiresAt: number; value: T };

export class RemiStatsProfileSocialService {
  private readonly friendStates = new Map<string, CacheEntry<ProfileFriendStateResult>>();
  private readonly besties = new Map<string, CacheEntry<ProfileBestiesResult>>();
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(
    protected readonly client: ProfileSocialClient,
    protected readonly authUsername: () => Promise<string>,
    protected readonly now: () => number = Date.now,
  ) {}

  async getFriendStateForXProfile(xHandleInput: string): Promise<ProfileFriendStateResult> {
    const xHandle = exactXHandle(xHandleInput);
    if (!xHandle) return friendResult("", "unresolved");
    const account = await this.authUsername();
    if (!account) return friendResult(xHandle, "unauthenticated");
    return this.cached("friend", this.friendStates, `${account}|${xHandle}`, () => this.loadFriendState(xHandle, account),
      (value) => value.state === "friend" || value.state === "notFriend" || value.state === "self"
        ? PROFILE_FRIEND_STATE_TTL_MS
        : value.state === "unresolved" ? PROFILE_SOCIAL_NEGATIVE_TTL_MS : 0);
  }

  async getBestiesForXProfile(xHandleInput: string): Promise<ProfileBestiesResult> {
    const xHandle = exactXHandle(xHandleInput);
    if (!xHandle) return bestiesResult("", "unresolved");
    const account = await this.authUsername();
    if (!account) return bestiesResult(xHandle, "unauthenticated");
    return this.cached("besties", this.besties, `${account}|${xHandle}`, () => this.loadBesties(xHandle),
      (value) => value.state === "ready" || value.state === "empty"
        ? PROFILE_BESTIES_TTL_MS
        : value.state === "unresolved" ? PROFILE_SOCIAL_NEGATIVE_TTL_MS : 0);
  }

  protected async resolveExactXHandle(xHandle: string): Promise<{ ok: true; username: string } | { ok: false; error: RemiliaApiError }> {
    const directory = await this.client.resolveDirectory([{ type: "x_handle", value: xHandle }]);
    if (!directory.ok) return directory;
    const usernames = new Set<string>();
    for (const item of directory.data.results) {
      if (item.query.type !== "x_handle" || exactXHandle(item.query.value) !== xHandle) continue;
      const username = normalizeRemiliaUsername(item.identity?.handle);
      if (username) usernames.add(username);
    }
    return { ok: true, username: usernames.size === 1 ? [...usernames][0] : "" };
  }

  protected async cached<T>(
    namespace: string,
    cache: Map<string, CacheEntry<T>>,
    key: string,
    load: () => Promise<T>,
    ttlFor: (value: T) => number,
  ): Promise<T> {
    const hit = cache.get(key);
    if (hit && hit.expiresAt > this.now()) return hit.value;
    if (hit) cache.delete(key);
    const pendingKey = `${namespace}:${key}`;
    const inflight = this.pending.get(pendingKey) as Promise<T> | undefined;
    if (inflight) return inflight;
    const request = load().then((value) => {
      const ttl = ttlFor(value);
      if (ttl > 0) {
        cache.set(key, { expiresAt: this.now() + ttl, value });
        while (cache.size > PROFILE_SOCIAL_CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
      }
      return value;
    }).finally(() => this.pending.delete(pendingKey));
    this.pending.set(pendingKey, request);
    return request;
  }

  private async loadBesties(xHandle: string): Promise<ProfileBestiesResult> {
    const resolved = await this.resolveExactXHandle(xHandle);
    if (!resolved.ok) return bestiesFailure(xHandle, resolved.error);
    const owner = resolved.username;
    if (!owner) return bestiesResult(xHandle, "unresolved");
    const profile = await this.client.getUserProfile(owner);
    if (!profile.ok) return profile.error.status === 404 ? bestiesResult(xHandle, "unresolved") : bestiesFailure(xHandle, profile.error, owner);
    if (normalizeRemiliaUsername(profile.data.user.username) !== owner) return bestiesResult(xHandle, "error", [], owner);
    const friends = topFriendUsernames(profile.data.user.friendsDisplayed, owner);
    if (!friends.length) return bestiesResult(xHandle, "empty", [], owner);

    const failures: RemiliaApiError[] = [];
    const candidates = (await Promise.all(friends.map((username) => this.bestieCandidate(username, xHandle, failures))))
      .filter((candidate): candidate is BestieCandidate => candidate !== null);
    if (!candidates.length) {
      return failures.length === friends.length ? bestiesFailure(xHandle, failures[0], owner) : bestiesResult(xHandle, "empty", [], owner);
    }

    const directory = await this.client.resolveDirectory(candidates.map((candidate) => ({ type: "x_handle" as const, value: candidate.xHandle })));
    if (!directory.ok) return bestiesFailure(xHandle, directory.error, owner);
    const confirmed = new Map<string, Set<string>>();
    for (const item of directory.data.results) {
      const queried = item.query.type === "x_handle" ? exactXHandle(item.query.value) : "";
      const username = normalizeRemiliaUsername(item.identity?.handle);
      if (!queried || !username || unavailableMapping(item.identity)) continue;
      const usernames = confirmed.get(queried) ?? new Set<string>();
      usernames.add(username);
      confirmed.set(queried, usernames);
    }
    const seenXHandles = new Set<string>();
    const besties: ProfileBestie[] = [];
    for (const candidate of candidates) {
      const matches = confirmed.get(candidate.xHandle);
      if (!matches || matches.size !== 1 || !matches.has(candidate.username) || seenXHandles.has(candidate.xHandle)) continue;
      seenXHandles.add(candidate.xHandle);
      besties.push({
        remiliaUsername: candidate.username,
        xHandle: candidate.xHandle,
        displayName: candidate.displayName || candidate.username,
        avatarUrl: candidate.avatarUrl,
      });
    }
    return bestiesResult(xHandle, besties.length ? "ready" : "empty", besties, owner);
  }

  /** Reads one friend's profile and keeps it only when it names exactly one X account. */
  private async bestieCandidate(username: string, viewedXHandle: string, failures: RemiliaApiError[]): Promise<BestieCandidate | null> {
    const friend = await this.client.getUserProfile(username);
    if (!friend.ok) {
      if (friend.error.status !== 404) failures.push(friend.error);
      return null;
    }
    if (unavailableMapping(friend.data.user) || normalizeRemiliaUsername(friend.data.user.username) !== username) return null;
    const connections = Array.isArray(friend.data.user.connections) ? friend.data.user.connections : null;
    const xHandles = new Set(identifiersFromConnections(connections?.filter(value => !unavailableMapping(value)) ?? null)
      .filter((identifier) => identifier.type === "x_handle")
      .map((identifier) => exactXHandle(identifier.value)));
    const [linked] = [...xHandles];
    if (xHandles.size !== 1 || !linked || linked === viewedXHandle) return null;
    return {
      username,
      xHandle: linked,
      displayName: textValue(friend.data.user.displayName),
      avatarUrl: typeof friend.data.user.pfpUrl === "string" ? absoluteRemiliaMediaUrl(friend.data.user.pfpUrl) : "",
    };
  }

  private async loadFriendState(xHandle: string, account: string): Promise<ProfileFriendStateResult> {
    const resolved = await this.resolveExactXHandle(xHandle);
    if (!resolved.ok) return friendFailure(xHandle, resolved.error);
    const username = resolved.username;
    if (!username) return friendResult(xHandle, "unresolved");
    if (username === account) return friendResult(xHandle, "self", username);
    const profile = await this.client.getUserProfile(username, { authenticated: true });
    if (!profile.ok) {
      return profile.error.status === 404 ? friendResult(xHandle, "unresolved") : friendFailure(xHandle, profile.error, username);
    }
    if (normalizeRemiliaUsername(profile.data.user.username) !== username) return friendResult(xHandle, "error", username);
    if (profile.data.isOwnProfile === true) return friendResult(xHandle, "self", username);
    if (profile.data.isAuthenticated !== true) return friendResult(xHandle, "unauthenticated", username);
    const areFriends = profile.data.viewerContext?.areFriends;
    if (typeof areFriends !== "boolean") return friendResult(xHandle, "error", username);
    return friendResult(xHandle, areFriends ? "friend" : "notFriend", username);
  }
}

export function exactXHandle(value: unknown): string {
  if (typeof value !== "string") return "";
  const candidate = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(candidate) ? normalizeXHandle(candidate) : "";
}

export function socialFailureState(error: RemiliaApiError): "unauthenticated" | "rateLimited" | "error" {
  if (error.category === "authentication" || ["unauthorized", "invalid_token", "auth_unavailable", "insufficient_scope", "requires_user"].includes(error.code)) {
    return "unauthenticated";
  }
  return error.status === 429 || error.category === "rate_limit" ? "rateLimited" : "error";
}

/** Reads at most five unique RemiNet usernames from the profile's displayed top friends. */
function unavailableMapping(value: unknown): boolean {
  const row = value as Record<string, unknown> | null;
  return row?.blocked === true || row?.isBlocked === true || row?.suspended === true || row?.isSuspended === true
    || row?.status === "blocked" || row?.status === "suspended";
}

export function topFriendUsernames(value: unknown, owner: string): string[] {
  if (!Array.isArray(value)) return [];
  const usernames: string[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    if (unavailableMapping(record)) continue;
    const username = normalizeRemiliaUsername(record.userHandle ?? record.username ?? record.handle);
    if (!username || username === owner || usernames.includes(username)) continue;
    usernames.push(username);
    if (usernames.length >= PROFILE_BESTIES_LIMIT) break;
  }
  return usernames;
}

function bestiesFailure(xHandle: string, error: RemiliaApiError, remiliaUsername?: string): ProfileBestiesResult {
  return bestiesResult(xHandle, socialFailureState(error), [], remiliaUsername);
}

function bestiesResult(xHandle: string, state: ProfileBestiesState, besties: ProfileBestie[] = [], remiliaUsername?: string): ProfileBestiesResult {
  return { ok: true, source: "official", xHandle, state, besties, ...(remiliaUsername ? { remiliaUsername } : {}) };
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}

function friendFailure(xHandle: string, error: RemiliaApiError, remiliaUsername?: string): ProfileFriendStateResult {
  const state = socialFailureState(error);
  return {
    ...friendResult(xHandle, state, remiliaUsername),
    ...(state === "rateLimited" && typeof error.retryAfterMs === "number" ? { retryAfterMs: error.retryAfterMs } : {}),
  };
}

function friendResult(xHandle: string, state: ProfileFriendState, remiliaUsername?: string): ProfileFriendStateResult {
  return { ok: true, source: "official", xHandle, state, ...(remiliaUsername ? { remiliaUsername } : {}) };
}
