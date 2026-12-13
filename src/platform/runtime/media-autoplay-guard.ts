import { safeLocalGet } from "../background/extension-runtime";

export const DISABLE_MEDIA_AUTOPLAY_KEY = "milxdy.media.disableAutoplay";
/** How long a press on a player counts as intent for the play() it triggers. */
export const USER_PLAY_INTENT_MS = 1500;
const PLAYER = '[data-testid="videoPlayer"], [data-testid="videoComponent"], [data-testid="tweetPhoto"], video';
const OWN_UI = '[id^="milxdy-"], #beetol-hunter-root';
const PLAY_KEYS = new Set(["Enter", " ", "Spacebar", "k", "K"]);
let disposeActiveGuard: (() => void) | null = null;

type MediaNode = { currentSrc?: string; src?: string; srcObject?: unknown; closest(selector: string): MediaNode | null; contains(other: never): boolean };

/**
 * Decides whether a video may play. Only a trusted press on that video's own
 * player counts as an explicit start;
 * once started by the user, later plays of the same source are left alone.
 */
export function createAutoplayPolicy(now: () => number = () => Date.now()) {
  const userStarted = new WeakMap<object, unknown>();
  let intent: { player: MediaNode; at: number } | null = null;
  return {
    noteGesture(target: MediaNode | null): void {
      const player = target?.closest(PLAYER);
      intent = player ? { player, at: now() } : null;
    },
    allows(video: MediaNode): boolean {
      if (video.closest(OWN_UI)) return true;
      const source = video.srcObject ?? (video.currentSrc || video.src || "");
      if (userStarted.get(video) === source) {
        intent = null;
        return true;
      }
      if (!intent || now() - intent.at > USER_PLAY_INTENT_MS) return false;
      if (!intent.player.contains(video as never)) return false;
      intent = null;
      userStarted.set(video, source);
      return true;
    },
  };
}

export async function setupMediaAutoplayGuard(): Promise<() => void> {
  disposeActiveGuard?.();
  const policy = createAutoplayPolicy();
  // Default on: listen before the storage read so early timeline videos are caught.
  let enabled = true;
  const pauseIfAutoplay = (video: HTMLVideoElement) => {
    if (enabled && !video.paused && !policy.allows(video)) video.pause();
  };
  const onPlay = (event: Event) => {
    if (event.target instanceof HTMLVideoElement) pauseIfAutoplay(event.target);
  };
  const onPointer = (event: PointerEvent) => {
    if (event.isTrusted && event.target instanceof Element) policy.noteGesture(event.target);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.isTrusted && PLAY_KEYS.has(event.key) && event.target instanceof Element) policy.noteGesture(event.target);
  };
  const pauseAutoplaying = () => {
    for (const video of Array.from(document.querySelectorAll("video"))) pauseIfAutoplay(video);
  };
  // `play` does not bubble; capture sees every media element without a DOM observer.
  document.addEventListener("play", onPlay, true);
  document.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
  document.addEventListener("keydown", onKey, { capture: true, passive: true });
  const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== "local" || !changes[DISABLE_MEDIA_AUTOPLAY_KEY]) return;
    enabled = changes[DISABLE_MEDIA_AUTOPLAY_KEY].newValue !== false;
    pauseAutoplaying();
  };
  chrome.storage.onChanged.addListener(changed);
  const dispose = () => {
    enabled = false;
    document.removeEventListener("play", onPlay, true);
    document.removeEventListener("pointerdown", onPointer, true);
    document.removeEventListener("keydown", onKey, true);
    chrome.storage.onChanged.removeListener(changed);
    if (disposeActiveGuard === dispose) disposeActiveGuard = null;
  };
  disposeActiveGuard = dispose;
  const stored = await safeLocalGet(DISABLE_MEDIA_AUTOPLAY_KEY);
  if (disposeActiveGuard === dispose) {
    enabled = stored?.[DISABLE_MEDIA_AUTOPLAY_KEY] !== false;
    pauseAutoplaying();
  }
  return dispose;
}
