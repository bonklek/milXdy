import {
  DEFAULT_BEETLE_TREATMENT,
  DEFAULT_MILADY_TREATMENT,
  DEFAULT_OTHER_TREATMENT,
} from "./collection-treatment";
import type {
  CollectedAvatarMap,
  DetectionStats,
  ExtensionSettings,
  MatchedAccountMap,
  PlayerStats,
} from "./types";

export const DEFAULT_SETTINGS: ExtensionSettings = {
  mode: "milady",
  whitelistHandles: [],
  miladyListHandles: [],
  includeRemiStatsBeetles: true,
  hideNonMiladyOrBeetlePosts: false,
  soundEnabled: true,
  showLevelBadge: true,
  cardTheme: "full" as const,
  maxxerMiladyTreatment: DEFAULT_MILADY_TREATMENT,
  maxxerBeetleTreatment: DEFAULT_BEETLE_TREATMENT,
  maxxerOtherTreatment: DEFAULT_OTHER_TREATMENT,
  facelordMode: "off",
  facelordAutoDetect: false,
  facelordHandles: [],
  facelordAllowHandles: [],
  facelordIncludeSelf: false,
  unfollowSuggestions: false,
  unfollowKeepHandles: [],
};

export const DEFAULT_STATS: DetectionStats = {
  tweetsScanned: 0,
  avatarsChecked: 0,
  cacheHits: 0,
  postsMatched: 0,
  modelMatches: 0,
  errors: 0,
  lastMatchAt: null,
};

export const DEFAULT_MATCHED_ACCOUNTS: MatchedAccountMap = {};
export const DEFAULT_COLLECTED_AVATARS: CollectedAvatarMap = {};
export const DEFAULT_PLAYER_STATS: PlayerStats = { totalLikesGiven: 0 };

export const CLASSIFIER_MODEL_INPUT_SIZE = 128;
export const CLASSIFIER_MODEL_CHANNELS = 3;
export const CLASSIFIER_MODEL_MEAN: [number, number, number] = [0.485, 0.456, 0.406];
export const CLASSIFIER_MODEL_STD: [number, number, number] = [0.229, 0.224, 0.225];
export const CLASSIFIER_MODEL_METADATA_URL = "generated/milady-mobilenetv3-small.meta.json";
export const CLASSIFIER_MODEL_URL = "models/milady-mobilenetv3-small.onnx";
