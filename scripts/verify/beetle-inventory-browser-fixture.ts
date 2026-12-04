import { boot, open, dispose } from '../../src/apps/beetol/content.js';
import { normalizeOfficialBeetleSnapshot } from '../../src/apps/beetol/official-beetle-reads';
import css from '../../src/apps/beetol/content.css';
const style = document.createElement('style');
style.textContent = css + 'body{margin:0;background:#161a20}*,*::before,*::after{transition:none!important;animation:none!important}';
document.head.append(style);
const check = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const frames = async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); };
let now = Date.parse('2026-07-10T23:00:00Z');
Date.now = () => now;
(globalThis as any).chrome = { runtime: { id: 'synthetic-fixture' } };
let connected = true;
let apiTimers = true;
let empty = false;
let hostileName = true;
let reads = 0;
const tasks = new Map<() => void, number>();
const snapshot = () => normalizeOfficialBeetleSnapshot({ username: 'sample', inventory: empty ? {} : { green: 3, ...Object.fromEntries(Array.from({ length: 18 }, (_, i) => [`item_${i}`, i + 1])) }, hammers: {}, cooldowns: apiTimers ? { claim_cheese: { remaining_seconds: 120 }, catch_beetle: { remaining_seconds: 90 } } : {} }, empty ? {} : { green: { count: 3, display_name: hostileName ? '<img src=x onerror=alert(1)>' : 'Green Beetle', rarity: 'rare' } }, { now });
const context = {
  scheduler: { timeout(callback: () => void, delay: number) { tasks.set(callback, delay); return () => tasks.delete(callback); } },
  resolveAssetUrl: () => 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
  storage: { local: { get: async (defaults: any) => ({ ...defaults, beetolMode: 'dark' }), set: async () => {}, onChanged: () => () => {} } },
  sendMessage: async (message: any) => {
    if (message.type === 'beetol:authStatus') return { signedIn: connected };
    check(message.type === 'beetol:getState', 'Panel tried an operation other than official reads');
    reads++;
    return connected ? { ok: true, ...snapshot() } : { ok: false, authRequired: true, data: { message: 'Reconnect RemiliaNET.' } };
  },
};
(async () => {
 try {
  boot(context); await frames(); open(); await frames();
  const root = document.getElementById('beetol-hunter-root')!;
  const status = root.querySelector<HTMLElement>('#beetol-status-view')!;
  const inventory = root.querySelector<HTMLElement>('#beetol-inventory-view')!;
  const inventoryTab = root.querySelector<HTMLButtonElement>('#beetol-inventory-tab')!;
  const statusTab = root.querySelector<HTMLButtonElement>('#beetol-status-tab')!;
  check(reads === 1, 'Initial panel loaded inventory more than once');
  check(status.textContent!.includes('00:02:00') && status.textContent!.includes('00:01:30'), 'API claim timers were not rendered');
  now += 1000;
  for (const [task, delay] of [...tasks]) if (delay === 1000) task();
  check(status.textContent!.includes('00:01:59'), 'Countdown does not tick locally');
  inventoryTab.click(); await frames();
  check(!inventory.hidden && status.hidden && inventoryTab.getAttribute('aria-selected') === 'true', 'Inventory tab did not open');
  check(inventory.querySelectorAll('li').length === 8, 'Inventory is not paginated');
  check(inventory.textContent!.includes('<img src=x') && !inventory.querySelector('img'), 'Inventory text was interpreted as HTML');
  const search = inventory.querySelector('input')!;
  search.value = 'rare'; search.dispatchEvent(new Event('input', { bubbles: true }));
  check(inventory.querySelectorAll('li').length === 1, 'Search does not match rarity');
  search.focus();
  for (const [task, delay] of [...tasks]) if (delay === 1000) task();
  check(document.activeElement === search && search.value === 'rare', 'Timer tick lost inventory focus or filter');
  search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true }));
  const next = inventory.querySelector<HTMLButtonElement>('[aria-label="Next inventory page"]')!;
  next.click();
  check(inventory.querySelector('.beetol-inventory-pages span')!.textContent === '2 / 3', 'Inventory pagination did not advance');
  const category = inventory.querySelector('select')!;
  category.value = 'Beetles'; category.dispatchEvent(new Event('change', { bubbles: true }));
  check(inventory.querySelectorAll('li').length === 1, 'Category filter did not apply');
  for (const theme of ['light', 'dark']) {
    root.dataset.mode = theme;
    category.value = 'All'; category.dispatchEvent(new Event('change', { bubbles: true }));
    await frames();
    check(root.querySelector('.beetol-panel')!.scrollWidth <= root.querySelector('.beetol-panel')!.clientWidth + 1, `${theme}: panel overflows horizontally`);
    check(inventory.scrollWidth <= inventory.clientWidth + 1, `${theme}: inventory overflows horizontally`);
  }
  empty = true; apiTimers = false;
  root.querySelector<HTMLButtonElement>('#beetol-refresh')!.click(); await frames();
  check(inventory.textContent!.includes('inventory is empty'), 'Empty inventory is not explained');
  statusTab.click();
  check(status.textContent!.includes('Next cheese reset') && status.textContent!.includes('5 p.m. Pacific') && status.textContent!.includes('Not provided'), 'Missing timer fallback is not honest');
  inventoryTab.click(); connected = false;
  root.querySelector<HTMLButtonElement>('#beetol-refresh')!.click(); await frames();
  check(inventory.textContent!.includes('Sign in with RemiliaNET') && !inventory.querySelector('li') && search.disabled, 'Disconnect did not clear inventory');
  check(!root.textContent!.includes('<img src=x'), 'Disconnect retained account inventory');
  connected = true; empty = false; apiTimers = true; hostileName = false;
  root.querySelector<HTMLButtonElement>('#beetol-refresh')!.click(); await frames();
  check(inventory.querySelectorAll('li').length === 8 && !search.disabled, 'Reconnect did not restore inventory');
  inventoryTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  check(statusTab.getAttribute('aria-selected') === 'true' && document.activeElement === statusTab, 'Keyboard tab navigation failed');
  inventoryTab.click(); await frames();
  (globalThis as any).__beetleInventoryResult = { passed: true, checks: ['official timers', 'local countdown', 'inventory tabs', 'search', 'category', 'pagination', 'safe text', 'focus retention', 'light/dark sizing', 'empty inventory', 'schedule fallback', 'disconnect', 'reconnect', 'keyboard navigation'], reads };
 } catch (error) { (globalThis as any).__beetleInventoryResult = { passed: false, error: error instanceof Error ? error.stack : String(error) }; dispose(); }
})();
