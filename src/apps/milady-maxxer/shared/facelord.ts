// ---------------------------------------------------------------------------
// Facelord Fixer (#19)
//
// Opt-in, presentation-only handling for accounts that appear to post under a
// real face and full name. The packaged classifier is a binary Milady model and
// has no face class, so automatic detection is deliberately conservative:
//   - the avatar was scored by the existing classifier and is not Milady,
//   - the avatar is not X's default image, and
//   - the display name reads like a plain personal full name.
// No new model, network request, or inference pass is added. Manual lists
// always win over the heuristic, and the allow list always wins over both.
// ---------------------------------------------------------------------------

export type FacelordMode = "off" | "minimize" | "kagamify" | "scramble";
export type FacelordView = Exclude<FacelordMode, "off">;
export type FacelordReason = "manual" | "heuristic";

export const FACELORD_MODES: readonly FacelordMode[] = ["off", "minimize", "kagamify", "scramble"];

export interface FacelordSettings {
  facelordMode: FacelordMode;
  facelordAutoDetect: boolean;
  facelordHandles: string[];
  facelordAllowHandles: string[];
  facelordIncludeSelf: boolean;
  whitelistHandles: string[];
}

export function isFacelordMode(value: unknown): value is FacelordMode {
  return typeof value === "string" && (FACELORD_MODES as readonly string[]).includes(value);
}

