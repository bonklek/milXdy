import { describe, expect, it } from "vitest";
import { bestiesFromResponse } from "./profile-besties-view";
import { exactXHandle, friendStateFromResponse } from "./profile-social-view";

describe("RemiNet profile friend view model", () => {
  it("accepts only settled states with a clean RemiNet username", () => {
    expect(friendStateFromResponse({ ok: true, state: "friend", remiliaUsername: "~Bestie" })).toEqual({ state: "friend", remiliaUsername: "bestie" });
    expect(friendStateFromResponse({ ok: true, state: "notFriend", remiliaUsername: "stranger" })).toEqual({ state: "notFriend", remiliaUsername: "stranger" });
    expect(friendStateFromResponse({ ok: true, state: "notFriend", remiliaUsername: "<script>" })).toEqual({ state: "error" });
    expect(friendStateFromResponse({ ok: true, state: "friend" })).toEqual({ state: "error" });
  });

  it("maps transport and policy failures without leaking response details", () => {
    expect(friendStateFromResponse(null)).toEqual({ state: "error" });
    expect(friendStateFromResponse({ ok: false, authRequired: true, message: "secret" })).toEqual({ state: "unauthenticated" });
    expect(friendStateFromResponse({ ok: false, error: "MESSAGE_POLICY_REJECTED" })).toEqual({ state: "error" });
    expect(friendStateFromResponse({ ok: true, state: "rateLimited" })).toEqual({ state: "rateLimited" });
    expect(friendStateFromResponse({ ok: true, state: "unknown" })).toEqual({ state: "error" });
  });

  it("keeps at most five unique, valid besties with Remilia-hosted avatars", () => {
    const entries = ["a", "b", "c", "d", "e", "f"].map((name) => ({
      remiliaUsername: name, xHandle: `${name}_x`, displayName: name.toUpperCase(), avatarUrl: `https://www.remilia.net/${name}.png`,
    }));
    const view = bestiesFromResponse({
      ok: true, state: "ready",
      besties: [{ remiliaUsername: "z", xHandle: "a_x" }, ...entries, { remiliaUsername: "<x>", xHandle: "bad" }],
    });
    expect(view.state).toBe("ready");
    expect(view.besties.map((bestie) => bestie.xHandle)).toEqual(["a_x", "b_x", "c_x", "d_x", "e_x"]);
    expect(view.besties[0]).toEqual({ remiliaUsername: "z", xHandle: "a_x", displayName: "z", avatarUrl: "" });
    const insecure = bestiesFromResponse({ ok: true, state: "ready", besties: [{ remiliaUsername: "a", xHandle: "a", avatarUrl: "http://www.remilia.net/a.png" }] });
    expect(insecure.besties[0].avatarUrl).toBe("");
  });

  it("maps besties empty and failure states quietly", () => {
    expect(bestiesFromResponse({ ok: true, state: "ready", besties: [] })).toEqual({ state: "empty", besties: [] });
    expect(bestiesFromResponse({ ok: true, state: "unresolved" })).toEqual({ state: "unresolved", besties: [] });
    expect(bestiesFromResponse({ ok: false, scopeRequired: true })).toEqual({ state: "unauthenticated", besties: [] });
    expect(bestiesFromResponse(undefined)).toEqual({ state: "error", besties: [] });
  });

  it("normalizes only exact X handles", () => {
    expect(exactXHandle("@Milady_1")).toBe("milady_1");
    expect(exactXHandle("home/extra")).toBe("");
    expect(exactXHandle("averyveryverylonghandle")).toBe("");
  });
});
