import { describe, expect, it } from "vitest";
import {
  cardThemeForTreatment,
  collectionForSource,
  isMatchTreatment,
  isOtherTreatment,
  resolvePostTreatment,
  settingsChangeNeedsReprocess,
  beetlePresence,
  shouldLookUpBeetles,
  type CollectionTreatmentSettings,
} from "./collection-treatment";
import { DEFAULT_SETTINGS } from "./constants";

const base: CollectionTreatmentSettings = {
  includeRemiStatsBeetles: true,
  hideNonMiladyOrBeetlePosts: false,
  maxxerMiladyTreatment: "maxxed",
  maxxerBeetleTreatment: "maxxed",
  maxxerOtherTreatment: "neutral",
};

describe("Maxxer collection treatments", () => {
  it("keeps the shipped defaults equivalent to the previous behavior", () => {
    expect(DEFAULT_SETTINGS).toMatchObject(base);
    expect(resolvePostTreatment({ isMatch: true, source: "onnx" }, base)).toBe("maxxed");
    expect(resolvePostTreatment({ isMatch: false }, base)).toBe("neutral");
    expect(resolvePostTreatment({ isMatch: false }, { ...base, hideNonMiladyOrBeetlePosts: true })).toBe("hidden");
  });

  it("routes matches to their collection treatment", () => {
    const settings = { ...base, maxxerMiladyTreatment: "lower-tier", maxxerBeetleTreatment: "neutral" } as const;
    expect(collectionForSource("remistats")).toBe("beetles");
    expect(collectionForSource("manual")).toBe("milady");
    expect(resolvePostTreatment({ isMatch: true, source: "onnx" }, settings)).toBe("lower-tier");
    expect(resolvePostTreatment({ isMatch: true, source: "manual" }, settings)).toBe("lower-tier");
    expect(resolvePostTreatment({ isMatch: true, source: "remistats" }, settings)).toBe("neutral");
  });

  it("minimizes other posts reversibly and never minimizes beetle holders or reply context", () => {
    const settings = { ...base, maxxerOtherTreatment: "minimized" } as const;
    expect(resolvePostTreatment({ isMatch: false }, settings)).toBe("minimized");
    expect(resolvePostTreatment({ isMatch: false, revealed: true }, settings)).toBe("neutral");
    expect(resolvePostTreatment({ isMatch: false, beetleExempt: true }, settings)).toBe("neutral");
    expect(resolvePostTreatment({ isMatch: false, beetleExempt: true }, { ...settings, hideNonMiladyOrBeetlePosts: true })).toBe("neutral");
    expect(resolvePostTreatment({ isMatch: false, replyContext: true }, settings)).toBe("neutral");
    expect(resolvePostTreatment({ isMatch: false }, { ...base, maxxerOtherTreatment: "lower-tier" })).toBe("lower-tier");
  });

  it("only looks up beetles when they are a collection or need protection", () => {
    const off = { ...base, includeRemiStatsBeetles: false };
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, facelordMode: "minimize" })).toBe(true);
    expect(shouldLookUpBeetles(off)).toBe(false);
    expect(shouldLookUpBeetles({ ...off, facelordMode: "minimize" })).toBe(true);
    expect(shouldLookUpBeetles(base)).toBe(true);
    expect(shouldLookUpBeetles({ ...off, maxxerOtherTreatment: "minimized" })).toBe(true);
    expect(shouldLookUpBeetles({ ...off, maxxerOtherTreatment: "lower-tier" })).toBe(false);
    expect(shouldLookUpBeetles({ ...off, hideNonMiladyOrBeetlePosts: true })).toBe(true);
  });

  it("maps lower tier onto the silver card and neutral onto no card", () => {
    expect(cardThemeForTreatment("full", "maxxed")).toBe("full");
    expect(cardThemeForTreatment("full", "lower-tier")).toBe("silver-only");
    expect(cardThemeForTreatment("off", "lower-tier")).toBe("off");
    expect(cardThemeForTreatment("no-premium", "neutral")).toBe("off");
  });

  it("reprocesses surfaces only for membership-affecting changes", () => {
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, maxxerMiladyTreatment: "neutral" })).toBe(false);
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, facelordMode: "scramble" } as typeof DEFAULT_SETTINGS)).toBe(false);
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, includeRemiStatsBeetles: false })).toBe(true);
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, maxxerOtherTreatment: "minimized" })).toBe(true);
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, unfollowSuggestions: true })).toBe(true);
    expect(settingsChangeNeedsReprocess(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, whitelistHandles: ["a"] })).toBe(true);
  });

  it("validates stored values", () => {
    expect(isMatchTreatment("lower-tier")).toBe(true);
    expect(isMatchTreatment("minimized")).toBe(false);
    expect(isOtherTreatment("minimized")).toBe(true);
    expect(isOtherTreatment("maxxed")).toBe(false);
    expect(isOtherTreatment(undefined)).toBe(false);
  });
});

it("distinguishes missing links from failed or partial beetle lookups", () => {
  expect(beetlePresence({ beetleCount: null, sources: ["remilia-api-v1:directory:notFound"] })).toBe(false);
  expect(beetlePresence({ beetleCount: null })).toBeNull();
  expect(beetlePresence({ beetleCount: 0 })).toBe(false);
  expect(beetlePresence({ beetleCount: 1 })).toBe(true);
});
