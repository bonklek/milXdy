import { topicsFor, type Topic } from "./settings-topics";

function splitMaxxerControls(): void {
  const card = document.querySelector<HTMLElement>('#feedSettings [data-app-id="miladymaxxer"]');
  if (!card) return;
  for (const prefix of ["facelord", "unfollow"]) {
    const labels = card.querySelectorAll(`[data-bundled-setting^="miladymaxxer.${prefix}"]`);
    if (!labels.length) continue;
    const group = document.createElement("section");
    group.id = prefix + "Settings";
    group.className = "setting-group bundled-app-settings";
    for (const input of labels) group.append(input.closest("label")!);
    card.after(group);
  }
  // All Maxxer controls share one write queue and its error message.
  const names: Record<string, string> = {
    facelordMode: "Treatment", facelordAutoDetect: "Detect full names",
    facelordIncludeSelf: "Include my posts", facelordHandles: "Always apply to",
    facelordAllowHandles: "Never apply to", unfollowSuggestions: "Show hints",
    unfollowKeepHandles: "Never suggest",
  };
  for (const [id, name] of Object.entries(names)) {
    const control = document.querySelector(`[data-bundled-setting="miladymaxxer.${id}"]`);
    const label = control?.closest("label")?.querySelector("strong");
    if (label) label.textContent = name;
  }
  const status = card.querySelector<HTMLElement>(".message");
  if (status) { status.dataset.topics = "maxxer facelord unfollow"; card.after(status); }
}

function preparePopupAppearance(): void {
  const panel = document.querySelector('.panel[data-panel="visual"]')!;
  const presets = panel.querySelector('[aria-label="Visual presets"]')!;
  const commit = document.createElement("div");
  commit.className = "popup-commit setting-group";
  commit.append(presets.querySelector(".inline-actions")!, document.getElementById("visualMessage")!);
  presets.after(commit);
  const transfer = document.createElement("section");
  transfer.className = "popup-transfer setting-group";
  const stats = panel.querySelector('[aria-label="RemiStats appearance"]')!;
  transfer.append(stats.querySelector(".inline-actions")!, ...stats.querySelectorAll('input[type="file"]'));
  panel.append(transfer);
}

export function groupAppSettings(): void {
  const destinations: Record<string, string[]> = {
    feedSettings: ["miladymaxxer", "feedDiscovery", "usageMonitor"],
    socialSettings: ["remistats", "reminetChat", "beetol"],
    voiceSettings: ["music"],
  };
  for (const [destination, ids] of Object.entries(destinations)) {
    for (const id of ids) {
      const card = document.querySelector(`#bundledAppsList > [data-app-id="${id}"]`);
      if (card) document.getElementById(destination)?.append(card);
    }
  }
  splitMaxxerControls();
  if (document.documentElement.dataset.settingsView === "popup") preparePopupAppearance();
  setupSettingsNavigation();
}

function makeTopicButton(topic: Topic, key: string, navigate: Navigate): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.topic = topic.id;
  const name = document.createElement("strong");
  name.textContent = topic.title;
  const hint = document.createElement("small");
  hint.textContent = topic.hint;
  button.append(name, hint);
  button.addEventListener("click", () => navigate(key + "/" + topic.id));
  return button;
}

type Navigate = (path: string) => void;

function createCategory(tab: HTMLButtonElement, navigate: Navigate) {
  const key = tab.dataset.panel!;
  const panel = document.querySelector<HTMLElement>(`.panel[data-panel="${key}"]`)!;
  const title = tab.querySelector("span")!.firstChild!.textContent!;
  const heading = document.createElement("h2");
  heading.className = "category-title";
  heading.tabIndex = -1;
  heading.id = "heading-" + key;
  panel.id = "settings-" + key;
  panel.setAttribute("aria-labelledby", heading.id);
  tab.setAttribute("aria-controls", panel.id);
  tab.addEventListener("click", () => navigate(key));
  const breadcrumb = document.createElement("button");
  breadcrumb.type = "button";
  breadcrumb.className = "topic-parent";
  breadcrumb.textContent = title;
  breadcrumb.addEventListener("click", () => document.getElementById("settingsBack")!.click());
  const list = document.createElement("div");
  list.className = "topic-list";
  const topics = topicsFor(panel).filter(topic => topic.parts.length);
  for (const topic of topics) {
    const button = makeTopicButton(topic, key, navigate);
    list.append(button);
    for (const part of topic.parts) {
      part.dataset.topicLabel ??= topic.title;
      if (part instanceof HTMLDetailsElement) {
        part.open = true;
        part.classList.add("topic-disclosure");
      }
      // Include shared ancestors such as the theme workspace in each relevant page.
      for (let node: HTMLElement | null = part; node && node !== panel; node = node.parentElement) {
        node.dataset.topics = [node.dataset.topics, topic.id].filter(Boolean).join(" ");
      }
    }
  }
  heading.textContent = title;
  panel.prepend(breadcrumb, heading, list);
  return { key, title, tab, panel, heading, list, topics };
}

