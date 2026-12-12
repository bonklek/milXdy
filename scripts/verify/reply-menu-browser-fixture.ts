import { boot, onReplyAction } from '../../packages/maintainer/tweet-composer-kit/src/content.js';
import { resolveReplyActionPanelPosition } from '../../src/platform/runtime/reply-action-position';
import { openNativeReply } from '../../src/platform/runtime/native-reply-insertion';
import { installReplyActionClickHost } from '../../src/platform/runtime/reply-action-click-host';
declare const __REPLY_MENU_STYLES__: string;
import hostCss from '../../src/platform/runtime/composer-action.css';
const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
(async () => {
  boot({ recordDiagnostic() {}, resolveAssetUrl: () => 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>' });
  const style = document.createElement('style'); style.textContent = hostCss; document.head.append(style);
  const panel = document.createElement('section'); panel.className = 'milxdy-reply-action-panel';
  const shadow = panel.attachShadow({ mode: 'open' });
  const sheet = document.createElement('style'); sheet.textContent = __REPLY_MENU_STYLES__; shadow.append(sheet);
  const surface = document.createElement('div'); surface.className = 'milxdy-reply-action-surface'; shadow.append(surface);
  document.body.append(panel);
  const controller = new AbortController(); let selected = '';
  const labels = ['reply', 'first', 'second', 'third', 'fourth', 'fifth'];
  onReplyAction({ panel: surface, signal: controller.signal, templates: labels.slice(1).map(id => ({ id, label: id })), selectTemplate: async (id: string) => { selected = id; }, openNativeReply() {}, close() {} });
  const rows = shadow.querySelector<HTMLElement>('.tweet-composer-kit__reply-rows')!;
  const rowLabels = () => Array.from(rows.querySelectorAll('button')).map(button => button.textContent!.trim());
  const position = (anchorTop: number, viewportHeight = window.innerHeight) => {
    const result = resolveReplyActionPanelPosition({ anchor: { top: anchorTop, bottom: anchorTop + 24, left: 25, right: 49 }, panelWidth: panel.offsetWidth, panelHeight: panel.offsetHeight, viewportWidth: window.innerWidth, viewportHeight, stickyHeaderBottom: 54 });
    panel.style.left = `${result.left}px`; panel.style.top = `${result.top}px`; panel.style.transformOrigin = 'top left'; panel.style.transform = `scale(${result.scale})`;
    surface.dataset.milxdyReplyPlacement = result.placement;
    return result;
  };
  check(rows.scrollHeight > 172, 'Fixture does not exceed the old scrolling limit');
  let result = position(window.innerHeight - 40); await frame();
  check(result.placement === 'above', 'Bottom-edge menu did not open above');
  check(JSON.stringify(rowLabels()) === JSON.stringify([...labels].reverse()), 'Upward menu did not reverse DOM order');
  check(panel.getBoundingClientRect().bottom <= window.innerHeight - 48 + 1, 'Menu extends below the anchor');
  check(getComputedStyle(panel).overflowY === 'visible' && getComputedStyle(rows).overflowY === 'visible', 'Reply menu has a scroll container');
  check(rows.scrollHeight === rows.clientHeight, 'Reply rows are clipped');
  result = position(80); await frame();
  check(result.placement === 'below', 'Top-edge menu did not open below');
  check(JSON.stringify(rowLabels()) === JSON.stringify(labels), 'Downward order was not restored');
  rows.querySelectorAll<HTMLButtonElement>('button')[1].click(); await frame();
  check(selected === 'first', 'Reordering changed button actions');
  result = position(120, 220); await frame();
  check(result.scale < 1 && result.top >= 62 && result.top + panel.offsetHeight * result.scale <= 212, 'Oversized menu does not fit');
  controller.abort();
  check(surface.childElementCount === 0, 'Reply menu did not clean up');
  const nativeButton = document.createElement('button'); nativeButton.dataset.testid = 'reply'; document.body.append(nativeButton);
  let nativeOpens = 0, outsideCloses = 0, nativeDialog: HTMLElement | null = null;
  nativeButton.addEventListener('click', () => {
    nativeOpens++;
    nativeDialog = document.createElement('div'); nativeDialog.setAttribute('role', 'dialog');
    nativeDialog.textContent = 'Native reply composer'; document.body.append(nativeDialog);
  });
  const outsideClick = (event: MouseEvent) => {
    if (nativeDialog && event.target !== nativeButton && !nativeDialog.contains(event.target as Node)) {
      outsideCloses++; nativeDialog.remove(); nativeDialog = null;
    }
  };
  document.addEventListener('click', outsideClick);
  let broken = false, menuCalls = 0;
  const removeHost = installReplyActionClickHost({
    ownerToken: 'current', disposed: () => false, canHandle: () => true,
    report: () => {}, fallback: button => { openNativeReply(button); },
    open: async button => {
      menuCalls++;
      if (broken) throw new Error('Package unavailable');
      onReplyAction({ panel: surface, signal: new AbortController().signal, templates: [],
        selectTemplate() {}, close() {}, openNativeReply: () => { surface.replaceChildren(); openNativeReply(button); } });
    },
  });
  nativeButton.click(); await frame();
  check(menuCalls === 1 && surface.querySelector('button'), 'Reply click did not open package menu');
  surface.querySelector<HTMLButtonElement>('button')!.click();
  check(nativeOpens === 0, 'Native reply opened before selection event finished');
  await new Promise(resolve => setTimeout(resolve, 10));
  check(nativeOpens === 1 && nativeDialog && outsideCloses === 0, 'Selection click closed the native reply composer');
  nativeDialog!.remove(); nativeDialog = null;
  broken = true; nativeButton.click(); await new Promise(resolve => setTimeout(resolve, 10));
  check(nativeOpens === 2 && nativeDialog, 'Failed package menu did not fall back to native reply');
  nativeDialog!.remove(); nativeDialog = null;
  const { currentCalls, removeCurrent } = await verifyHostReplacement(nativeButton);
  const cancel = openNativeReply(nativeButton); cancel(); await new Promise(resolve => setTimeout(resolve, 10));
  check(nativeOpens === 2, 'Cancelled replay still opened native composer');
  const cancelReplay = openNativeReply(nativeButton); await new Promise(resolve => setTimeout(resolve, 10));
  check(nativeOpens === 3 && currentCalls() === 1, 'Native reply replay was intercepted as a new menu');
  cancelReplay(); removeHost(); removeCurrent(); (nativeDialog as HTMLElement | null)?.remove(); nativeButton.remove();
  document.removeEventListener('click', outsideClick);
  (globalThis as any).__replyMenuResult = { passed: true, opensUpward: true, reversedDomOrder: true, restoresDownwardOrder: true, noScrollbars: true, selectionPreserved: true, oversizedMenuFits: true, nativeComposerStaysOpen: true, failedMenuFallsBack: true, staleRuntimeIgnored: true, nativeReplayNotReintercepted: true };
})().catch(error => { (globalThis as any).__replyMenuResult = { passed: false, error: String(error) }; });

async function verifyHostReplacement(nativeButton: HTMLButtonElement) {
  let staleCalls=0;
  const removeStale=installReplyActionClickHost({ ownerToken: 'stale',disposed: () => false,canHandle: () => true,report() { },fallback() { },open: async () => { staleCalls++; } });
  let currentCalls=0;
  const removeCurrent=installReplyActionClickHost({ ownerToken: 'newest',disposed: () => false,canHandle: () => true,report() { },fallback() { },open: async () => { currentCalls++; } });
  nativeButton.click(); await frame();
  check(staleCalls===0&&currentCalls===1,'Stale runtime intercepted Reply');
  removeStale();
  return { currentCalls: () => currentCalls, removeCurrent };
}
