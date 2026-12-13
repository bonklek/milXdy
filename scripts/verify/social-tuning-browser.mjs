// Local-only regression checks. Provide playwright-core with installed Chromium and Firefox.
// Set PLAYWRIGHT_CORE to the absolute path of playwright-core/index.mjs when installed
// separately. CHROME_PATH optionally selects an existing Chromium executable.
// The host is synthetic and all page requests are fulfilled locally.
import assert from "node:assert/strict";
import { build } from "esbuild";
const { chromium, firefox } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core");

const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: [
    "platform/runtime/media-autoplay-guard", "apps/reminet-chat/draft-emoji", "apps/reminet-chat/chat-root-markup",
    "extension/frames/reminet-chat-emoji-site", "apps/reminet-chat/chat-mute", "apps/reminet-chat/chat-mute-panel", "extension/frames/reminet-chat-mute-site",
    "extension/frames/reminet-junk-quick-actions", "apps/feed-discovery/controller",
    "apps/remistats/profile-social-view", "apps/remistats/profile-besties-view",
  ].map(path => 'export * from "./src/' + path + '";').join("\n") },
  bundle: true, format: "iife", globalName: "reader", write: false,
});

async function prepare(page) {
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto("https://x.test/home");
  await page.evaluate(() => {
    const listeners = new Set(), data = {};
    const local = {
      get: async () => ({ ...data }),
      set: async values => {
        Object.assign(data, values);
        for (const [key, newValue] of Object.entries(values)) {
          for (const listener of listeners) listener({ [key]: { newValue } }, "local");
        }
      },
    };
    window.chrome ??= {};
    chrome.storage = { local, onChanged: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) } };
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
}

async function chat(page) {
  await page.evaluate(async () => {
    document.body.innerHTML = reader.chatRootMarkup("") +
      '<div class="global-chat-panel"><div class="message-list"><div class="message-row" data-author="test"></div></div>' +
      '<div class="chat-composer__row"><textarea class="chat-composer__input"></textarea></div></div>' +
      '<div id="private" class="message-row" data-author="test"></div>';
    window.sends = 0;
    document.addEventListener("submit", event => { event.preventDefault(); window.sends++; });
    reader.mountDraftEmoji(document.querySelector('[data-role="input"]'));
    window.unmount = [reader.installGlobalChatEmoji(), reader.installReminetSiteChatMute()];
    window.panel = reader.createChatMutePanel({
      storage: chrome.storage.local, onChange() { panel.sync(document.body); }, handleFor: row => row.handle, bodyFor: () => "",
    });
    chrome.storage.onChanged.addListener(changes => panel.applyStorageChanges(changes));
    panel.install(document.body);
    await panel.load();
    panel.handleAction({ dataset: { chatMuteAction: "toggle-enabled" } });
    panel.handleAction({ dataset: { chatMuteAction: "mute-user", handle: "test" } });
  });
  assert.equal(await page.locator('.milxdy-chat-rail [data-role="mute"]').count(), 1);
  for (const [index, selector] of ['[data-role="input"]', "textarea"].entries()) {
    const field = page.locator(selector);
    await field.fill("abcde");
    await field.evaluate(el => el.setSelectionRange(1, 4));
    const select = page.getByRole("combobox", { name: "Insert emoji into draft" }).nth(index);
    await select.selectOption("😹");
    assert.equal(await field.inputValue(), "a😹e");
    await select.selectOption("👍");
    assert.equal(await field.inputValue(), "a😹👍e");
    assert.equal(await field.evaluate(el => el.selectionStart), 5);
  }
  assert.equal(await page.evaluate(() => window.sends), 0);
  await page.waitForSelector(".global-chat-panel [data-milxdy-chat-muted]", { state: "attached" });
  assert.equal(await page.locator("#private[data-milxdy-chat-muted]").count(), 0);
  await page.locator('[data-role="mute"]').click();
  const keyword = page.getByLabel("Keyword to hide");
  await keyword.fill("partially entered");
  await page.locator("#milxdy-reminet-chat-mute-status button").click();
  assert.equal(await keyword.inputValue(), "partially entered");
  assert.equal(await page.evaluate(() => panel.preferences.paused), true);
  await page.evaluate(() => {
    const row = document.querySelector(".chat-composer__row");
    row.replaceWith(row.cloneNode(true));
  });
  assert.equal(await page.locator(".global-chat-panel select").count(), 1);
  await page.evaluate(() => { document.querySelector(".global-chat-panel").remove(); });
  assert.equal(await page.locator("select").count(), 1);
  await page.evaluate(() => unmount.forEach(fn => fn()));
}

