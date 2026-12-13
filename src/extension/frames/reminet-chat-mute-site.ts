import {
  CHAT_MUTE_STORAGE_KEY,
  DEFAULT_CHAT_MUTE_PREFERENCES,
  chatMuteIsFiltering,
  chatMuteReason,
  chatMuteSummary,
  normalizeChatMutePreferences,
  normalizeMuteHandle,
  readChatMutePreferences,
  writeChatMutePreferences,
  type ChatMutePreferences,
} from "../../apps/reminet-chat/chat-mute";

/**
 * RemiliaNET-site half of the reminet-mute add-on (#238). It only toggles a
 * local presentation attribute on rendered global-chat rows and adds one status
 * control above the native list. It never sends, deletes, or reports messages.
 */
export const SITE_MUTE_ATTRIBUTE = "data-milxdy-chat-muted";
export const SITE_MUTE_STATUS_ID = "milxdy-reminet-chat-mute-status";
const SITE_MUTE_STYLE_ID = "milxdy-reminet-chat-mute-style";
const ROW_SELECTOR = "div.message-row, div.draft-message";
const BODY_SELECTOR = ".message-row__body, .message-body, .message-text";

type RowLike = {
  getAttribute(name: string): string | null;
  querySelectorAll(selector: string): ArrayLike<{ getAttribute(name: string): string | null }>;
  querySelector(selector: string): { textContent: string | null } | null;
};

export function siteRowHandle(row: RowLike): string {
  const explicit = normalizeMuteHandle(row.getAttribute("data-author") || row.getAttribute("data-handle"));
  if (explicit) return explicit;
  const links = Array.from(row.querySelectorAll('.message-row__content > a[href*="~"]:has(.author-chip__chip, .author-chip__avatar)'));
  for (const link of links) {
    const match = (link.getAttribute("href") || "").match(/(?:^|\/)~([A-Za-z0-9_.-]+)/);
    const handle = normalizeMuteHandle(match?.[1]);
    if (handle) return handle;
  }
  return "";
}

export function siteRowBody(row: RowLike): string {
  return row.querySelector(BODY_SELECTOR)?.textContent?.trim() || "";
}

/** Returns whether the row should be hidden; unknown rows fail open (visible). */
export function siteRowShouldHide(preferences: ChatMutePreferences, row: RowLike): boolean {
  if (!chatMuteIsFiltering(preferences)) return false;
  try {
    return chatMuteReason(preferences, { handle: siteRowHandle(row), body: siteRowBody(row) }) !== null;
  } catch {
    return false;
  }
}

function setText(element: Element | null, text: string): void {
  if (element && element.textContent !== text) element.textContent = text;
}

const SITE_MUTE_CSS = `
  [${SITE_MUTE_ATTRIBUTE}="true"] { display: none !important; }
  #${SITE_MUTE_STATUS_ID} {
    display: flex; align-items: center; justify-content: center; gap: 8px; flex-shrink: 0;
    padding: 4px 8px; border-bottom: 1px solid rgba(70, 74, 108, 0.25);
    background: rgba(98, 107, 178, 0.12); color: inherit; font: 600 12px/1.3 system-ui, sans-serif;
  }
  #${SITE_MUTE_STATUS_ID} button { font: inherit; padding: 1px 8px; border-radius: 999px; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
  #${SITE_MUTE_STATUS_ID} button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
`;

function clearSiteRows(): void {
  document.querySelectorAll(`[${SITE_MUTE_ATTRIBUTE}]`).forEach((row) => row.removeAttribute(SITE_MUTE_ATTRIBUTE));
}

