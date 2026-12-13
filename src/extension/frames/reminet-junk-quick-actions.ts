import {
  craftOutcome,
  describeQuickCraftPlan,
  planJunkTessyAssembly,
  planQuickCrunch,
  stagingConfirmed,
  stagingSlotsFor,
  type CraftInventoryItem,
  type QuickCraftPlan,
} from "./reminet-junk-quick-actions-logic";

/**
 * Page-world UI for #239. It stages a reviewed selection into RemiliaNET's own
 * crafting slots through the site's store actions (the same ones the native
 * drag/drop uses) and then watches the native inventory. It never presses Craft,
 * sends a request, or touches credentials.
 */
export type JunkCraftStore = {
  mode: "assemble" | "smash";
  craftingSlots: Record<string, string | null>;
  assignToSlot: (slotId: string, itemType: string) => void;
  removeFromSlot: (slotId: string) => void;
};

export type JunkQuickActionDeps = {
  enabled: () => boolean;
  storeFor: (...elements: Element[]) => JunkCraftStore | null;
  itemTypeFor: (item: Element) => string | null;
  itemCountFor: (item: Element) => number | null;
  setTimer: (handler: () => void, delayMs: number) => number;
};

const TOOLBAR_ATTRIBUTE = "data-milxdy-junk-quick-actions";
const STYLE_ID = "milxdy-junk-quick-actions-style";
const ITEM_SELECTOR = ".crafting-module__beetle-item";
const SLOT_SELECTOR = ".crafting-module__input-slot:not(.crafting-module__input-slot--5)";
const WATCH_TIMEOUT_MS = 60_000;
const REFRESH_MIN_GAP_MS = 250;

type Watch = { craft: Element; inputs: string[]; before: Map<string, number>; observer: MutationObserver; timer: number };

function readInventory(craft: Element, deps: JunkQuickActionDeps): CraftInventoryItem[] {
  return Array.from(craft.querySelectorAll(ITEM_SELECTOR)).map((item) => {
    const marker = `${item.className} ${item.getAttribute("aria-label") || ""}`;
    return {
      type: deps.itemTypeFor(item) || "",
      count: deps.itemCountFor(item),
      unavailable: item.classList.contains("crafting-module__beetle-item--unavailable") || item.getAttribute("aria-disabled") === "true",
      locked: /\blocked\b|--locked/i.test(marker),
      equipped: /\bequipped\b|--equipped/i.test(marker),
    };
  });
}

