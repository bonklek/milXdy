import { describe, expect, it, vi } from "vitest";
import {
  CHAT_MUTE_STORAGE_KEY,
  DEFAULT_CHAT_MUTE_PREFERENCES,
  chatMuteReason,
  chatMuteSummary,
  keywordMatches,
  normalizeChatMutePreferences,
  normalizeMuteHandle,
  readChatMutePreferences,
  withKeyword,
  withMutedHandle,
  type ChatMuteStorage,
} from "./chat-mute";
import { createChatMutePanel } from "./chat-mute-panel";
import { siteRowShouldHide } from "../../extension/frames/reminet-chat-mute-site";

function memoryStorage(initial: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = { ...initial };
  const listeners: ((changes: Record<string, chrome.storage.StorageChange>) => void)[] = [];
  const storage: ChatMuteStorage & { fail: boolean } = {
    fail: false,
    async get(key) { return key in values ? { [key]: structuredClone(values[key]) } : {}; },
    async set(next) {
      if (storage.fail) throw new Error("quota");
      for (const [key, value] of Object.entries(next)) {
        const oldValue = values[key];
        values[key] = structuredClone(value);
        listeners.forEach((listener) => listener({ [key]: { oldValue, newValue: structuredClone(value) } }));
      }
    },
  };
  return { storage, values, onChanged: (listener: (changes: Record<string, chrome.storage.StorageChange>) => void) => listeners.push(listener) };
}

function siteRow(handle: string, body: string) {
  return {
    getAttribute: () => null,
    querySelectorAll: () => [{ getAttribute: () => `/~${handle}` }],
    querySelector: () => ({ textContent: body }),
  };
}

type Message = { handle: string; body: string };
const panelFor = (storage: ChatMuteStorage, onChange = vi.fn()) => createChatMutePanel<Message>({
  storage, onChange, handleFor: (message) => message.handle, bodyFor: (message) => message.body,
});
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("reminet-mute policy", () => {
  it("is off by default and fails closed to an empty, disabled record", () => {
    expect(normalizeChatMutePreferences(undefined)).toEqual(DEFAULT_CHAT_MUTE_PREFERENCES);
    expect(normalizeChatMutePreferences({ enabled: "yes", handles: "alice" }).enabled).toBe(false);
    expect(chatMuteReason(DEFAULT_CHAT_MUTE_PREFERENCES, { handle: "alice", body: "hi" })).toBeNull();
  });

  it("normalizes handles and dedupes keywords like the upstream add-on", () => {
    expect(normalizeMuteHandle(" ~Alice ")).toBe("alice");
    expect(normalizeMuteHandle("@bob")).toBe("bob");
    expect(normalizeMuteHandle("<script>")).toBe("");
    const prefs = normalizeChatMutePreferences({ enabled: true, handles: ["~A", "a", ""], keywords: ["Egg", { text: "egg", partial: false }, { text: "" }] });
    expect(prefs.handles).toEqual(["a"]);
    expect(prefs.keywords).toEqual([{ text: "egg", partial: true }]);
  });

  it("matches contains and whole-word keywords", () => {
    expect(keywordMatches("eggpost incoming", { text: "egg", partial: true })).toBe(true);
    expect(keywordMatches("eggpost incoming", { text: "egg", partial: false })).toBe(false);
    expect(keywordMatches("an egg, again", { text: "egg", partial: false })).toBe(true);
    expect(keywordMatches("a.b test", { text: "a.b", partial: false })).toBe(true);
  });

  it("hides by handle or keyword only while enabled and not paused", () => {
    let prefs = withMutedHandle({ ...DEFAULT_CHAT_MUTE_PREFERENCES, enabled: true }, "~coal", true);
    prefs = withKeyword(prefs, "spam", true);
    expect(chatMuteReason(prefs, { handle: "Coal", body: "hello" })).toBe("handle");
    expect(chatMuteReason(prefs, { handle: "friend", body: "SPAM here" })).toBe("keyword");
    expect(chatMuteReason(prefs, { handle: "friend", body: "hello" })).toBeNull();
    expect(chatMuteReason({ ...prefs, paused: true }, { handle: "coal", body: "" })).toBeNull();
    expect(chatMuteReason({ ...prefs, enabled: false }, { handle: "coal", body: "" })).toBeNull();
    expect(withMutedHandle(prefs, "coal", false).handles).toEqual([]);
    expect(withKeyword(prefs, "spam", null).keywords).toEqual([]);
  });

  it("describes the current state for accessible status text", () => {
    expect(chatMuteSummary(DEFAULT_CHAT_MUTE_PREFERENCES, 0)).toBe("Mute add-on off");
    const enabled = { ...DEFAULT_CHAT_MUTE_PREFERENCES, enabled: true };
    expect(chatMuteSummary(enabled, 0)).toContain("no users");
    expect(chatMuteSummary({ ...enabled, handles: ["a"] }, 3)).toBe("Mute on: 3 hidden");
    expect(chatMuteSummary({ ...enabled, handles: ["a"], paused: true }, 3)).toContain("paused");
  });

  it("recovers from unreadable storage with defaults", async () => {
    const broken: ChatMuteStorage = { get: () => Promise.reject(new Error("gone")), set: () => Promise.resolve() };
    await expect(readChatMutePreferences(broken)).resolves.toEqual(DEFAULT_CHAT_MUTE_PREFERENCES);
  });
});