async function playback(page) {
  await page.evaluate(async () => {
    document.body.innerHTML = '<div data-testid="videoPlayer"><button>Play</button><video muted loop></video></div>';
    window.disposeGuard = await reader.setupMediaAutoplayGuard();
    const video = document.querySelector("video");
    document.querySelector("button").onclick = () => video.paused ? video.play().catch(() => {}) : video.pause();
    window.attempt = () => {
      const canvas = document.createElement("canvas");
      video.srcObject = canvas.captureStream(10);
      canvas.getContext("2d").fillRect(0, 0, 8, 8);
      video.play().catch(() => {});
    };
    window.plays = 0;
    video.addEventListener("play", () => window.plays++);
    attempt();
  });
  await page.waitForFunction(() => plays > 0 && document.querySelector("video").paused);
  for (const paused of [false, true, false]) {
    await page.evaluate(() => { window.plays = 0; });
    await page.getByText("Play", { exact: true }).click();
    await page.waitForFunction(value => (value || plays > 0) && document.querySelector("video").paused === value, paused);
  }
  for (const path of ["/profile", "/search", "/profile/status/1", "/home"]) {
    await page.evaluate(url => { document.querySelector("video").pause(); history.pushState({}, "", url); window.plays = 0; attempt(); }, path);
    await page.waitForFunction(() => plays > 0 && document.querySelector("video").paused);
  }
  await page.evaluate(() => { disposeGuard(); document.querySelector("video").srcObject = null; });
}

async function profileAndFeed(page) {
  for (const width of [320, 1100]) {
    await page.setViewportSize({ width, height: 650 });
    await page.emulateMedia({ colorScheme: width === 320 ? "dark" : "light" });
    const results = await page.evaluate(() => {
      document.body.innerHTML = '<div data-testid="sidebarColumn"><aside>Native</aside></div>' +
        '<div data-testid="cellInnerDiv"><article data-testid="tweet">Post</article></div>';
      const slot = reader.sidebarPlacement(), module = document.createElement("section");
      slot.parent.insertBefore(module, slot.before);
      reader.renderBestiesModule(module, { state: "ready", besties: [
        { remiliaUsername: "example", xHandle: "example", displayName: "Example", avatarUrl: "" },
      ] }, "https://x.com");
      const chip = document.createElement("div");
      reader.renderFriendChip(chip, { state: "self", remiliaUsername: "example" });
      const item = { id: "wiki:sample", sourceId: "wiki", sourceLabel: "Wiki", title: "Example", body: "Sample", freshAt: 1, expiresAt: 2e6 };
      const controller = reader.createDiscoveryController({
        settings: { enabled: true, cadence: 50, sources: { wiki: true } },
        history: { cadence: { sinceLast: 0, nextGap: 1, lastInsertAt: 0 }, shown: [], dismissed: [] },
        cache: { warm() {}, pick: () => item }, now: () => 1e6, pathname: () => location.pathname,
        hideSource() {}, saveHistory() {},
      });
      const article = document.querySelector("article");
      const surface = { kind: "tweet", element: article, statusUrl: "https://x.com/sample/status/1" };
      controller.handleSurface(surface);
      controller.handleSurface(surface);
      const cards = document.querySelectorAll("[data-milxdy-discovery]");
      const fits = document.documentElement.scrollWidth <= innerWidth;
      history.pushState({}, "", "/search");
      controller.handleSurface(surface);
      history.pushState({}, "", "/home");
      return [module.querySelector("a")?.href, chip.textContent, cards.length, fits, article.textContent,
        document.querySelectorAll("[data-milxdy-discovery]").length];
    });
    assert.deepEqual(results, ["https://x.com/example", "Your RemiNet profile", 1, true, "Post", 0]);
  }
}

