/**
 * Beetle Boy Quick Crunch Junk / Assemble Junk Tessys planning (#239).
 *
 * milXdy has no documented API-v1 craft write operation, so these actions never
 * submit anything. They only stage a reviewed selection into RemiliaNET's own
 * visible crafting slots; the user presses the native Craft button, and success
 * is reported only after the native inventory confirms it.
 *
 * Eligibility mirrors milXdy's former Crunch All Junk rule (git 900d40e): loose
 * junk is any inventory type that is not a known protected item (beetles,
 * flowers, pollen, junk cubes, collectibles, hammers, keys, trophies, shelves,
 * cheese). Anything locked, equipped, unavailable, or of unknown count is
 * excluded. The Junk Tessy recipe material/size below is an unverified
 * assumption pending live QA; RemiliaNET's native Craft remains the authority.
 */

export const PROTECTED_CRAFT_ITEM_TYPES: ReadonlySet<string> = new Set([
  "green", "purple", "ladybug", "cucumber", "monarch", "pond", "giraffe_weevil", "pillbug",
  "imperial_tortoise", "christmas", "skull", "bumblebee", "golden_tiger", "blue_longicorn",
  "goliath", "bombardier", "death_feigning", "pondhawk", "stag", "sabertooth_longhorn",
  "sunset_moth", "golden", "widow", "candycane_tiger_moth", "mars_rhino", "radbro",
  "daisy", "sunflower", "poppy", "petunia", "snapdragon", "carnation", "gallic_rose",
  "st_johns_wort", "milk_thistle", "marigold", "magnolia", "royal_poinciana", "larkspur",
  "morning_glory", "camellia", "fringed_iris", "pincushion", "gazania", "hellebore",
  "passionflower", "black_lotus", "pollen_common", "pollen_uncommon", "pollen_rare",
  "pollen_super_rare", "junk_cube_t1", "junk_cube_t2", "nectar", "cattail", "pinecone",
  "moss", "gunpowder", "chinese_coin", "prism", "roman_dodeca", "arrowhead", "titanium_cube",
  "oriental_fan", "mokia", "thumb_drive", "jade_cabbage", "juex_card", "cult_medallion",
  "d20", "deck_of_cards", "compass", "stradivarius", "engraved_lighter", "joystick",
  "goya_miniature", "police_badge", "milady_fumoku", "remilianet_id", "beetleboy_key",
  "specimen_pin", "cheese",
]);

/** Assumed recipes, staged into the native assemble slots in order. */
export const JUNK_CRUNCH_INPUTS = 2;
export const JUNK_TESSY_MATERIAL = "junk_cube_t1";
export const JUNK_TESSY_INPUTS = 3;

export type CraftInventoryItem = {
  type: string;
  /** Remaining count, or null when the native UI does not expose one. */
  count: number | null;
  unavailable?: boolean;
  locked?: boolean;
  equipped?: boolean;
};

export type JunkExclusionReason = "protected" | "unavailable" | "locked" | "equipped" | "unknown-count" | "empty" | "invalid";
export type JunkClassification = {
  eligible: { type: string; count: number }[];
  excluded: { type: string; reason: JunkExclusionReason }[];
};

const ITEM_TYPE_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

function exclusionReason(item: CraftInventoryItem): JunkExclusionReason | null {
  if (!ITEM_TYPE_PATTERN.test(item.type)) return "invalid";
  const type = item.type.toLowerCase();
  if (PROTECTED_CRAFT_ITEM_TYPES.has(type) || type.startsWith("hammer_") || type.startsWith("trophy_") || type.endsWith("_shelf")) return "protected";
  if (item.locked) return "locked";
  if (item.equipped) return "equipped";
  if (item.unavailable) return "unavailable";
  if (item.count === null || !Number.isFinite(item.count)) return "unknown-count";
  if (item.count < 1) return "empty";
  return null;
}

export function classifyCraftJunk(items: readonly CraftInventoryItem[]): JunkClassification {
  const eligible = new Map<string, number>();
  const excluded: JunkClassification["excluded"] = [];
  for (const item of items) {
    const reason = exclusionReason(item);
    if (reason) excluded.push({ type: item.type, reason });
    else eligible.set(item.type, Math.max(eligible.get(item.type) ?? 0, Math.floor(item.count!)));
  }
  return { eligible: [...eligible].map(([type, count]) => ({ type, count })), excluded };
}

