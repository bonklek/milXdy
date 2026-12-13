import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  JUNK_TESSY_INPUTS,
  JUNK_TESSY_MATERIAL,
  classifyCraftJunk,
  craftOutcome,
  describeQuickCraftPlan,
  planJunkTessyAssembly,
  planQuickCrunch,
  stagingConfirmed,
  stagingSlotsFor,
  type CraftInventoryItem,
} from "./reminet-junk-quick-actions-logic";

const junk = (type: string, count: number | null, extra: Partial<CraftInventoryItem> = {}): CraftInventoryItem => ({ type, count, ...extra });

describe("junk eligibility", () => {
  it("considers only loose junk and excludes protected, locked, equipped, unavailable, and unknown items", () => {
    const result = classifyCraftJunk([
      junk("bottle_cap", 3),
      junk("green", 4),
      junk("hammer_t2", 1),
      junk("trophy_prism", 1),
      junk("cheese", 9),
      junk("tv_shelf", 1),
      junk("junk_cube_t1", 5),
      junk("old_boot", 2, { locked: true }),
      junk("rusty_can", 2, { equipped: true }),
      junk("spring", 2, { unavailable: true }),
      junk("mystery", null),
      junk("empty_bag", 0),
      junk("<bad>", 2),
    ]);
    expect(result.eligible).toEqual([{ type: "bottle_cap", count: 3 }]);
    expect(Object.fromEntries(result.excluded.map((item) => [item.type, item.reason]))).toEqual({
      green: "protected", hammer_t2: "protected", trophy_prism: "protected", cheese: "protected", tv_shelf: "protected",
      junk_cube_t1: "protected", old_boot: "locked", rusty_can: "equipped", spring: "unavailable", mystery: "unknown-count",
      empty_bag: "empty", "<bad>": "invalid",
    });
  });
});

describe("quick crunch planning", () => {
  it("previews two eligible junk units and the total possible crunches", () => {
    const plan = planQuickCrunch([junk("bottle_cap", 3), junk("paperclip", 2), junk("green", 8)]);
    expect(plan).toMatchObject({ status: "ready", action: "crunch", inputs: ["bottle_cap", "bottle_cap"], repeatable: 2 });
    expect(describeQuickCraftPlan(plan)).toContain("2 × bottle_cap");
    expect(describeQuickCraftPlan(plan)).toContain("Nothing is crafted until you press RemiliaNET's Craft button");
  });

  it("pairs different junk types when no type has two units", () => {
    expect(planQuickCrunch([junk("bottle_cap", 1), junk("paperclip", 1)])).toMatchObject({ status: "ready", inputs: ["bottle_cap", "paperclip"] });
  });

  it("reports zero and insufficient eligible junk without a plan", () => {
    expect(planQuickCrunch([junk("green", 2)])).toMatchObject({ status: "unavailable", reason: "No eligible loose junk." });
    expect(planQuickCrunch([junk("bottle_cap", 1)])).toMatchObject({ status: "unavailable", reason: expect.stringContaining("needs two") });
    expect(planQuickCrunch([junk("unrecognized", 4)])).toMatchObject({ status: "unavailable" });
    expect(planQuickCrunch([])).toMatchObject({ status: "unavailable" });
  });
});

describe("junk Tessy assembly planning", () => {
  it("is available only when enough crunch output is present", () => {
    expect(planJunkTessyAssembly([junk(JUNK_TESSY_MATERIAL, JUNK_TESSY_INPUTS - 1)])).toMatchObject({ status: "unavailable" });
    expect(planJunkTessyAssembly([junk(JUNK_TESSY_MATERIAL, 7, { unavailable: true })])).toMatchObject({ status: "unavailable" });
    expect(planJunkTessyAssembly([junk(JUNK_TESSY_MATERIAL, 7)])).toMatchObject({
      status: "ready", action: "tessy", inputs: Array(JUNK_TESSY_INPUTS).fill(JUNK_TESSY_MATERIAL), repeatable: 2,
    });
  });
});

describe("staging and confirmation", () => {
  it("stages only into empty native slots and never replaces a selection", () => {
    const slots = ["input1", "input2", "input3"];
    expect(stagingSlotsFor(slots, { input3: "other" }, ["a", "b"])).toBeNull();
    expect(stagingSlotsFor(slots, {}, ["a", "b"])).toEqual(["input1", "input2"]);
    expect(stagingSlotsFor(slots, { input2: "green" }, ["a", "b"])).toBeNull();
    expect(stagingSlotsFor(["input1"], {}, ["a", "b"])).toBeNull();
    expect(stagingConfirmed({ input1: "a", input2: "b" }, ["input1", "input2"], ["a", "b"])).toBe(true);
    expect(stagingConfirmed({ input1: "a" }, ["input1", "input2"], ["a", "b"])).toBe(false);
  });

  it("claims success only when the native inventory drops by exactly the staged inputs", () => {
    const before = new Map([["bottle_cap", 3], ["old_boot", 2]]);
    expect(craftOutcome(before, new Map(before), ["bottle_cap", "bottle_cap"])).toBe("unchanged");
    expect(craftOutcome(before, new Map([["bottle_cap", 1], ["junk_cube_t1", 1]]), ["bottle_cap", "bottle_cap"])).toBe("confirmed");
    expect(craftOutcome(before, new Map([["bottle_cap", 2], ["old_boot", 2]]), ["bottle_cap", "bottle_cap"])).toBe("unexpected");
    expect(craftOutcome(before, new Map([["old_boot", 2]]), ["bottle_cap", "old_boot"])).toBe("unexpected");
    expect(craftOutcome(new Map([["junk_cube_t1", 4]]), new Map([["junk_cube_t1", 1], ["junk_cube_t2", 1]]),
      Array(3).fill("junk_cube_t1"))).toBe("confirmed");
    expect(craftOutcome(new Map([["bottle_cap", 2]]), new Map(), ["bottle_cap", "bottle_cap"])).toBe("unexpected");
    expect(craftOutcome(new Map(), new Map(), ["bottle_cap"])).toBe("unexpected");
  });
});

describe("junk quick action boundaries", () => {
  it("never submits, fetches, or auto-runs; actions require trusted clicks on the native craft surface", async () => {
    const runtime = await readFile(new URL("./reminet-junk-quick-actions.ts", import.meta.url), "utf8");
    const host = await readFile(new URL("./reminet-craft-fast-path-runtime.ts", import.meta.url), "utf8");
    for (const forbidden of ["fetch(", "XMLHttpRequest", "/api/", "chrome.", ".click()", "dispatchEvent", "WebSocket"]) {
      expect(runtime).not.toContain(forbidden);
    }
    expect(runtime).toContain("event.isTrusted");
    expect(runtime).toContain('store.mode !== "assemble"');
    expect(runtime).toContain("craftOutcome(");
    expect(host).toContain("junkActions.sync()");
    expect(host).toContain("junkActions.dispose()");
  });
});
