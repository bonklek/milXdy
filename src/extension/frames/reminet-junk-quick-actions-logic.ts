/**
 * Beetle Boy Quick Crunch Junk / Assemble Junk Tessys planning (#239).
 *
 * milXdy has no documented API-v1 craft write operation, so these actions never
 * submit anything. They only stage a reviewed selection into RemiliaNET's own
 * visible crafting slots; the user presses the native Craft button, and success
 * is reported only after the native inventory confirms it.
 *
 * Only reviewed loose junk types may be staged. New inventory types stay excluded.
 */
const looseJunk = new Set([
  "ballpoint_pen", "bendy_straw", "bike_reflector", "bottle_cap", "broken_firework", "burger_wrapper", "button",
  "chewed_eraser", "chip_bag", "chocolate_bar", "chocolate_wrapper", "cigarette_butt", "coffee_can", "cracker_wrapper",
  "deodorant_can", "empty_noodle_cup", "event_band", "glue_stick", "green_army_man", "grenade_pin", "guitar_pick",
  "gum_wrapper", "headphones_90s", "jack_adapter", "juicebox", "marble", "matchbook", "origami_crane", "paperclip",
  "pebble", "pill_bottle", "pokkiri_box", "ramune_bottle", "red_whistle", "rubber_band", "salt_pepper_packet",
  "scratch_off", "sim_card", "smiley_pebble", "soda_can_tab", "stamp", "train_ticket_stub", "watch_battery",
  "wine_cork", "wristband",
]);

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

/** Native recipes, staged into the native assemble slots in order. */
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
  if (item.count === null || !Number.isSafeInteger(item.count)) return "unknown-count";
  if (item.count < 1) return "empty";
  if (!looseJunk.has(item.type)) return "invalid";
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
    && material.count !== null && Number.isSafeInteger(material.count) ? Math.floor(material.count) : 0;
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
  return slotIds.every((slotId) => !slots[slotId]) && !Object.values(slots).some(Boolean) ? targets : null;
}

export function stagingConfirmed(slots: CraftSlotSnapshot, targets: readonly string[], inputs: readonly string[]): boolean {
  return Object.values(slots).filter(Boolean).length === inputs.length && targets.every((slotId, index) => slots[slotId] === inputs[index]);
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
    const next = after.get(type);
    if (next === undefined) return "unexpected";
    if (previous === undefined) return "unexpected";
    if (next !== previous) changed = true;
    if (previous - next !== amount) matches = false;
  }
  if (!changed) return "unchanged";
  const output = inputs[0] === JUNK_TESSY_MATERIAL ? "junk_cube_t2" : JUNK_TESSY_MATERIAL;
  return matches && after.get(output) === (before.get(output) ?? 0) + 1 ? "confirmed" : "unexpected";
}

export function describeQuickCraftPlan(plan: QuickCraftPlan): string {
  const label = plan.action === "crunch" ? "Quick Crunch Junk" : "Assemble Junk Tessys";
  if (plan.status === "unavailable") return `${label}: ${plan.reason}`;
  const counts = new Map<string, number>();
  for (const input of plan.inputs) counts.set(input, (counts.get(input) ?? 0) + 1);
  const list = [...counts].map(([type, count]) => `${count} × ${type}`).join(", ");
  return `${label} will place ${list} into RemiliaNET's crafting slots for one ${plan.action === "crunch" ? "junk cube" : "Junk Tessy"} (${plan.repeatable} possible in total). Nothing is crafted until you press RemiliaNET's Craft button.`;
}
