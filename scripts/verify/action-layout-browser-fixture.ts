import { installEarlyActionLayout, reservePokeActionSlot } from '../../src/platform/runtime/early-action-layout';
import { configureTwitterScanner, subscribeTwitterSurfaces } from '../../src/platform/scanner/twitter-scanner';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const style = document.createElement('style');
style.textContent = '[role=group]{display:flex;width:600px;justify-content:space-between}[role=group]>div{flex:1 1 0%}button{width:32px;height:32px}';
document.head.append(style);
function post() {
  const tweet = document.createElement('article');
  tweet.dataset.testid = 'tweet';
  tweet.innerHTML = '<div role="group" aria-label="Post actions">' + ['reply', 'retweet', 'like', 'bookmark', 'share'].map(id => `<div><button data-testid="${id}">${id}</button></div>`).join('') + '</div>';
  return tweet;
}
const positions = (tweet: HTMLElement) => Array.from(tweet.querySelectorAll('button[data-testid]')).map(button => button.getBoundingClientRect().x);
const slotCount = (tweet: HTMLElement) => tweet.querySelectorAll('[data-milxdy-tweet-slot="remistats-action-poke"]').length;
const host = installEarlyActionLayout();
let stopScanner = () => {};
(async () => {
  const existing = post(); document.body.append(existing);
  check(getComputedStyle(existing.querySelector('[role=group]')!).visibility === 'hidden', 'Settings pending: actions are visible');
  host.configure(true);
  check(slotCount(existing) === 1, 'Existing post has no reserved slot');
  check(getComputedStyle(existing.querySelector('[role=group]')!).visibility === 'visible', 'Settings ready: actions remain hidden');
  configureTwitterScanner({ surfaceKinds: ['tweet'], safetyScanIntervalMs: null });
  let scannerDeliveries = 0;
  stopScanner = subscribeTwitterSurfaces(surface => {
    scannerDeliveries++;
    reservePokeActionSlot(surface.element, surface.actionRow);
  });
  await wait(200);
  const tweet = post(); document.body.append(tweet);
  await frame();
  check(slotCount(tweet) === 1, 'New post has no slot on its first frame');
  const first = positions(tweet);
  for (let i = 0; i < 8; i++) {
    document.body.append(document.createElement('i'));
    await wait(40);
    check(JSON.stringify(positions(tweet)) === JSON.stringify(first), 'Buttons moved during page changes');
  }
  await wait(200);
  check(slotCount(tweet) === 1, 'Delayed scanner added a duplicate slot');
  check(JSON.stringify(positions(tweet)) === JSON.stringify(first), 'Buttons moved after delayed scan');
  const slot = tweet.querySelector<HTMLElement>('[data-milxdy-tweet-slot]')!;
  slot.append(document.createElement('button'));
  check(JSON.stringify(positions(tweet)) === JSON.stringify(first), 'Buttons moved when slot was filled');
  const partial = document.createElement('article'); partial.dataset.testid = 'tweet'; document.body.append(partial);
  await frame(); partial.innerHTML = post().innerHTML;
  await frame(); check(slotCount(partial) === 1, 'Partial post was not prepared');
  const row = partial.querySelector('[role=group]')!;
  row.replaceWith(post().firstElementChild!);
  await frame(); check(slotCount(partial) === 1, 'Replacement action row was not prepared');
  const lateMarker = post(); lateMarker.removeAttribute('data-testid'); document.body.append(lateMarker);
  await frame(); lateMarker.dataset.testid = 'tweet';
  await frame(); check(slotCount(lateMarker) === 1, 'Late post marker was not prepared');
  document.documentElement.dataset.milxdyVisualPokePlacement = 'top';
  const top = post(); document.body.append(top); await frame();
  check(slotCount(top) === 0, 'Top placement reserves an action slot');
  check(slotCount(existing) === 0, 'Top placement kept an empty action reservation');
  document.documentElement.dataset.milxdyVisualPokePlacement = 'actions';
  await frame(); check(slotCount(top) === 1, 'Action placement did not reserve a slot');
  host.configure(false);
  check(slotCount(top) === 0, 'Disabled app kept an empty action reservation');
  const disabled = post(); document.body.append(disabled); await frame();
  check(slotCount(disabled) === 0, 'Disabled app reserves an action slot');
  host.configure(true);
  const quote = document.createElement('div'); quote.dataset.testid = 'quoteTweet'; quote.append(post()); document.body.append(quote);
  const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); dialog.innerHTML = '<div data-testid="tweetTextarea_0"></div>'; dialog.append(post()); document.body.append(dialog);
  await frame();
  check(slotCount(quote) === 0, 'Quote has a reserved slot');
  check(slotCount(dialog) === 0, 'Reply dialog has a reserved slot');
  check(scannerDeliveries > 0, 'Scanner did not run');
  (globalThis as any).__actionLayoutResult = { passed: true, firstFramePositions: first, finalPositions: positions(tweet), scannerDeliveries, checks: ['settings gate', 'first frame', 'continuous mutations', 'delayed scanner', 'slot fill', 'partial post', 'row replacement', 'late post marker', 'placement', 'disabled app', 'quote', 'reply dialog'] };
})().catch(error => { (globalThis as any).__actionLayoutResult = { passed: false, error: String(error) }; }).finally(() => { stopScanner(); host.dispose(); });