describe("reminet-mute popout and site carryover", () => {
  it("filters REST and realtime messages alike through the shared render path", async () => {
    const { storage } = memoryStorage({ [CHAT_MUTE_STORAGE_KEY]: { enabled: true, handles: ["coal"], keywords: [{ text: "spoiler", partial: true }] } });
    const panel = panelFor(storage);
    await panel.load();
    const history = [{ handle: "coal", body: "rest" }, { handle: "friend", body: "rest" }];
    const realtime = [...history, { handle: "friend", body: "big spoiler" }, { handle: "friend", body: "ok" }];
    expect(panel.filter(history).map((message) => message.body)).toEqual(["rest"]);
    expect(panel.filter(realtime).map((message) => message.body)).toEqual(["rest", "ok"]);
  });

  it("carries a popout mute to the RemiliaNET site rows", async () => {
    const memory = memoryStorage();
    const panel = panelFor(memory.storage);
    await panel.load();
    panel.handleAction({ dataset: { chatMuteAction: "toggle-enabled" } });
    await flush();
    panel.handleAction({ dataset: { chatMuteAction: "mute-user", handle: "~Coal" } });
    await flush();
    const sitePrefs = normalizeChatMutePreferences(memory.values[CHAT_MUTE_STORAGE_KEY]);
    expect(siteRowShouldHide(sitePrefs, siteRow("coal", "hi"))).toBe(true);
    expect(siteRowShouldHide(sitePrefs, siteRow("friend", "hi"))).toBe(false);
  });

  it("carries a site pause back to the popout without duplicate state", async () => {
    const memory = memoryStorage({ [CHAT_MUTE_STORAGE_KEY]: { enabled: true, handles: ["coal"] } });
    const onChange = vi.fn();
    const panel = panelFor(memory.storage, onChange);
    memory.onChanged((changes) => panel.applyStorageChanges(changes));
    await panel.load();
    await memory.storage.set({ [CHAT_MUTE_STORAGE_KEY]: { ...panel.preferences, paused: true } });
    expect(panel.preferences.paused).toBe(true);
    expect(panel.filter([{ handle: "coal", body: "x" }])).toHaveLength(1);
    panel.applyStorageChanges({ unrelated: { newValue: 1 } });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("shows everything when the add-on is disabled or removed, and keeps lists on disable", async () => {
    const memory = memoryStorage({ [CHAT_MUTE_STORAGE_KEY]: { enabled: true, handles: ["coal"] } });
    const panel = panelFor(memory.storage);
    await panel.load();
    panel.handleAction({ dataset: { chatMuteAction: "toggle-enabled" } });
    await flush();
    expect(panel.filter([{ handle: "coal", body: "x" }])).toHaveLength(1);
    expect(panel.preferences.handles).toEqual(["coal"]);
    expect(panel.renderAuthorAction("coal")).toBe("");
    panel.handleAction({ dataset: { chatMuteAction: "confirm-remove" } });
    await flush();
    expect(memory.values[CHAT_MUTE_STORAGE_KEY]).toEqual(DEFAULT_CHAT_MUTE_PREFERENCES);
  });

  it("rolls back and reports when storage rejects a change", async () => {
    const memory = memoryStorage({ [CHAT_MUTE_STORAGE_KEY]: { enabled: true } });
    const panel = panelFor(memory.storage);
    await panel.load();
    memory.storage.fail = true;
    panel.handleAction({ dataset: { chatMuteAction: "mute-user", handle: "coal" } });
    await flush();
    expect(panel.preferences.handles).toEqual([]);
  });

  it("escapes per-author mute actions and offers them only while enabled", async () => {
    const { storage } = memoryStorage({ [CHAT_MUTE_STORAGE_KEY]: { enabled: true } });
    const panel = panelFor(storage);
    await panel.load();
    expect(panel.renderAuthorAction("alice")).toContain('data-handle="alice"');
    expect(panel.renderAuthorAction('"><img src=x>')).toBe("");
  });

  it("leaves site rows visible when the native layout is unreadable", () => {
    const prefs = normalizeChatMutePreferences({ enabled: true, handles: ["coal"] });
    const broken = { getAttribute: () => null, querySelectorAll: () => { throw new Error("layout changed"); }, querySelector: () => null };
    expect(siteRowShouldHide(prefs, broken)).toBe(false);
    const unknown = { getAttribute: () => null, querySelectorAll: () => [], querySelector: () => null };
    expect(siteRowShouldHide(prefs, unknown)).toBe(false);
  });
});
