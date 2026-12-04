export type PublicPokeProfile = { twitterHandle?: unknown; remiliaUsername?: unknown };

/** Public profile data permits a sign-in shortcut, never an actionable poke target. */
export function canShowPokeSignInHint(authRequired: boolean, profile: PublicPokeProfile | undefined, xHandle: string): boolean {
  return authRequired
    && typeof profile?.twitterHandle === "string"
    && profile.twitterHandle.toLowerCase() === xHandle.toLowerCase()
    && typeof profile.remiliaUsername === "string"
    && /^[A-Za-z0-9_.-]{1,64}$/.test(profile.remiliaUsername);
}

export function createPokeSignInHint(standalone: boolean, restoreIcon: (button: HTMLButtonElement) => void, openLogin: () => Promise<unknown>): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = standalone ? "reminet-poke-button reminet-poke-button--standalone" : "reminet-poke-button";
  button.dataset.reminetPoke = "true";
  button.dataset.reminetIcon = "poke";
  button.dataset.reminetPokeSignIn = "true";
  button.title = "Sign in first";
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-haspopup", "dialog");
  let opening = false;
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (opening) return;
    opening = true;
    button.setAttribute("aria-busy", "true");
    try { await openLogin(); }
    catch {
      button.title = "Open extension settings";
      button.setAttribute("aria-label", button.title);
    } finally {
      opening = false;
      button.removeAttribute("aria-busy");
    }
  });
  restoreIcon(button);
  return button;
}
