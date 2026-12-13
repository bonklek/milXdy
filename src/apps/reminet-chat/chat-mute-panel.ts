import {
  CHAT_MUTE_STORAGE_KEY,
  DEFAULT_CHAT_MUTE_PREFERENCES,
  chatMuteIsFiltering,
  chatMuteReason,
  chatMuteSummary,
  normalizeChatMutePreferences,
  normalizeMuteHandle,
  readChatMutePreferences,
  withKeyword,
  withMutedHandle,
  writeChatMutePreferences,
  type ChatMutePreferences,
  type ChatMuteStorage,
} from "./chat-mute";
import { escapeHtml } from "./chat-value-format";

type ChatMutePanelOptions<Message> = {
  storage: ChatMuteStorage;
  handleFor: (message: Message) => string;
  bodyFor: (message: Message) => string;
  onChange: () => void;
};

type PanelView = { preferences: ChatMutePreferences; hiddenCount: number; confirmingRemoval: boolean; notice: string };

function listMarkup(preferences: ChatMutePreferences): string {
  const users = preferences.handles.map((handle) => `
      <li><span>~${escapeHtml(handle)}</span><button type="button" data-chat-mute-action="unmute-user" data-handle="${escapeHtml(handle)}" aria-label="Unmute ~${escapeHtml(handle)}">Unmute</button></li>`).join("");
  const keywords = preferences.keywords.map((keyword) => `
      <li><span>${escapeHtml(keyword.text)} <small>${keyword.partial ? "contains" : "whole word"}</small></span><button type="button" data-chat-mute-action="remove-keyword" data-keyword="${escapeHtml(keyword.text)}" aria-label="Stop filtering ${escapeHtml(keyword.text)}">Remove</button></li>`).join("");
  return `
    <ul class="milxdy-chat-mute-list" aria-label="Muted users">${users || "<li class=\"milxdy-chat-mute-empty\">No muted users.</li>"}</ul>
    <ul class="milxdy-chat-mute-list" aria-label="Blocked keywords">${keywords || "<li class=\"milxdy-chat-mute-empty\">No blocked keywords.</li>"}</ul>`;
}

export function chatMutePanelMarkup(view: PanelView): string {
  const { preferences } = view;
  const removal = view.confirmingRemoval
    ? `<div class="milxdy-chat-mute-confirm" role="group" aria-label="Confirm removal">Remove the add-on and clear all muted users and keywords? <button type="button" data-chat-mute-action="confirm-remove">Remove</button> <button type="button" data-chat-mute-action="cancel-remove">Keep</button></div>`
    : `<button type="button" class="milxdy-chat-mute-remove" data-chat-mute-action="remove">Remove add-on and clear lists</button>`;
  const controls = `
    <label class="milxdy-chat-mute-row"><input type="checkbox" data-chat-mute-action="toggle-paused" ${preferences.paused ? "checked" : ""}> Pause filtering (keep lists)</label>
    <form class="milxdy-chat-mute-form" data-chat-mute-form="user">
      <input name="value" type="text" maxlength="65" autocomplete="off" placeholder="~handle" aria-label="RemiliaNET handle to mute">
      <button type="submit">Mute user</button>
    </form>
    <form class="milxdy-chat-mute-form" data-chat-mute-form="keyword">
      <input name="value" type="text" maxlength="80" autocomplete="off" placeholder="keyword or phrase" aria-label="Keyword to hide">
      <label><input name="whole" type="checkbox"> Whole word</label>
      <button type="submit">Block</button>
    </form>
    ${listMarkup(preferences)}
    ${removal}`;
  return `
    <label class="milxdy-chat-mute-row"><input type="checkbox" data-chat-mute-action="toggle-enabled" ${preferences.enabled ? "checked" : ""}> Enable reminet-mute add-on</label>
    <p class="milxdy-chat-mute-hint">Hides muted users and keywords in your browser only, here and on RemiliaNET global chat. Muted users can still post.</p>
    ${preferences.enabled ? controls : ""}
    <p class="milxdy-chat-mute-status" role="status" aria-live="polite">${escapeHtml(view.notice || chatMuteSummary(preferences, view.hiddenCount))}</p>`;
}

/**
 * One popout control (the "Mute" rail item) plus its panel. All state is the
 * shared local preference record, so the RemiliaNET site bridge stays in sync.
 */
export class ChatMutePanel<Message> {
  private current: ChatMutePreferences = { ...DEFAULT_CHAT_MUTE_PREFERENCES };
  private hiddenCount = 0;
  private open = false;
  private confirmingRemoval = false;
  private notice = "";

  constructor(private readonly options: ChatMutePanelOptions<Message>) {}

  get preferences(): ChatMutePreferences {
    return this.current;
  }

  async load(): Promise<void> {
    this.current = await readChatMutePreferences(this.options.storage);
    this.options.onChange();
  }

  applyStorageChanges(changes: Record<string, chrome.storage.StorageChange>): void {
    if (!changes[CHAT_MUTE_STORAGE_KEY]) return;
    this.current = normalizeChatMutePreferences(changes[CHAT_MUTE_STORAGE_KEY].newValue);
    this.options.onChange();
  }

  filter(messages: Message[]): Message[] {
    if (!chatMuteIsFiltering(this.current)) {
      this.hiddenCount = 0;
      return messages;
    }
    const visible = messages.filter((message) => !chatMuteReason(this.current, {
      handle: this.options.handleFor(message),
      body: this.options.bodyFor(message),
    }));
    this.hiddenCount = messages.length - visible.length;
    return visible;
  }