function inventoryCounts(items: readonly CraftInventoryItem[]): Map<string, number> {
  return new Map(items.flatMap((item) => (item.type && item.count !== null ? [[item.type, item.count] as const] : [])));
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    [${TOOLBAR_ATTRIBUTE}] { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0; font: 700 11px/1.35 ui-monospace, Menlo, monospace; }
    [${TOOLBAR_ATTRIBUTE}] button { padding: 3px 8px; border: 1px solid currentColor; border-radius: 4px; background: rgba(255, 255, 255, 0.85); color: #1d1d27; font: inherit; cursor: pointer; }
    [${TOOLBAR_ATTRIBUTE}] button:disabled { opacity: 0.5; cursor: not-allowed; }
    [${TOOLBAR_ATTRIBUTE}] button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
    [${TOOLBAR_ATTRIBUTE}] [data-junk-review] { flex-basis: 100%; display: grid; gap: 4px; padding: 6px; border: 1px dashed currentColor; }
    [${TOOLBAR_ATTRIBUTE}] [data-junk-review][hidden] { display: none; }
    [${TOOLBAR_ATTRIBUTE}] [data-junk-status] { flex-basis: 100%; margin: 0; }
  `;
  document.documentElement.append(style);
}

function createToolbar(): HTMLElement {
  const toolbar = document.createElement("section");
  toolbar.setAttribute(TOOLBAR_ATTRIBUTE, "true");
  toolbar.setAttribute("aria-label", "milXdy junk crafting shortcuts");
  toolbar.innerHTML = `
    <button type="button" data-junk-action="crunch">Quick Crunch Junk</button>
    <button type="button" data-junk-action="tessy">Assemble Junk Tessys</button>
    <div data-junk-review role="group" aria-label="Review junk selection" hidden>
      <p data-junk-summary></p>
      <div><button type="button" data-junk-action="confirm">Place in craft slots</button> <button type="button" data-junk-action="cancel">Cancel</button></div>
    </div>
    <p data-junk-status role="status" aria-live="polite"></p>`;
  return toolbar;
}

function setText(element: Element | null, text: string): void {
  if (element && element.textContent !== text) element.textContent = text;
}

export class JunkQuickActions {
  private pending: { craft: Element; plan: Extract<QuickCraftPlan, { status: "ready" }> } | null = null;
  private watch: Watch | null = null;
  private readonly onClick = (event: MouseEvent) => this.handleClick(event);
  private readonly observers = new Map<Element, MutationObserver>();
  private readonly timers = new Map<Element, number>();
  private readonly lastRefresh = new WeakMap<Element, number>();

  constructor(private readonly deps: JunkQuickActionDeps) {}

  sync(): void {
    const enabled = this.deps.enabled();
    if (this.pending && !this.pending.craft.isConnected) this.pending = null;
    if (this.watch && !this.watch.craft.isConnected) this.stopWatch();
    for (const [craft, observer] of this.observers) {
      if (!enabled || !craft.isConnected) {
        observer.disconnect();
        this.observers.delete(craft);
        window.clearTimeout(this.timers.get(craft));
        this.timers.delete(craft);
      }
    }
    document.querySelectorAll(".crafting-module").forEach((craft) => {
      const toolbar = craft.querySelector<HTMLElement>(`:scope > [${TOOLBAR_ATTRIBUTE}]`);
      if (!enabled) {
        toolbar?.remove();
        return;
      }
      if (!toolbar) {
        ensureStyle();
        const created = createToolbar();
        created.addEventListener("click", this.onClick);
        craft.prepend(created);
      }
      if (!this.observers.has(craft)) {
        const observer = new MutationObserver(() => this.scheduleRefresh(craft));
        observer.observe(craft, { subtree: true, characterData: true, childList: true, attributeFilter: ["class", "aria-disabled", "aria-label"] });
        this.observers.set(craft, observer);
      }
      this.scheduleRefresh(craft);
    });
    if (!enabled) this.reset();
  }

  private scheduleRefresh(craft: Element): void {
    if (this.timers.has(craft)) return;
    const delay = REFRESH_MIN_GAP_MS - (Date.now() - (this.lastRefresh.get(craft) ?? 0));
    const refresh = () => {
      this.timers.delete(craft);
      if (!craft.isConnected || !this.deps.enabled()) return;
      this.lastRefresh.set(craft, Date.now());
      this.refreshButtons(craft);
    };
    if (delay <= 0) refresh();
    else this.timers.set(craft, this.deps.setTimer(refresh, delay));
  }

  dispose(): void {
    this.reset();
    this.observers.forEach(observer => observer.disconnect());
    this.observers.clear();
    this.timers.forEach(timer => window.clearTimeout(timer));
    this.timers.clear();
    document.querySelectorAll(`[${TOOLBAR_ATTRIBUTE}]`).forEach((toolbar) => toolbar.remove());
  }

  private reset(): void {
    this.pending = null;
    this.stopWatch();
  }

  private refreshButtons(craft: Element): void {
    const inventory = readInventory(craft, this.deps);
    const crunch = craft.querySelector<HTMLButtonElement>('[data-junk-action="crunch"]');
    const tessy = craft.querySelector<HTMLButtonElement>('[data-junk-action="tessy"]');
    const busy = this.pending !== null || this.watch !== null;
    const crunchPlan = planQuickCrunch(inventory);
    const tessyPlan = planJunkTessyAssembly(inventory);
    if (crunch && crunch.disabled !== (busy || crunchPlan.status !== "ready")) crunch.disabled = busy || crunchPlan.status !== "ready";
    if (tessy && tessy.disabled !== (busy || tessyPlan.status !== "ready")) tessy.disabled = busy || tessyPlan.status !== "ready";
    const crunchTitle = crunchPlan.status === "ready" ? "Review eligible junk before placing it" : crunchPlan.reason;
    const tessyTitle = tessyPlan.status === "ready" ? "Review junk cubes before placing them" : tessyPlan.reason;
    if (crunch && crunch.title !== crunchTitle) crunch.title = crunchTitle;
    if (tessy && tessy.title !== tessyTitle) tessy.title = tessyTitle;
  }

  private status(craft: Element, text: string, kind: "info" | "success" | "error" = "info"): void {
    const status = craft.querySelector<HTMLElement>("[data-junk-status]");
    if (!status) return;
    if (status.dataset.kind !== kind) status.dataset.kind = kind;
    setText(status, text);
  }

  private handleClick(event: MouseEvent): void {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-junk-action]") : null;
    const craft = button?.closest(".crafting-module");
    // Only deliberate user clicks may drive these actions; never page scripts.
    if (!button || !craft || !event.isTrusted || button.disabled || !this.deps.enabled()) return;
    const action = button.dataset.junkAction;
    if (action === "crunch" || action === "tessy") this.review(craft, action);
    if (action === "cancel") this.cancelReview(craft, "Cancelled. Nothing was placed.");
    if (action === "confirm") this.confirm(craft);
  }

  private review(craft: Element, action: "crunch" | "tessy"): void {
    const inventory = readInventory(craft, this.deps);
    if (inventory.length === 0 || inventory.some((item) => !item.type)) {
      this.status(craft, "Inventory could not be read reliably. Nothing was placed.", "error");
      return;
    }
    const plan = action === "crunch" ? planQuickCrunch(inventory) : planJunkTessyAssembly(inventory);
    const review = craft.querySelector<HTMLElement>("[data-junk-review]");
    if (plan.status !== "ready" || !review) {
      this.status(craft, describeQuickCraftPlan(plan), "error");
      return;
    }
    this.pending = { craft, plan };
    setText(review.querySelector("[data-junk-summary]"), describeQuickCraftPlan(plan));
    review.hidden = false;
    review.querySelector<HTMLButtonElement>('[data-junk-action="confirm"]')?.focus();
    this.refreshButtons(craft);
  }

  private cancelReview(craft: Element, message: string, kind: "info" | "error" = "info"): void {
    this.pending = null;
    const review = craft.querySelector<HTMLElement>("[data-junk-review]");
    if (review) review.hidden = true;
    this.status(craft, message, kind);
    this.refreshButtons(craft);
  }

  private confirm(craft: Element): void {
    const pending = this.pending;
    if (!pending || pending.craft !== craft) return;
    const inventory = readInventory(craft, this.deps);
    const store = this.deps.storeFor(...Array.from(craft.querySelectorAll(ITEM_SELECTOR)).slice(0, 1), craft);
    const updated = pending.plan.action === "crunch" ? planQuickCrunch(inventory) : planJunkTessyAssembly(inventory);
    if (inventory.some(item => !item.type) || JSON.stringify(updated) !== JSON.stringify(pending.plan)) {
      return this.cancelReview(craft, "Inventory changed. Review the selection again. Nothing was placed.", "error");
    }
    if (!store) return this.cancelReview(craft, "RemiliaNET's crafting state is unavailable. Nothing was placed.", "error");
    if (store.mode !== "assemble") return this.cancelReview(craft, "Switch RemiliaNET Craft to Assemble, then try again. Nothing was placed.", "error");
    const slotIds = Array.from(craft.querySelectorAll(SLOT_SELECTOR)).slice(0, 3).map((_, index) => `input${index + 1}`);
    const targets = stagingSlotsFor(slotIds, store.craftingSlots, pending.plan.inputs);
    if (!targets) return this.cancelReview(craft, "Clear RemiliaNET's crafting slots first. milXdy never replaces your selection.", "error");
    try {
      targets.forEach((slotId, index) => store.assignToSlot(slotId, pending.plan.inputs[index]));
    } catch {
      this.rollback(craft, targets, pending.plan.inputs);
      return this.cancelReview(craft, "RemiliaNET rejected the selection. Nothing was crafted.", "error");
    }
    this.pending = null;
    const review = craft.querySelector<HTMLElement>("[data-junk-review]");
    if (review) review.hidden = true;
    this.deps.setTimer(() => this.verifyStaging(craft, targets, pending.plan.inputs, inventoryCounts(inventory)), 50);
  }

  private verifyStaging(craft: Element, targets: string[], inputs: string[], before: Map<string, number>): void {
    const store = this.deps.storeFor(...Array.from(craft.querySelectorAll(ITEM_SELECTOR)).slice(0, 1), craft);
    if (!craft.isConnected || !store || !stagingConfirmed(store.craftingSlots, targets, inputs)) {
      this.rollback(craft, targets, inputs);
      this.status(craft, "RemiliaNET did not accept the selection. Nothing was crafted.", "error");
      this.refreshButtons(craft);
      return;
    }
    this.status(craft, "Placed in RemiliaNET's crafting slots. Review them and press RemiliaNET's Craft button, or clear the slots to cancel.");
    this.startWatch(craft, inputs, before);
  }

  private rollback(craft: Element, targets: string[], inputs: string[]): void {
    const store = this.deps.storeFor(...Array.from(craft.querySelectorAll(ITEM_SELECTOR)).slice(0, 1), craft);
    if (!store) return;
    targets.forEach((slotId, index) => {
      try {
        if (store.craftingSlots[slotId] === inputs[index]) store.removeFromSlot(slotId);
      } catch {
        // Leave the native slot as RemiliaNET rendered it; the user can clear it.
      }
    });
  }

  private startWatch(craft: Element, inputs: string[], before: Map<string, number>): void {
    this.stopWatch();
    const observer = new MutationObserver(() => this.checkWatch());
    observer.observe(craft, { attributes: true, childList: true, subtree: true, characterData: true });
    const timer = this.deps.setTimer(() => {
      if (this.watch?.observer !== observer) return;
      this.stopWatch();
      this.status(craft, "No confirmed craft result yet. Your selection stays in RemiliaNET's slots; press Craft or clear them.");
      this.refreshButtons(craft);
    }, WATCH_TIMEOUT_MS);
    this.watch = { craft, inputs, before, observer, timer };
    this.refreshButtons(craft);
  }

  private checkWatch(): void {
    const watch = this.watch;
    if (!watch) return;
    const outcome = craftOutcome(watch.before, inventoryCounts(readInventory(watch.craft, this.deps)), watch.inputs);
    if (outcome === "unchanged") return;
    this.stopWatch();
    if (outcome === "confirmed") this.status(watch.craft, "RemiliaNET confirmed the craft; its inventory now shows the items used.", "success");
    else this.status(watch.craft, "RemiliaNET's inventory changed unexpectedly. Check the native result; milXdy did not change any items.", "error");
    this.refreshButtons(watch.craft);
  }

  private stopWatch(): void {
    if (this.watch) window.clearTimeout(this.watch.timer);
    this.watch?.observer.disconnect();
    this.watch = null;
  }
}
