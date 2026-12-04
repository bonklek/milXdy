import { tweetOwnsNode, quotedTweetRoot } from "../scanner/tweet-ownership";
import { injectTweetScaffoldStyles } from "./runtime-static-styles";

const TWEET = 'article[data-testid="tweet"]';
const SLOT = '[data-reminet-action-poke-group="true"], [data-milxdy-tweet-slot="remistats-action-poke"]';

/** Reserve the same flex column used by the runtime and the lazy app. */
export function reservePokeActionSlot(tweet: HTMLElement, actionRow?: HTMLElement | null): boolean {
  const quote = quotedTweetRoot(tweet);
  const dialog = tweet.closest('[role="dialog"], [aria-modal="true"]');
  if ((quote && quote !== tweet) || dialog?.querySelector('[data-testid^="tweetTextarea_"]')) return false;
  if (Array.from(tweet.querySelectorAll<HTMLElement>(SLOT)).some(node => tweetOwnsNode(tweet, node))) return false;
  const like = Array.from((actionRow || tweet).querySelectorAll<HTMLElement>('[data-testid="like"], [data-testid="unlike"]'))
    .find(node => tweetOwnsNode(tweet, node));
  const likeSlot = like?.closest<HTMLElement>('[role="group"] > div') || like?.parentElement?.parentElement;
  if (!likeSlot) return false;
  const slot = document.createElement("span");
  slot.dataset.milxdyTweetSlot = "remistats-action-poke";
  slot.dataset.reminetActionPokeGroup = "true";
  slot.dataset.reminetPokeState = "empty";
  slot.className = "reminet-action-poke-group";
  slot.setAttribute("aria-hidden", "true");
  likeSlot.insertAdjacentElement("afterend", slot);
  return true;
}

/** Runs in mutation delivery, before paint, independently of the batched scanner. */
export function installEarlyActionLayout() {
  injectTweetScaffoldStyles();
  const root = document.documentElement;
  root.dataset.milxdyActionLayout = "pending";
  const gate = document.createElement("style");
  gate.textContent = `html[data-milxdy-action-layout="pending"] ${TWEET} [role="group"]:has([data-testid="like"], [data-testid="unlike"]) { visibility: hidden !important; pointer-events: none !important; }`;
  root.append(gate);
  let enabled = false;
  let disposed = false;
  const prepare = (tweet: HTMLElement) => {
    if (enabled && root.dataset.milxdyVisualPokePlacement !== "top") {
      reservePokeActionSlot(tweet);
    } else {
      // The lazy app owns populated controls and removes them on disable.
      // Empty reservations also need cleanup when that app never loaded.
      for (const slot of tweet.querySelectorAll<HTMLElement>('[data-milxdy-tweet-slot="remistats-action-poke"]')) {
        if (tweetOwnsNode(tweet, slot) && !slot.hasChildNodes()) slot.remove();
      }
    }
  };
  const refresh = () => document.querySelectorAll<HTMLElement>(TWEET).forEach(prepare);
  const observer = new MutationObserver(records => {
    const tweets = new Set<HTMLElement>();
    for (const record of records) {
      if (record.type === "attributes" && record.target === root) {
        if (record.attributeName === "data-milxdy-visual-poke-placement") refresh();
        continue;
      }
      for (const node of [record.target, ...record.addedNodes]) {
        if (!(node instanceof HTMLElement)) continue;
        const tweet = node.closest<HTMLElement>(TWEET);
        if (tweet) tweets.add(tweet);
        // Scan new subtrees only. Never rescan the whole feed for a page mutation.
        if (node !== record.target) node.querySelectorAll<HTMLElement>(TWEET).forEach(item => tweets.add(item));
      }
    }
    tweets.forEach(prepare);
  });
  observer.observe(root, {
    attributes: true,
    attributeFilter: ["data-milxdy-visual-poke-placement", "data-testid", "role"],
    childList: true,
    subtree: true,
  });
  return {
    configure(nextEnabled: boolean) {
      if (disposed) return;
      enabled = nextEnabled;
      refresh();
      root.dataset.milxdyActionLayout = "ready";
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      gate.remove();
      delete root.dataset.milxdyActionLayout;
    },
  };
}
