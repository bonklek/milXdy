import type { NormalizedOfficialBeetleUser } from './official-beetle-reads';
import { beetleInventory, type InventoryItem } from './inventory-model';

export function createBeetleInventoryPanel(host: HTMLElement) {
  host.innerHTML = '<div class="beetol-inventory-controls"><label>Search inventory<input type="search" placeholder="Name or rarity" aria-label="Search Beetle inventory"></label><label>Show<select aria-label="Inventory category"><option>All</option><option>Beetles</option><option>Items</option><option>Tools</option></select></label></div><p class="beetol-inventory-summary" role="status" aria-live="polite"></p><ul class="beetol-inventory-grid" aria-label="Beetle inventory items"></ul><div class="beetol-inventory-pages"><button type="button" aria-label="Previous inventory page">Previous</button><span></span><button type="button" aria-label="Next inventory page">Next</button></div>';
  const search = host.querySelector('input')!;
  const category = host.querySelector('select')!;
  const summary = host.querySelector<HTMLElement>('.beetol-inventory-summary')!;
  const list = host.querySelector('ul')!;
  const pager = host.querySelector<HTMLElement>('.beetol-inventory-pages')!;
  const [previous, next] = [...pager.querySelectorAll('button')];
  let page = 0, items: InventoryItem[] = [];
  let lastUser: NormalizedOfficialBeetleUser | null | undefined;
  let lastSignedIn: boolean | undefined, lastLoading: boolean | undefined;
  let signedIn = false, loading = false;
  const pageSize = 8;
  const render = () => {
    const term = search.value.trim().toLocaleLowerCase();
    const filtered = items.filter(item => (category.value === 'All' || category.value === item.category) && `${item.name} ${item.id} ${item.detail}`.toLocaleLowerCase().includes(term));
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    page = Math.min(page, pages - 1);
    search.disabled = category.disabled = !signedIn;
    const missing = lastUser?.officialRead?.missingFields.includes('inventory');
    summary.textContent = !signedIn ? 'Sign in with RemiliaNET to browse your inventory.' : !lastUser && loading ? 'Loading inventory…' : !lastUser ? 'Inventory is unavailable. Try Refresh.' : missing ? 'Inventory counts were not provided. Showing available card and tool data.' : !items.length ? 'Your inventory is empty.' : !filtered.length ? 'No matching items.' : `${filtered.length} item type${filtered.length === 1 ? '' : 's'}${lastUser.officialRead?.cardsReadError ? ' · Beetle details unavailable' : ''}`;
    list.replaceChildren(...filtered.slice(page * pageSize, (page + 1) * pageSize).map(item => {
      const row = document.createElement('li');
      const name = document.createElement('strong'); name.textContent = item.name;
      const count = document.createElement('span'); count.className = 'beetol-inventory-count'; count.textContent = item.count === null ? 'Count not provided' : `× ${item.count}`;
      const detail = document.createElement('small'); detail.textContent = [item.category, item.detail].filter(Boolean).join(' · ');
      row.append(name, count, detail);
      return row;
    }));
    pager.hidden = !signedIn || filtered.length <= pageSize;
    previous.disabled = page <= 0; next.disabled = page >= pages - 1;
    pager.querySelector('span')!.textContent = `${page + 1} / ${pages}`;
  };
  for (const [control, event] of [[search, 'input'], [category, 'change']] as const) control.addEventListener(event, () => { page = 0; render(); });
  previous.addEventListener('click', () => { page--; render(); });
  next.addEventListener('click', () => { page++; render(); });
  return {
    update(user: NormalizedOfficialBeetleUser | null, connected: boolean, busy: boolean) {
      if (user === lastUser && connected === lastSignedIn && busy === lastLoading) return;
      if (!connected) { user = null; search.value = ''; category.value = 'All'; page = 0; }
      lastUser = user; lastSignedIn = signedIn = connected; lastLoading = loading = busy;
      items = beetleInventory(user);
      render();
    },
  };
}
