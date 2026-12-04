/** Match the post action, never an author name, profile link, or post body. */
export function isGrokActionControl(element: HTMLElement): boolean {
  if (!element.matches('button, [role="button"]')) return false;
  const label = `${element.getAttribute("aria-label") || ""} ${element.getAttribute("data-testid") || ""}`;
  return /\bgrok\b/i.test(label);
}