async function likePresets(page) {
  await page.addStyleTag({ path: "src/platform/visuals/reskin.css" });
  await page.evaluate(() => {
    document.body.innerHTML = '<article><button data-testid="like"><svg width="24" height="24"><circle r="4"/></svg></button></article>';
    const button = document.querySelector("button");
    window.actions = 0;
    button.addEventListener("click", () => {
      window.actions++;
      button.dataset.testid = button.dataset.testid === "like" ? "unlike" : "like";
    });
  });
  for (const preset of ["joycat", "thumbs-up", "heart-eyes", "star-eyes", "hamburger", "tearing-up", "salute"]) {
    await page.evaluate(style => { document.documentElement.dataset.milxdyVisualLikeStyle = style; }, preset);
    await page.mouse.move(300, 250);
    await page.waitForFunction(() => getComputedStyle(document.querySelector("svg")).opacity === "0.55");
    assert.match(await page.locator("svg").evaluate(el => getComputedStyle(el).backgroundImage), /data:image/);
    await page.locator('[data-testid="like"]').click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector("svg")).opacity === "1");
    await page.locator('[data-testid="unlike"]').click();
  }
  assert.equal(await page.evaluate(() => window.actions), 14);
  await page.evaluate(() => { document.documentElement.dataset.milxdyVisualLikeStyle = "default"; });
  assert.equal(await page.locator("svg").evaluate(el => getComputedStyle(el).backgroundImage), "none");
}

async function craft(page) {
  await page.evaluate(() => {
    window.slots = {};
    window.quick = new reader.JunkQuickActions({
      enabled: () => true, itemTypeFor: element => element.dataset.type, itemCountFor: element => Number(element.textContent),
      storeFor: () => ({ mode: "assemble", craftingSlots: slots, assignToSlot: (id, type) => slots[id] = type,
        removeFromSlot: id => delete slots[id] }), setTimer: (fn, ms) => setTimeout(fn, ms),
    });
  });
  for (const [action, input, output, count] of [["crunch", "bottle_cap", "junk_cube_t1", 2], ["tessy", "junk_cube_t1", "junk_cube_t2", 3]]) {
    await page.evaluate(([type, result]) => {
      window.slots = {};
      document.body.innerHTML = '<div class="crafting-module">' + '<div class="crafting-module__input-slot"></div>'.repeat(3) +
        '<div class="crafting-module__beetle-item" id="in">4</div><div class="crafting-module__beetle-item" id="out">1</div></div>';
      document.querySelector("#in").dataset.type = type;
      document.querySelector("#out").dataset.type = result;
      quick.sync();
    }, [input, output]);
    const click = name => page.locator('[data-junk-action="' + name + '"]').click();
    await click(action);
    await click("cancel");
    assert.deepEqual(await page.evaluate(() => slots), {});
    await click(action);
    await page.evaluate(() => document.querySelector("#in").classList.add("locked"));
    await click("confirm");
    assert.deepEqual(await page.evaluate(() => slots), {});
    await page.evaluate(() => document.querySelector("#in").classList.remove("locked"));
    await page.waitForSelector('[data-junk-action="' + action + '"]:enabled');
    await click(action);
    await click("confirm");
    await page.waitForFunction(() => document.querySelector("[data-junk-status]").textContent.includes("Placed in"));
    assert.deepEqual(await page.evaluate(() => Object.values(slots)), Array(count).fill(input));
    await page.evaluate(n => {
      document.querySelector("#in").textContent = String(4 - n);
      document.querySelector("#out").textContent = "2";
    }, count);
    await page.waitForSelector('[data-junk-status][data-kind="success"]');
  }
  await page.evaluate(() => quick.dispose());
}

for (const engine of [chromium, firefox]) {
  const browser = await engine.launch({ headless: true, executablePath: engine === chromium ? process.env.CHROME_PATH : undefined });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await prepare(page);
    for (const check of [chat, playback, profileAndFeed, craft, likePresets]) {
      await check(page);
      assert.deepEqual(errors, []);
      console.log(engine.name(), check.name, "passed");
    }
  } finally { await browser.close(); }
}
