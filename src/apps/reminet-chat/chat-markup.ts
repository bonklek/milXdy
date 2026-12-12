import type { MediaAttachment } from "./chat-model";

export function renderLoadOlderButton(loadingOlder: boolean): string {
  const disabled = loadingOlder ? " disabled" : "";
  const label = loadingOlder ? "Loading..." : "Show more";
  return `
    <div class="milxdy-chat-load-older">
      <button type="button" data-chat-action="load-older"${disabled}>${label}</button>
    </div>
  `;
}

export function xLogoSvg(): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.657l-5.214-6.817-5.966 6.817H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z"></path></svg>`;
}

export function replyIconSvg(): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.5 5.5h13v9h-7l-5 4v-4h-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}

export function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

export function isVideoAttachment(media: MediaAttachment): boolean {
  return media.kind?.toLowerCase().includes("video") === true
    || media.mimeType?.toLowerCase().startsWith("video/") === true
    || media.mime_type?.toLowerCase().startsWith("video/") === true;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}
