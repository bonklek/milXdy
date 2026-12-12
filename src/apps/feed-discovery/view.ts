import type { DiscoveryItem } from "./sources";

export const INSERT_ATTRIBUTE = "data-milxdy-discovery";
const STYLE_ID = "milxdy-feed-discovery-style";

export type DiscoveryInsertHandlers = {
  onDismiss: (item: DiscoveryItem) => void;
  onHideSource: (item: DiscoveryItem) => void;
};

export function relativeFreshness(freshAt: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - freshAt) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/** X paints its own colors per element, so match its light/dark palette from the page background. */
export function themeForBackground(color: string): "light" | "dark" {
  const channels = color.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [];
  if (channels.length < 3) return "light";
  const [red, green, blue] = channels;
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255 < 0.5 ? "dark" : "light";
}

export function createDiscoveryInsert(
  item: DiscoveryItem,
  anchorId: string,
  handlers: DiscoveryInsertHandlers,
  now: number,
): HTMLElement {
  injectDiscoveryStyles();
  const root = document.createElement("section");
  root.className = "milxdy-discovery";
  root.setAttribute(INSERT_ATTRIBUTE, "");
  root.dataset.itemId = item.id;
  root.dataset.sourceId = item.sourceId;
  root.dataset.anchor = anchorId;
  root.dataset.theme = themeForBackground(getComputedStyle(document.body).backgroundColor);
  root.setAttribute("aria-label", `milXdy discovery from ${item.sourceLabel}. Not an X post.`);

  const head = document.createElement("div");
  head.className = "milxdy-discovery-head";
  const badge = textElement("span", "milxdy-discovery-badge", "milXdy");
  const source = textElement("span", "milxdy-discovery-meta", `${item.sourceLabel} · `);
  const time = textElement("time", "milxdy-discovery-meta", relativeFreshness(item.freshAt, now));
  time.setAttribute("datetime", new Date(item.freshAt).toISOString());
  const note = textElement("span", "milxdy-discovery-meta milxdy-discovery-note", "Not an X post");
  const dismiss = button("milxdy-discovery-dismiss", "×", `Dismiss this milXdy discovery from ${item.sourceLabel}`);
  dismiss.addEventListener("click", () => handlers.onDismiss(item));
  head.append(badge, source, time, note, dismiss);

  const title = textElement("strong", "milxdy-discovery-title", item.title);
  const body = textElement("p", "milxdy-discovery-body", item.body);
  root.append(head, title, body);
  if (item.media) {
    const image = document.createElement("img");
    image.className = "milxdy-discovery-media";
    image.src = item.media.url;
    image.alt = item.media.alt;
    image.loading = "lazy";
    image.decoding = "async";
    root.append(image);
  }

  const actions = document.createElement("div");
  actions.className = "milxdy-discovery-actions";
  if (item.action) {
    const link = textElement("a", "milxdy-discovery-button", item.action.label) as HTMLAnchorElement;
    link.href = item.action.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    actions.append(link);
  }
  const hide = button("milxdy-discovery-button milxdy-discovery-quiet", `Hide ${item.sourceLabel} items`);
  hide.addEventListener("click", () => handlers.onHideSource(item));
  actions.append(hide);
  root.append(actions);
  return root;
}

function textElement(tag: string, className: string, text: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(className: string, text: string, label?: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = text;
  if (label) element.setAttribute("aria-label", label);
  return element;
}

export function removeDiscoveryStyles(): void {
  document.getElementById(STYLE_ID)?.remove();
}

function injectDiscoveryStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = DISCOVERY_CSS;
  (document.head || document.documentElement).append(style);
}

const DISCOVERY_CSS = `
  .milxdy-discovery {
    --milxdy-discovery-text: rgb(15, 20, 25);
    --milxdy-discovery-muted: rgb(83, 100, 113);
    --milxdy-discovery-line: rgb(239, 243, 244);
    --milxdy-discovery-hover: rgba(15, 20, 25, 0.05);
    box-sizing: border-box;
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 12px 16px;
    border-bottom: 1px solid var(--milxdy-discovery-line);
    color: var(--milxdy-discovery-text);
    font: inherit;
    font-size: 15px;
    line-height: 20px;
    overflow-wrap: anywhere;
    animation: milxdy-discovery-in 160ms ease-out;
  }
  .milxdy-discovery[data-theme="dark"] {
    --milxdy-discovery-text: rgb(231, 233, 234);
    --milxdy-discovery-muted: rgb(113, 118, 123);
    --milxdy-discovery-line: rgb(47, 51, 54);
    --milxdy-discovery-hover: rgba(231, 233, 234, 0.08);
  }
  .milxdy-discovery-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .milxdy-discovery-badge {
    padding: 1px 8px; border-radius: 999px; background: #1f6f5b; color: #fff;
    font-size: 12px; font-weight: 700; line-height: 18px; letter-spacing: 0.02em;
  }
  .milxdy-discovery-meta { color: var(--milxdy-discovery-muted); font-size: 13px; }
  .milxdy-discovery-note::before { content: "·"; margin-right: 6px; }
  .milxdy-discovery-title { font-weight: 700; }
  .milxdy-discovery-body { margin: 0; }
  .milxdy-discovery-media { max-width: 100%; max-height: 280px; border-radius: 16px; border: 1px solid var(--milxdy-discovery-line); object-fit: cover; }
  .milxdy-discovery-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
  .milxdy-discovery-button, .milxdy-discovery-dismiss {
    display: inline-flex; align-items: center; min-height: 32px; padding: 0 14px;
    border: 1px solid var(--milxdy-discovery-line); border-radius: 999px; background: transparent;
    color: var(--milxdy-discovery-text); font: inherit; font-size: 14px; font-weight: 700;
    text-decoration: none; cursor: pointer;
  }
  .milxdy-discovery-quiet { color: var(--milxdy-discovery-muted); font-weight: 400; }
  .milxdy-discovery-dismiss { margin-left: auto; min-width: 32px; padding: 0; justify-content: center; border-color: transparent; font-size: 18px; }
  .milxdy-discovery-button:hover, .milxdy-discovery-dismiss:hover { background: var(--milxdy-discovery-hover); }
  .milxdy-discovery-button:focus-visible, .milxdy-discovery-dismiss:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 2px; }
  @keyframes milxdy-discovery-in { from { opacity: 0; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .milxdy-discovery { animation: none; } }
`;