export type QuickCraftPlan =
  | { status: "ready"; action: "crunch" | "tessy"; inputs: string[]; candidates: { type: string; count: number }[]; repeatable: number }
  | { status: "unavailable"; action: "crunch" | "tessy"; reason: string; candidates: { type: string; count: number }[] };

/** Plans one native craft: the two highest-count eligible junk units. */
export function planQuickCrunch(items: readonly CraftInventoryItem[]): QuickCraftPlan {
  const { eligible } = classifyCraftJunk(items);
  const candidates = [...eligible].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  const units = candidates.reduce((sum, item) => sum + item.count, 0);
  if (units < JUNK_CRUNCH_INPUTS) {
    return { status: "unavailable", action: "crunch", candidates, reason: units === 0 ? "No eligible loose junk." : "Only one eligible junk item; crunching needs two." };
  }
  const inputs: string[] = [];
  for (const item of candidates) {
    for (let used = 0; used < item.count && inputs.length < JUNK_CRUNCH_INPUTS; used++) inputs.push(item.type);
  }
  return { status: "ready", action: "crunch", inputs, candidates, repeatable: Math.floor(units / JUNK_CRUNCH_INPUTS) };
}

export function planJunkTessyAssembly(items: readonly CraftInventoryItem[]): QuickCraftPlan {
  const material = items.find((item) => item.type === JUNK_TESSY_MATERIAL);
  const usable = material && !material.unavailable && !material.locked && !material.equipped
    && material.count !== null && Number.isFinite(material.count) ? Math.floor(material.count) : 0;
  const candidates = usable > 0 ? [{ type: JUNK_TESSY_MATERIAL, count: usable }] : [];
  if (usable < JUNK_TESSY_INPUTS) {
    return { status: "unavailable", action: "tessy", candidates, reason: `Needs ${JUNK_TESSY_INPUTS} crunched junk cubes; ${usable} available.` };
  }
  return { status: "ready", action: "tessy", inputs: Array(JUNK_TESSY_INPUTS).fill(JUNK_TESSY_MATERIAL), candidates, repeatable: Math.floor(usable / JUNK_TESSY_INPUTS) };
}

export type CraftSlotSnapshot = Readonly<Record<string, string | null | undefined>>;

/** Staging is allowed only into empty assemble slots; never overwrite a user's selection. */
export function stagingSlotsFor(slotIds: readonly string[], slots: CraftSlotSnapshot, inputs: readonly string[]): string[] | null {
  if (slotIds.length < inputs.length) return null;
  const targets = slotIds.slice(0, inputs.length);
  return targets.every((slotId) => !slots[slotId]) ? targets : null;
}

export function stagingConfirmed(slots: CraftSlotSnapshot, targets: readonly string[], inputs: readonly string[]): boolean {
  return targets.every((slotId, index) => slots[slotId] === inputs[index]);
}

export type CraftOutcome = "confirmed" | "unchanged" | "unexpected";

/**
 * Compares native inventory counts before and after the user's Craft press.
 * "confirmed" requires every staged input to drop by exactly its staged amount.
 */
export function craftOutcome(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
  inputs: readonly string[],
): CraftOutcome {
  const needed = new Map<string, number>();
  for (const input of inputs) needed.set(input, (needed.get(input) ?? 0) + 1);
  let changed = false;
  let matches = true;
  for (const [type, amount] of needed) {
    const previous = before.get(type);
    const next = after.get(type) ?? 0;
    if (previous === undefined) return "unexpected";
    if (next !== previous) changed = true;
    if (previous - next !== amount) matches = false;
  }
  if (!changed) return "unchanged";
  return matches ? "confirmed" : "unexpected";
}

export function describeQuickCraftPlan(plan: QuickCraftPlan): string {
  const label = plan.action === "crunch" ? "Quick Crunch Junk" : "Assemble Junk Tessys";
  if (plan.status === "unavailable") return `${label}: ${plan.reason}`;
  const counts = new Map<string, number>();
  for (const input of plan.inputs) counts.set(input, (counts.get(input) ?? 0) + 1);
  const list = [...counts].map(([type, count]) => `${count} × ${type}`).join(", ");
  return `${label} will place ${list} into RemiliaNET's crafting slots (${plan.repeatable} possible in total). Nothing is crafted until you press RemiliaNET's Craft button.`;
}
