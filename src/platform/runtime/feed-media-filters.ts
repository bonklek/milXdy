import { safeLocalGet } from "../background/extension-runtime";

export const NON_FOLLOWED_GIF_FILTER_KEY = "milxdy.feed.hideNonFollowedGifs";
export const VIDEO_POST_FILTER_KEY = "milxdy.feed.hideVideoPosts";
const POST = 'article[data-testid="tweet"]';
const GIF_MARKER = "data-milxdy-filtered-gif";
const VIDEO_FILTER = "data-milxdy-hide-video-posts";
let disposeActiveFilters: (() => void) | null = null;

/** Only explicit author follow data is authoritative; missing data never hides. */
export function nonFollowedGifPost(post: HTMLElement): boolean {
  const own = (node: Element) => node.closest(POST) === post && !node.closest('[data-testid="quoteTweet"]');
  const author = Array.from(post.querySelectorAll('[data-testid="User-Name"]')).find(own);
  const signals = [post.getAttribute("data-following"), author?.getAttribute("data-following")]
    .filter((value): value is string => value !== undefined && value !== null);
  // X exposes account-specific follow controls in some feed variants. A generic
  // "Follow" string elsewhere in a post can belong to embedded content.
  for (const control of Array.from(post.querySelectorAll('[data-testid$="-follow"], [data-testid$="-unfollow"]'))) {
    if (!own(control) || !author?.contains(control)) continue;
    signals.push(control.getAttribute("data-testid")!.endsWith("-unfollow") ? "true" : "false");
  }
  if (!signals.length || signals.some((value) => value !== "false")) return false;
  return Array.from(post.querySelectorAll('video, img, [data-testid="videoPlayer"]')).some((media) => {
    if (!own(media)) return false;
    const sources = [media.getAttribute("src"), ...Array.from(media.querySelectorAll("source")).map((source) => source.getAttribute("src"))];
    if (sources.some((src) => src && (/\/tweet_video\//i.test(src) || /\.gif(?:[?#]|$)/i.test(src)))) return true;
    return media.getAttribute("aria-label")?.trim().toUpperCase() === "GIF"
      || Array.from(media.querySelectorAll('[aria-label="GIF"]')).length > 0
      || (media.getAttribute("data-testid") === "videoPlayer" && Array.from(media.querySelectorAll("span")).some((label) => label.textContent?.trim() === "GIF"));
  });
}

export async function setupFeedMediaFilters(): Promise<() => void> {
  disposeActiveFilters?.();
  const stored = await safeLocalGet({ [NON_FOLLOWED_GIF_FILTER_KEY]: false, [VIDEO_POST_FILTER_KEY]: false });
  let hideNonFollowedGifs = stored?.[NON_FOLLOWED_GIF_FILTER_KEY] === true;
  const root = document.documentElement;
  const style = document.createElement("style");
  style.textContent = `
    ${POST}[${GIF_MARKER}="true"] { display: none !important; }
    html[${VIDEO_FILTER}] ${POST}:has(video, [data-testid="videoPlayer"], [data-testid="videoComponent"]) {
      display: none !important;
    }
  `;
  root.append(style);

  const pauseVideoInHiddenPost = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLVideoElement && target.closest(POST)) target.pause();
  };
  const applyVideoFilter = (hide: boolean) => {
    root.toggleAttribute(VIDEO_FILTER, hide);
    document.removeEventListener("play", pauseVideoInHiddenPost, true);
    if (!hide) return;
    document.addEventListener("play", pauseVideoInHiddenPost, true);
    for (const video of document.querySelectorAll<HTMLVideoElement>(`${POST} video`)) {
      if (!video.paused) video.pause();
    }
  };

  let queued = false;
  const refresh = () => {
    queued = false;
    for (const post of Array.from(document.querySelectorAll<HTMLElement>(POST))) {
      const hide = hideNonFollowedGifs && nonFollowedGifPost(post);
      if (hide && post.getAttribute(GIF_MARKER) !== "true") post.setAttribute(GIF_MARKER, "true");
      else if (!hide && post.hasAttribute(GIF_MARKER)) post.removeAttribute(GIF_MARKER);
    }
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(refresh);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-following", "src", "data-testid", "aria-label"] });
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local") return;
    if (changes[NON_FOLLOWED_GIF_FILTER_KEY]) {
      hideNonFollowedGifs = changes[NON_FOLLOWED_GIF_FILTER_KEY].newValue === true;
      refresh();
    }
    if (changes[VIDEO_POST_FILTER_KEY]) applyVideoFilter(changes[VIDEO_POST_FILTER_KEY].newValue === true);
  };
  chrome.storage.onChanged.addListener(changed);
  applyVideoFilter(stored?.[VIDEO_POST_FILTER_KEY] === true);
  refresh();
  const dispose = () => {
    hideNonFollowedGifs = false;
    observer.disconnect();
    chrome.storage.onChanged.removeListener(changed);
    applyVideoFilter(false);
    refresh();
    style.remove();
    if (disposeActiveFilters === dispose) disposeActiveFilters = null;
  };
  disposeActiveFilters = dispose;
  return dispose;
}
