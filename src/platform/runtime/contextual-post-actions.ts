import type { AppContextualPostAction, MilxdyAppManifest } from "../app-sdk/app-platform";

export type EligibleContextualPostAction = {
  app: MilxdyAppManifest;
  action: AppContextualPostAction;
};

/** Move the native action itself so its clipboard handler stays attached. */
export function moveCopyLinkToTop(menu: HTMLElement): void {
  const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const first = items[0];
  const copyLink = items.find((item) => !item.hasAttribute("data-milxdy-contextual-post-action")
    && /^copy link(?: to (?:post|tweet))?$/i.test((item.textContent || "").replace(/\s+/g, " ").trim()));
  if (first && copyLink && copyLink !== first && copyLink.parentElement === first.parentElement) {
    first.parentElement?.insertBefore(copyLink, first);
  }
}

export function eligibleContextualPostActions(
  apps: readonly MilxdyAppManifest[],
  enabledAppIds: ReadonlySet<string>,
): EligibleContextualPostAction[] {
  const seen = new Set<string>();
  const eligible: EligibleContextualPostAction[] = [];
  for (const app of apps) {
    if (app.available === false || !enabledAppIds.has(app.id)) continue;
    for (const action of app.contextualPostActions || []) {
      const key = `${app.id}:${action.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      eligible.push({ app, action });
    }
  }
  return eligible;
}
