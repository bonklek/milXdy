import { afterEach, expect, it, vi } from "vitest";
import { allowFacelordHandle } from "./facelord-effects";

afterEach(() => vi.unstubAllGlobals());

it("writes the facelord never-fix list through the app's sync storage area, not chrome.storage", async () => {
  vi.stubGlobal("chrome", { storage: { sync: { set: () => { throw new Error("direct chrome.storage access"); } } } });
  const set = vi.fn(async () => undefined);
  allowFacelordHandle("@Alice", { facelordAllowHandles: [], facelordHandles: ["alice", "bob"] }, { set });
  expect(set).toHaveBeenCalledWith({ facelordAllowHandles: ["alice"], facelordHandles: ["bob"] });
  set.mockClear();
  allowFacelordHandle("alice", { facelordAllowHandles: ["alice"], facelordHandles: [] }, { set });
  allowFacelordHandle("carol", { facelordAllowHandles: [], facelordHandles: [] }, null);
  expect(set).not.toHaveBeenCalled();
});