  renderAuthorAction(handle: string): string {
    const clean = normalizeMuteHandle(handle);
    if (!this.current.enabled || !clean) return "";
    const label = `Mute ~${escapeHtml(clean)} in global chat`;
    return `<button type="button" class="milxdy-chat-mute-author" data-chat-mute-action="mute-user" data-handle="${escapeHtml(clean)}" title="${label}" aria-label="${label}">Mute</button>`;
  }

  sync(root: HTMLElement): void {
    const button = root.querySelector<HTMLButtonElement>('[data-role="mute"]');
    const panel = root.querySelector<HTMLElement>('[data-role="mute-panel"]');
    if (!button || !panel) return;
    const filtering = chatMuteIsFiltering(this.current);
    button.textContent = filtering && this.hiddenCount > 0 ? `Mute ${this.hiddenCount}` : "Mute";
    button.dataset.state = !this.current.enabled ? "off" : (this.current.paused ? "paused" : "on");
    button.setAttribute("aria-expanded", String(this.open));
    button.title = chatMuteSummary(this.current, this.hiddenCount);
    panel.hidden = !this.open;
    if (!this.open) return;
    const active = document.activeElement instanceof HTMLElement && panel.contains(document.activeElement) ? document.activeElement : null;
    const markup = chatMutePanelMarkup({ preferences: this.current, hiddenCount: this.hiddenCount, confirmingRemoval: this.confirmingRemoval, notice: this.notice });
    if (this.previousMarkup === markup && panel.firstElementChild) return;
    this.previousMarkup = markup;
    const inputs = [...panel.querySelectorAll<HTMLInputElement>("form input")];
    const action = active?.dataset.chatMuteAction;
    panel.innerHTML = markup;
    panel.querySelectorAll<HTMLInputElement>("form input").forEach((input, index) => {
      const prior = inputs[index];
      if (!prior || input.name !== prior.name) return;
      input.value = prior.value;
      input.checked = prior.checked;
      if (prior !== active) return;
      input.focus({ preventScroll: true });
      if (prior.selectionStart !== null) input.setSelectionRange(prior.selectionStart, prior.selectionEnd);
    });
    if (action) panel.querySelector<HTMLElement>('[data-chat-mute-action="' + CSS.escape(action) + '"]')?.focus({ preventScroll: true });
  }

  handleAction(target: Pick<HTMLElement, "dataset">): void {
    const action = target.dataset.chatMuteAction;
    const prefs = this.current;
    if (action === "toggle-enabled") void this.commit({ ...prefs, enabled: !prefs.enabled }, prefs.enabled ? "Mute add-on disabled. Lists kept." : "Mute add-on enabled.");
    if (action === "toggle-paused") void this.commit({ ...prefs, paused: !prefs.paused }, prefs.paused ? "Filtering resumed." : "Filtering paused.");
    if (action === "mute-user" || action === "unmute-user") {
      const handle = normalizeMuteHandle(target.dataset.handle);
      if (handle) void this.commit(withMutedHandle(prefs, handle, action === "mute-user"), `${action === "mute-user" ? "Muted" : "Unmuted"} ~${handle}.`);
    }
    if (action === "remove-keyword") void this.commit(withKeyword(prefs, target.dataset.keyword, null), "Keyword removed.");
    if (action === "remove" || action === "cancel-remove") {
      this.confirmingRemoval = action === "remove";
      this.options.onChange();
    }
    if (action === "confirm-remove") {
      this.confirmingRemoval = false;
      void this.commit({ ...DEFAULT_CHAT_MUTE_PREFERENCES }, "Mute add-on removed and lists cleared.");
    }
  }

  install(root: HTMLElement): void {
    root.querySelector<HTMLButtonElement>('[data-role="mute"]')?.addEventListener("click", () => {
      this.open = !this.open;
      this.notice = "";
      this.options.onChange();
    });
    root.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-chat-mute-action]") : null;
      if (!target || !root.contains(target)) return;
      if (target instanceof HTMLButtonElement) event.preventDefault();
      this.handleAction(target);
    });
    root.addEventListener("submit", (event) => {
      const form = event.target instanceof HTMLFormElement ? event.target : null;
      if (!form?.dataset.chatMuteForm) return;
      event.preventDefault();
      event.stopPropagation();
      this.handleSubmit(form);
    }, true);
  }

  private previousMarkup = "";

  private handleSubmit(form: HTMLFormElement): void {
    const value = (form.elements.namedItem("value") as HTMLInputElement | null)?.value || "";
    if (form.dataset.chatMuteForm === "user") {
      form.reset();
      const handle = normalizeMuteHandle(value);
      if (handle) void this.commit(withMutedHandle(this.current, handle, true), `Muted ~${handle}.`);
      else this.setNotice("Enter a RemiliaNET handle such as ~name.");
      return;
    }
    const whole = (form.elements.namedItem("whole") as HTMLInputElement | null)?.checked === true;
    form.reset();
    const next = withKeyword(this.current, value, !whole);
    if (next !== this.current) void this.commit(next, "Keyword blocked.");
  }

  private setNotice(message: string): void {
    this.notice = message;
    this.options.onChange();
  }

  private async commit(next: ChatMutePreferences, message: string): Promise<void> {
    const previous = this.current;
    this.current = normalizeChatMutePreferences(next);
    this.setNotice(message);
    if (await writeChatMutePreferences(this.options.storage, this.current)) return;
    this.current = previous;
    this.setNotice("Mute settings could not be saved. Nothing changed.");
  }
}

export function createChatMutePanel<Message>(options: ChatMutePanelOptions<Message>): ChatMutePanel<Message> {
  return new ChatMutePanel(options);
}
