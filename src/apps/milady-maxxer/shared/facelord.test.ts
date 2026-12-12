import { describe, expect, it } from "vitest";
import {
  facelordAvatarCssUrl,
  facelordDisplayName,
  isFacelordCandidate,
  isFacelordMode,
  looksLikeFullName,
  resolveFacelordDecision,
  type FacelordSettings,
} from "./facelord";
import { DEFAULT_SETTINGS } from "./constants";

const enabled: FacelordSettings = {
  facelordMode: "kagamify",
  facelordAutoDetect: true,
  facelordHandles: ["listed"],
  facelordAllowHandles: ["allowed"],
  facelordIncludeSelf: false,
  whitelistHandles: ["alwaysshow"],
};
const post = { handle: "someone", isSelf: false, isCollectionMember: false, beetleExempt: false, candidate: true };

describe("Facelord Fixer", () => {
  it("is off by default", () => {
    expect(DEFAULT_SETTINGS.facelordMode).toBe("off");
    expect(DEFAULT_SETTINGS.facelordAutoDetect).toBe(false);
    expect(resolveFacelordDecision(post, DEFAULT_SETTINGS)).toBeNull();
  });

  it("recognizes plain personal full names conservatively", () => {
    for (const name of ["Jane Smith", "José Álvarez", "Mary J. Blige", "Seán O'Brien", "Anne-Marie Duff"]) {
      expect(looksLikeFullName(name), name).toBe(true);
    }
    for (const name of ["jane smith", "Jane", "JANE SMITH", "Jane Smith 2", "milady.eth", "The Daily News", "Remilia Labs", "Jane 🌸 Smith", "Anon Smith", null]) {
      expect(looksLikeFullName(name), String(name)).toBe(false);
    }
  });

  it("only treats classifier-scored non-Milady custom avatars as candidates", () => {
    const base = { displayName: "Jane Smith", nameHasDecorations: false, avatarUrl: "https://pbs.twimg.com/profile_images/1/a.jpg", classifierScored: true, classifierMatched: false };
    expect(isFacelordCandidate(base)).toBe(true);
    expect(isFacelordCandidate({ ...base, classifierMatched: true })).toBe(false);
    expect(isFacelordCandidate({ ...base, classifierScored: false })).toBe(false);
    expect(isFacelordCandidate({ ...base, nameHasDecorations: true })).toBe(false);
    expect(isFacelordCandidate({ ...base, avatarUrl: "https://abs.twimg.com/sticky/default_profile_images/default_profile.png" })).toBe(false);
  });

  it("applies manual and heuristic matches but honors every exemption", () => {
    expect(resolveFacelordDecision(post, enabled)).toEqual({ view: "kagamify", reason: "heuristic" });
    expect(resolveFacelordDecision({ ...post, handle: "listed", candidate: false }, enabled)).toEqual({ view: "kagamify", reason: "manual" });
    expect(resolveFacelordDecision(post, { ...enabled, facelordAutoDetect: false })).toBeNull();
    expect(resolveFacelordDecision({ ...post, handle: "allowed" }, enabled)).toBeNull();
    expect(resolveFacelordDecision({ ...post, handle: "alwaysshow" }, enabled)).toBeNull();
    expect(resolveFacelordDecision({ ...post, isCollectionMember: true }, enabled)).toBeNull();
    expect(resolveFacelordDecision({ ...post, beetleExempt: true }, enabled)).toBeNull();
    expect(resolveFacelordDecision({ ...post, isSelf: true }, enabled)).toBeNull();
    expect(resolveFacelordDecision({ ...post, isSelf: true }, { ...enabled, facelordIncludeSelf: true })).not.toBeNull();
    expect(resolveFacelordDecision({ ...post, handle: null }, enabled)).toBeNull();
  });

  it("builds deterministic local substitutes", () => {
    expect(facelordDisplayName("someone", "kagamify")).toBe(facelordDisplayName("someone", "kagamify"));
    expect(facelordDisplayName("someone", "kagamify")).toMatch(/^[a-z-]+ \S \d{4}$/);
    expect(facelordDisplayName("someone", "scramble")).toMatch(/^user\d{8}$/);
    const avatar = facelordAvatarCssUrl("someone", "kagamify");
    expect(avatar.startsWith('url("data:image/svg+xml,')).toBe(true);
    expect(avatar).not.toMatch(/https?:/);
    expect(isFacelordMode("scramble")).toBe(true);
    expect(isFacelordMode("erase")).toBe(false);
  });
});
