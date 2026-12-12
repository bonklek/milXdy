import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "./constants";
import { loadSettings, SETTINGS_SYNC_KEYS } from "./storage";

function stubSync(values: Record<string, unknown>) {
  vi.stubGlobal("chrome", {
    storage: { sync: { get: async (defaults: Record<string, unknown>) => ({ ...defaults, ...values }) } },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("Maxxer settings storage", () => {
  it("loads collection treatments and rejects unknown values", async () => {
    stubSync({ maxxerMiladyTreatment: "lower-tier", maxxerBeetleTreatment: "minimized", maxxerOtherTreatment: "minimized" });
    const settings = await loadSettings();
    expect(settings.maxxerMiladyTreatment).toBe("lower-tier");
    expect(settings.maxxerBeetleTreatment).toBe(DEFAULT_SETTINGS.maxxerBeetleTreatment);
    expect(settings.maxxerOtherTreatment).toBe("minimized");
  });

  it("observes every persisted settings key", () => {
    expect([...SETTINGS_SYNC_KEYS].sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });
});