const NAME_TOKEN = /^(?=.*\p{Ll})\p{Lu}[\p{Ll}\p{M}]*(?:['’-]\p{L}[\p{Ll}\p{M}]*)*$/u;
const INITIAL_TOKEN = /^\p{Lu}\.$/u;
// Words that commonly appear in brand, project, or role names rather than personal names.
const NON_PERSON_WORDS = new Set([
  "the", "official", "news", "media", "labs", "lab", "inc", "llc", "ltd", "dao", "club", "team", "bot",
  "studio", "studios", "capital", "ventures", "fund", "network", "protocol", "app", "daily", "world",
  "community", "foundation", "group", "store", "shop", "games", "music", "records", "podcast", "fan",
  "fans", "updates", "alerts", "support", "help", "real", "not", "anon", "milady", "remilia",
]);

/**
 * True when a display name reads like "Firstname Lastname": two to four
 * capitalized letter-only words (a middle initial is allowed), without digits,
 * emoji, symbols, or brand words.
 */
export function looksLikeFullName(displayName: string | null | undefined): boolean {
  const name = (displayName ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 5 || name.length > 40) return false;
  const tokens = name.split(" ");
  if (tokens.length < 2 || tokens.length > 4) return false;
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  if (!NAME_TOKEN.test(first) || !NAME_TOKEN.test(last)) return false;
  for (const token of tokens.slice(1, -1)) {
    if (!NAME_TOKEN.test(token) && !INITIAL_TOKEN.test(token)) return false;
  }
  return !tokens.some((token) => NON_PERSON_WORDS.has(token.toLowerCase().replace(/\.$/, "")));
}

export interface FacelordCandidateInput {
  displayName: string | null | undefined;
  /** The display name renders emoji or images, which plain personal names do not. */
  nameHasDecorations: boolean;
  avatarUrl: string | null | undefined;
  /** The existing Milady classifier produced a score for this avatar. */
  classifierScored: boolean;
  classifierMatched: boolean;
}

/** Heuristic name/avatar signal recorded once per processed post. */
export function isFacelordCandidate(input: FacelordCandidateInput): boolean {
  if (!input.classifierScored || input.classifierMatched) return false;
  if (input.nameHasDecorations) return false;
  if (!input.avatarUrl || input.avatarUrl.includes("default_profile_images")) return false;
  return looksLikeFullName(input.displayName);
}

export interface FacelordPostInput {
  handle: string | null | undefined;
  isSelf: boolean;
  /** Post belongs to a Maxxer collection (Milady avatar, Milady list, or beetles). */
  isCollectionMember: boolean;
  beetleExempt: boolean;
  candidate: boolean;
}

export interface FacelordDecision {
  view: FacelordView;
  reason: FacelordReason;
}

export function resolveFacelordDecision(
  input: FacelordPostInput,
  settings: FacelordSettings,
): FacelordDecision | null {
  if (settings.facelordMode === "off") return null;
  const handle = input.handle ?? "";
  if (!handle) return null;
  if (input.isSelf && !settings.facelordIncludeSelf) return null;
  if (settings.facelordAllowHandles.includes(handle) || settings.whitelistHandles.includes(handle)) return null;
  if (input.isCollectionMember || input.beetleExempt) return null;
  if (settings.facelordHandles.includes(handle)) return { view: settings.facelordMode, reason: "manual" };
  if (settings.facelordAutoDetect && input.candidate) return { view: settings.facelordMode, reason: "heuristic" };
  return null;
}

// ---------------------------------------------------------------------------
// Deterministic substitutes. They depend only on the handle so a post renders
// the same substitute on every pass and after a reload.
// ---------------------------------------------------------------------------

export function handleSeed(handle: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < handle.length; index += 1) {
    hash ^= handle.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const KAGAMI_NAMES = ["kagami", "kagamin", "miya", "remi", "lain", "mi-chan", "tama", "yuki"];
const KAGAMI_MARKS = ["✿", "♡", "✧", "☆", "❀"];

export function facelordDisplayName(handle: string, view: FacelordView): string {
  const seed = handleSeed(handle);
  const digits = String(seed % 10000).padStart(4, "0");
  if (view === "kagamify") {
    const name = KAGAMI_NAMES[seed % KAGAMI_NAMES.length];
    const mark = KAGAMI_MARKS[(seed >>> 8) % KAGAMI_MARKS.length];
    return `${name} ${mark} ${digits}`;
  }
  return `user${String(seed % 100000000).padStart(8, "0")}`;
}

const KAGAMI_BACKGROUNDS = ["#f6d6e3", "#d9ecf7", "#e6e0f8", "#f9efc8", "#dff2df", "#fbe0cf"];

/** Inline SVG avatar; no network request and no packaged asset needed. */
export function facelordAvatarSvg(handle: string, view: FacelordView): string {
  if (view !== "kagamify") {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">',
      '<rect width="40" height="40" fill="#cfd9de"/>',
      '<circle cx="20" cy="15" r="7" fill="#ffffff"/>',
      '<path d="M6 40c1-9 7-14 14-14s13 5 14 14z" fill="#ffffff"/>',
      "</svg>",
    ].join("");
  }
  const seed = handleSeed(handle);
  const background = KAGAMI_BACKGROUNDS[seed % KAGAMI_BACKGROUNDS.length];
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">',
    `<rect width="40" height="40" fill="${background}"/>`,
    '<path d="M7 40V20C7 10 13 5 20 5s13 5 13 15v20z" fill="#1c1a22"/>',
    '<ellipse cx="20" cy="22" rx="9" ry="10" fill="#fff4ec"/>',
    '<path d="M11 19c2-6 5-8 9-8s7 2 9 8c-3-2-6-3-9-3s-6 1-9 3z" fill="#1c1a22"/>',
    '<ellipse cx="16.5" cy="22.5" rx="1.6" ry="2.2" fill="#1c1a22"/>',
    '<ellipse cx="23.5" cy="22.5" rx="1.6" ry="2.2" fill="#1c1a22"/>',
    '<path d="M18.5 28q1.5 1 3 0" stroke="#c76b7e" stroke-width="0.8" fill="none" stroke-linecap="round"/>',
    "</svg>",
  ].join("");
}

export function facelordAvatarCssUrl(handle: string, view: FacelordView): string {
  return `url("data:image/svg+xml,${encodeURIComponent(facelordAvatarSvg(handle, view))}")`;
}