function ensureSiteStyle(): void {
  if (document.getElementById(SITE_MUTE_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = SITE_MUTE_STYLE_ID;
  style.textContent = SITE_MUTE_CSS;
  document.documentElement.append(style);
}

class ReminetSiteChatMute {
  private preferences: ChatMutePreferences = { ...DEFAULT_CHAT_MUTE_PREFERENCES };
  private scheduled = 0;
  private observer: MutationObserver | null = null;
  private readonly storage = {
    get: (key: string) => chrome.storage.local.get(key),
    set: (values: Record<string, unknown>) => chrome.storage.local.set(values),
  };
  private readonly onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "local" && changes[CHAT_MUTE_STORAGE_KEY]) this.update(normalizeChatMutePreferences(changes[CHAT_MUTE_STORAGE_KEY].newValue));
  };

  start(): void {
    chrome.storage.onChanged.addListener(this.onChanged);
    void readChatMutePreferences(this.storage).then((next) => this.update(next));
  }

  dispose(): void {
    chrome.storage.onChanged.removeListener(this.onChanged);
    this.observer?.disconnect();
    this.observer = null;
    if (this.scheduled) clearTimeout(this.scheduled);
    clearSiteRows();
    document.getElementById(SITE_MUTE_STATUS_ID)?.remove();
  }

  private update(next: ChatMutePreferences): void {
    this.preferences = next;
    if (next.enabled && !this.observer) {
      this.observer = new MutationObserver(() => this.schedule());
      this.observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true, attributeFilter: ["class", "data-author", "data-handle", "href"] });
    } else if (!next.enabled && this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.schedule();
  }

  private schedule(): void {
    if (!this.scheduled) this.scheduled = window.setTimeout(() => this.apply(), 120);
  }

  private apply(): void {
    this.scheduled = 0;
    try {
      if (!this.preferences.enabled) {
        clearSiteRows();
        this.syncStatus(null, 0);
        return;
      }
      ensureSiteStyle();
      const list = document.querySelector(".global-chat-panel .message-list");
      document.querySelectorAll("[data-milxdy-chat-muted]").forEach(row => {
        if (!list?.contains(row) || !row.matches(ROW_SELECTOR)) row.removeAttribute(SITE_MUTE_ATTRIBUTE);
      });
      let hidden = 0;
      list?.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach((row) => {
        const hide = siteRowShouldHide(this.preferences, row);
        if (hide) hidden += 1;
        if (hide) row.setAttribute(SITE_MUTE_ATTRIBUTE, "true");
        else row.removeAttribute(SITE_MUTE_ATTRIBUTE);
      });
      this.syncStatus(list, hidden);
    } catch {
      // A changed RemiliaNET layout must never break global chat; show everything.
      clearSiteRows();
    }
  }

  private createStatus(): HTMLElement {
    const status = document.createElement("div");
    status.id = SITE_MUTE_STATUS_ID;
    status.setAttribute("role", "status");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      void writeChatMutePreferences(this.storage, { ...this.preferences, paused: !this.preferences.paused });
    });
    status.append(document.createElement("span"), toggle);
    return status;
  }

  private syncStatus(list: Element | null, hidden: number): void {
    const existing = document.getElementById(SITE_MUTE_STATUS_ID);
    if (!this.preferences.enabled || !list) {
      existing?.remove();
      return;
    }
    const status = existing || this.createStatus();
    const scroller = list.querySelector(".message-list__scroll");
    if (status.parentElement !== list) {
      if (scroller?.parentElement === list) list.insertBefore(status, scroller);
      else list.prepend(status);
    }
    // Write only real changes: the row observer watches this subtree too.
    setText(status.querySelector("span"), `milXdy ${chatMuteSummary(this.preferences, hidden)}`);
    const toggle = status.querySelector("button")!;
    setText(toggle, this.preferences.paused ? "Resume" : "Pause");
    toggle.setAttribute("aria-label", this.preferences.paused ? "Resume milXdy chat mute filtering" : "Pause milXdy chat mute filtering");
  }
}

export function installReminetSiteChatMute(): () => void {
  const mute = new ReminetSiteChatMute();
  mute.start();
  return () => mute.dispose();
}