type Category = ReturnType<typeof createCategory>;

function renderPage(page: Category, topic: Topic | undefined): void {
  page.list.hidden = Boolean(topic);
  page.heading.textContent = topic?.title ?? page.title;
  page.panel.classList.toggle("topic-index", !topic);
  for (const part of page.panel.querySelectorAll<HTMLElement>("[data-topics]")) {
    part.classList.toggle("topic-away", !topic || !part.dataset.topics!.split(" ").includes(topic.id));
  }
  if (topic) {
    for (const part of topic.parts) if (part instanceof HTMLDetailsElement) part.open = true;
  }
}

function initialRoute(): string {
  const hash = location.hash.slice(1);
  const focus = new URLSearchParams(location.search).get("focus");
  if ((!hash || hash === "addons") && (focus === "folder" || focus === "rebuild")) return "addons/install";
  if (hash === "wiki") return "addons/wiki";
  if (hash === "remistats") return "remilia/badges";
  return hash;
}

function setupSettingsNavigation(): void {
  const back = document.getElementById("settingsBack")!;
  const nav = document.querySelector<HTMLElement>(".settings-nav")!;
  const compact = matchMedia("(max-width: 899px)");
  const version = chrome.runtime.getManifest().version;
  document.getElementById("settingsVersion")!.textContent = "milXdy " + version;
  const pages = Array.from(document.querySelectorAll<HTMLButtonElement>(".category[data-panel]"), tab => createCategory(tab, navigate));
  let current: Category;
  let topic: Topic | undefined;

  function display(path: string, focus = false): void {
    const [key, id] = path.split("/");
    const small = document.documentElement.dataset.settingsView === "popup" || compact.matches;
    current = pages.find(page => page.key === key) ?? pages[0];
    topic = current.topics.find(entry => entry.id === id && !current.list.querySelector<HTMLButtonElement>(`[data-topic="${id}"]`)?.hidden);
    const menu = small && !path;
    nav.dataset.mode = !small ? "sidebar" : menu ? "menu" : "detail";
    back.hidden = menu || !small;
    back.lastChild!.textContent = topic ? current.title : "All settings";
    for (const page of pages) {
      const selected = page === current && !menu;
      page.panel.classList.toggle("is-active", selected);
      page.tab.classList.toggle("is-active", selected);
      if (selected) page.tab.setAttribute("aria-current", "page");
      else page.tab.removeAttribute("aria-current");
    }
    renderPage(current, topic);
    if (focus) {
      document.body.scrollTop = 0;
      window.scrollTo(0, 0);
      if (!menu) current.heading.focus({ preventScroll: true });
    }
  }
  function navigate(path: string): void {
    const url = new URL(location.href);
    url.hash = path;
    if (["folder", "rebuild"].includes(url.searchParams.get("focus") ?? "")) url.searchParams.delete("focus");
    if (document.documentElement.dataset.settingsView === "tab" && url.href !== location.href) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
    display(path, true);
  }
  back.addEventListener("click", () => {
    const target = topic ? current.list.querySelector<HTMLButtonElement>(`[data-topic="${topic.id}"]`) : current.tab;
    navigate(topic ? current.key : "");
    target?.focus();
  });
  const restore = () => display(initialRoute());
  window.addEventListener("hashchange", restore);
  compact.addEventListener("change", restore);
  const onboarding = document.getElementById("onboardingStart")!;
  const setup = document.querySelector<HTMLButtonElement>('[data-topic="setup"]')!;
  const syncSetup = () => {
    setup.hidden = onboarding.hidden;
    if (setup.hidden && current?.key === "suite" && topic?.id === "setup") navigate("suite");
  };
  new MutationObserver(syncSetup).observe(onboarding, { attributes: true, attributeFilter: ["hidden"] });
  syncSetup();
  restore();
}
