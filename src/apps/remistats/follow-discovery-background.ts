import { remiliaApiClient } from "../../platform/background/remilia-api-registration";
import {
  FOLLOW_DISCOVERY_SETTING_KEY,
  FOLLOW_GRAPH_OBSERVE_LIMIT,
  FOLLOW_GRAPH_STORAGE_KEY,
  RemiStatsFollowDiscoveryService,
  type FollowObservation,
} from "./follow-discovery";

export type FollowDiscoveryMessage =
  | { type: "remistats:followGraphObserve"; selfXHandle: string; observations: FollowObservation[] }
  | { type: "remistats:followDiscoveryRecommendations"; selfXHandle: string }
  | { type: "remistats:followDiscoveryDismiss"; remiliaUsername: string }
  | { type: "remistats:followGraphReset" };

/** Strict shape checks: bounded arrays, no extra keys, booleans only for visible follow state. */
export function isFollowDiscoveryMessage(value: unknown): value is FollowDiscoveryMessage {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "remistats:followGraphObserve":
      return hasOnlyKeys(value, ["type", "selfXHandle", "observations"])
        && typeof value.selfXHandle === "string"
        && Array.isArray(value.observations)
        && value.observations.length <= FOLLOW_GRAPH_OBSERVE_LIMIT
        && value.observations.every((entry) => isRecord(entry)
          && hasOnlyKeys(entry, ["xHandle", "following", "followsYou"])
          && typeof entry.xHandle === "string"
          && typeof entry.following === "boolean"
          && typeof entry.followsYou === "boolean");
    case "remistats:followDiscoveryRecommendations":
      return hasOnlyKeys(value, ["type", "selfXHandle"]) && typeof value.selfXHandle === "string";
    case "remistats:followDiscoveryDismiss":
      return hasOnlyKeys(value, ["type", "remiliaUsername"]) && typeof value.remiliaUsername === "string";
    case "remistats:followGraphReset":
      return hasOnlyKeys(value, ["type"]);
    default:
      return false;
  }
}

export function handleFollowDiscoveryMessage(service: RemiStatsFollowDiscoveryService, message: FollowDiscoveryMessage): Promise<Record<string, unknown>> {
  switch (message.type) {
    case "remistats:followGraphObserve":
      return service.observe(message.selfXHandle, message.observations);
    case "remistats:followDiscoveryRecommendations":
      return service.recommendations(message.selfXHandle);
    case "remistats:followDiscoveryDismiss":
      return service.dismiss(message.remiliaUsername);
    case "remistats:followGraphReset":
      return service.reset();
  }
}

/** Creates the background service and deletes the local graph whenever the setting turns off. */
export function createFollowDiscoveryService(authUsername: () => Promise<string>): RemiStatsFollowDiscoveryService {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes[FOLLOW_DISCOVERY_SETTING_KEY] && changes[FOLLOW_DISCOVERY_SETTING_KEY].newValue !== true) {
      void chrome.storage.local.remove(FOLLOW_GRAPH_STORAGE_KEY);
    }
  });
  return new RemiStatsFollowDiscoveryService(
    remiliaApiClient,
    {
      async get(key) { return (await chrome.storage.local.get(key))[key]; },
      set: (key, value) => chrome.storage.local.set({ [key]: value }),
      remove: (key) => chrome.storage.local.remove(key),
    },
    async () => (await chrome.storage.sync.get({ [FOLLOW_DISCOVERY_SETTING_KEY]: false }))[FOLLOW_DISCOVERY_SETTING_KEY] === true,
    authUsername,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const keys = new Set(allowed);
  return Object.keys(value).every((key) => keys.has(key));
}
