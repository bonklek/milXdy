import type { NormalizedOfficialBeetleUser } from './official-beetle-reads';
export type InventoryItem = { id: string; name: string; count: number | null; category: 'Beetles' | 'Items' | 'Tools'; detail: string };
function nameFor(key: string): string { return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }
/** Inventory counts take precedence over card metadata; discovery alone is not ownership. */
export function beetleInventory(user: NormalizedOfficialBeetleUser | null): InventoryItem[] {
  if (!user) return [];
  const entries = new Map<string, InventoryItem>();
  for (const [key, count] of Object.entries(user.inventory || {})) {
    if (!Number.isFinite(count) || count <= 0) continue;
    const card = Object.hasOwn(user.cards || {}, key) ? user.cards[key] : undefined;
    entries.set(key, { id: key, name: card?.displayName || nameFor(key), count, category: card ? 'Beetles' : 'Items', detail: card?.rarity || '' });
  }
  for (const [key, card] of Object.entries(user.cards || {})) {
    if (Object.hasOwn(user.inventory || {}, key) || !card.discovered || card.count === null || card.count <= 0) continue;
    entries.set(key, { id: key, name: card.displayName || nameFor(key), count: card.count, category: 'Beetles', detail: card.rarity || '' });
  }
  for (const [key, hammer] of Object.entries(user.hammers || {})) {
    if (!hammer || typeof hammer !== 'object' || hammer.count === 0) continue;
    const durability = hammer.durability === null ? '' : `Durability ${hammer.durability}${hammer.maxDurability === null ? '' : ` / ${hammer.maxDurability}`}`;
    entries.set(key, { id: key, name: nameFor(key), count: hammer.count, category: 'Tools', detail: durability });
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
}
