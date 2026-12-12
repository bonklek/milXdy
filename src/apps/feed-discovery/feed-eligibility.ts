const TIMELINE_CELL = '[data-testid="cellInnerDiv"]';
const TWEET = 'article[data-testid="tweet"]';
const AD_LABELS = new Set(["ad", "promoted"]);
const MAX_LABEL_SPANS = 60;

/** Inserts are limited to scrolling feeds; post detail, profile and search pages stay untouched. */
export function isDiscoveryRoute(pathname: string): boolean {
  return pathname === "/home" || /^\/i\/lists\/\d+\/?$/.test(pathname);
}

export function postIdFromStatusUrl(statusUrl: string | null): string | null {
  return statusUrl?.match(/\/status\/(\d+)/)?.[1] ?? null;
}

/** The timeline cell that owns a top-level post, or null for quoted/nested posts and non-feed layouts. */
export function timelineCell(article: HTMLElement): HTMLElement | null {
  if (!article.matches(TWEET) || article.parentElement?.closest(TWEET)) return null;
  return article.closest<HTMLElement>(TIMELINE_CELL);
}

/** Ads are not real posts: they neither count toward cadence nor anchor an insert. */
export function isPromotedPost(article: HTMLElement): boolean {
  if (article.closest('[data-testid="placementTracking"]') || article.querySelector('[data-testid="placementTracking"]')) return true;
  const spans = article.querySelectorAll("span");
  const limit = Math.min(spans.length, MAX_LABEL_SPANS);
  for (let index = 0; index < limit; index += 1) {
    const text = spans[index].textContent;
    if (text && text.length <= 8 && AD_LABELS.has(text.trim().toLowerCase())) return true;
  }
  return false;
}
