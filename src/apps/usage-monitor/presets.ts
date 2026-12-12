import type { UsagePreset } from "./model";

/** Root attribute read by preset CSS and by shared milXdy sound gains. */
export const USAGE_PRESET_ATTRIBUTE = "data-milxdy-usage-preset";
export const PRESET_STYLE_ID = "milxdy-usage-monitor-preset-style";

const ROOT = `html[${USAGE_PRESET_ATTRIBUTE}`;
const MEDIA = [
  '[data-testid="tweetPhoto"]',
  '[data-testid="videoPlayer"]',
  '[data-testid="videoComponent"]',
  '[data-testid="card.layoutLarge.media"]',
  '[data-testid="card.layoutSmall.media"]',
].map((selector) => `${ROOT}="hideMedia"] article[data-testid="tweet"] ${selector}`).join(",\n");

/**
 * Reversible CSS-only presets. Grayscale uses the root element so X's fixed
 * headers and milXdy rail keep their containing block; feed presets target
 * only post articles and keep the timeline layout intact.
 */
export function presetStyleText(): string {
  return `
${ROOT}="grayscale"] { filter: grayscale(1) !important; }
${ROOT}="soften"] article[data-testid="tweet"] img,
${ROOT}="soften"] article[data-testid="tweet"] video { filter: saturate(0.35) contrast(0.85) !important; opacity: 0.7 !important; }
${MEDIA} { display: none !important; }
${ROOT}="dimFeed"] article[data-testid="tweet"] { opacity: 0.45 !important; transition: opacity 120ms ease !important; }
${ROOT}="dimFeed"] article[data-testid="tweet"]:hover,
${ROOT}="dimFeed"] article[data-testid="tweet"]:focus-within { opacity: 1 !important; }
${ROOT}="calm"] *,
${ROOT}="calm"] *::before,
${ROOT}="calm"] *::after { animation-duration: 0s !important; animation-iteration-count: 1 !important; transition-duration: 0s !important; }
`;
}

export function applyUsagePreset(doc: Document, preset: UsagePreset | null): void {
  const root = doc.documentElement;
  if (!preset || preset === "none") {
    root.removeAttribute(USAGE_PRESET_ATTRIBUTE);
    doc.getElementById(PRESET_STYLE_ID)?.remove();
    return;
  }
  if (!doc.getElementById(PRESET_STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = PRESET_STYLE_ID;
    style.textContent = presetStyleText();
    root.appendChild(style);
  }
  root.setAttribute(USAGE_PRESET_ATTRIBUTE, preset);
}
