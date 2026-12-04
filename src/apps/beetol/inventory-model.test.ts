import { expect, it } from 'vitest';
import { beetleInventory } from './inventory-model';
import { normalizeOfficialBeetleSnapshot } from './official-beetle-reads';
it('combines authoritative inventory, card metadata and tool durability without double counting', () => {
  const user = normalizeOfficialBeetleSnapshot({ inventory: { green: 3, pollen_common: 2, goliath: 0 }, hammers: { hammer_t1: { durability: 0, max_durability: 10, count: 1 } } }, {
    green: { count: 50, display_name: 'Green Beetle', rarity: 'common' },
    goliath: { count: 4 }, red: { count: 2 }, discovery_only: { discovered: true },
  }).user;
  const rows = beetleInventory(user);
  expect(rows.find(row => row.id === 'green')).toMatchObject({ name: 'Green Beetle', count: 3, category: 'Beetles', detail: 'common' });
  expect(rows.find(row => row.id === 'hammer_t1')).toMatchObject({ count: 1, category: 'Tools', detail: 'Durability 0 / 10' });
  expect(rows.find(row => row.id === 'pollen_common')).toMatchObject({ count: 2, category: 'Items' });
  expect(rows.find(row => row.id === 'red')).toMatchObject({ count: 2, category: 'Beetles' });
  expect(rows.some(row => ['goliath', 'discovery_only'].includes(row.id))).toBe(false);
});
it('does not invent quantity one for discovery-only cards or tools with unknown counts', () => {
  const user = normalizeOfficialBeetleSnapshot({ hammer_durabilities: { hammer_t1: 5 } }, { green: true }).user;
  expect(beetleInventory(user)).toEqual([{ id: 'hammer_t1', name: 'Hammer T1', count: null, category: 'Tools', detail: 'Durability 5' }]);
  expect(beetleInventory(null)).toEqual([]);
});
