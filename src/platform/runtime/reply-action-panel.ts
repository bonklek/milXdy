import type { MilxdyAppManifest } from "../app-sdk/app-platform";

export function createReplyPanel(app: MilxdyAppManifest) {
  const panel = document.createElement("section");
  panel.className = "milxdy-reply-action-panel";
  panel.dataset.appId = app.id;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", `${app.name} reply options`);
  const shadow = panel.attachShadow({ mode: "open" });
  const surface = document.createElement("div");
  surface.className = "milxdy-reply-action-surface";
  shadow.append(surface);
  return { panel, shadow, surface };
}

export function replyEscapeHandler(close: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== "Escape" && event.key !== "Esc" && event.code !== "Escape" && event.keyCode !== 27) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  };
}
