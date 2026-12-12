// ---------------------------------------------------------------------------
// Styles for the 0.2.6 Social Tuning surfaces: lower-tier dimming (#15),
// Facelord Fixer substitutes (#19), and unfollow suggestion hints (#33).
// Injected on first use so pages without these features pay nothing.
// ---------------------------------------------------------------------------

const STYLE_ID = "miladymaxxer-social-tuning-style";
let styleElement: HTMLStyleElement | null = null;

export function ensureSocialTuningStyles(): void {
  if (styleElement?.isConnected) return;
  styleElement = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (styleElement) return;
  styleElement = document.createElement("style");
  styleElement.id = STYLE_ID;
  styleElement.textContent = SOCIAL_TUNING_CSS;
  (document.head ?? document.documentElement).append(styleElement);
}

const SOCIAL_TUNING_CSS = `
  /* ===== UNFOLLOW SUGGESTION HINT (suggestion-only prototype) ===== */
  .miladymaxxer-unfollow-hint {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-right: 8px;
    padding: 2px 8px;
    border: 1px solid rgba(83, 100, 113, 0.4);
    border-radius: 9999px;
    color: rgb(83, 100, 113);
    font-family: TwitterChirp, -apple-system, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 12px;
    line-height: 16px;
    white-space: nowrap;
    cursor: help;
  }

  .miladymaxxer-unfollow-hint button {
    border: 0;
    padding: 0;
    background: transparent;
    color: rgb(29, 155, 240);
    font: inherit;
    cursor: pointer;
  }

  /* ===== FACELORD FIXER (presentation-only, reversible) ===== */
  article[data-miladymaxxer-facelord-view] [data-testid="Tweet-User-Avatar"] [data-testid^="UserAvatar-Container-"] {
    position: relative;
  }

  article[data-miladymaxxer-facelord-view] [data-testid="Tweet-User-Avatar"] [data-testid^="UserAvatar-Container-"]::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: 9999px;
    background: var(--miladymaxxer-facelord-avatar) center / cover no-repeat;
    pointer-events: none;
  }

  [data-miladymaxxer-facelord-name] > .miladymaxxer-facelord-name + * {
    display: none !important;
  }

  .miladymaxxer-facelord-name {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 4px;
    font-family: TwitterChirp, -apple-system, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
    white-space: nowrap;
  }

  .miladymaxxer-facelord-restore {
    border: 0;
    padding: 0 2px;
    background: transparent;
    color: rgb(29, 155, 240);
    font: inherit;
    font-weight: 400;
    cursor: pointer;
  }

  [data-miladymaxxer-effect="dim"] {
    opacity: 0.55;
    transition: opacity 120ms ease;
  }

  [data-miladymaxxer-effect="dim"]:hover,
  [data-miladymaxxer-effect="dim"]:focus-within {
    opacity: 1;
  }

  .miladymaxxer-placeholder button[hidden] {
    display: none;
  }
`;
