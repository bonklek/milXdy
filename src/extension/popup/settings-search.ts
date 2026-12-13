/** One shared search indexes existing controls; results navigate to their original page. */
export function setupTabSearch(): void {
  const row = document.getElementById("tabSearchRow");
  const input = document.getElementById("tabSearchInput") as HTMLInputElement | null;
  const close = document.getElementById("tabSearchClose");
  const toggle = document.getElementById("settingsSearchToggle");
  const results = document.getElementById("settingsSearchResults");
  const empty = document.getElementById("tabSearchEmpty");
  if (!row || !input || !close || !toggle || !results || !empty) return;
  const normalize = (text: string) => text.toLocaleLowerCase().replace(/\s+/g, " ").trim();
  const dismiss = () => {
    row.hidden = true; input.value = ""; results.replaceChildren(); results.hidden = true; empty.hidden = true;
    toggle.hidden = false; toggle.setAttribute("aria-expanded", "false");
  };
  const search = () => {
    results.replaceChildren();
    const terms = normalize(input.value).split(" ").filter(Boolean);
    results.hidden = !terms.length; empty.hidden = true;
    if (!terms.length) return;
    const matches: { button: HTMLButtonElement; priority: number }[] = [];
    for (const panel of document.querySelectorAll<HTMLElement>(".panel[data-panel]")) {
      const tab = document.querySelector<HTMLButtonElement>(`.tab[data-panel="${panel.dataset.panel}"]`);
      const page = tab?.querySelector("span")?.firstChild?.textContent ?? "Settings";
      for (const item of panel.querySelectorAll<HTMLElement>(".setting, .field, .status-summary-item, .visual-preset-grid button, .segmented-control button, button, a")) {
        if (item.closest("[data-profile-unavailable], .topic-list, .topic-parent, #onboardingStart[hidden]")) continue;
        const part = item.closest<HTMLElement>("[data-topic-label]");
        const topic = part?.dataset.topics?.split(" ")[0];
        const target = panel.querySelector<HTMLButtonElement>(`[data-topic="${topic}"]`);
        if (!target || target.hidden) continue;
        const container = item.closest(".setting, .field");
        if (container && container !== item) continue;
        const title = item.querySelector("strong")?.textContent?.trim()
          || item.querySelector(":scope > span, :scope > label")?.firstChild?.textContent?.trim()
          || item.getAttribute("aria-label") || item.textContent?.trim() || "Setting";
        const section = part?.dataset.topicLabel ?? "";
        const controlLabels = [...(item.closest(".sound-volume-row") ?? item).querySelectorAll("[aria-label]")]
          .map(control => control.getAttribute("aria-label")).join(" ");
        const haystack = normalize(`${page} ${section} ${controlLabels} ${item.textContent} ${item.getAttribute("aria-label") ?? ""}`);
        if (!terms.every(term => haystack.includes(term))) continue;
        const button = document.createElement("button"); button.type = "button"; button.className = "settings-search-result";
        const name = document.createElement("span"); name.textContent = title;
        const label = document.createElement("small"); label.textContent = [page, section].filter(Boolean).join(" · ");
        button.append(name, label);
        button.addEventListener("click", () => {
          dismiss(); target.click();
          revealSetting(panel, item);
        });
        const priority = normalize(title) === terms.join(" ") ? -1 : terms.every(term => normalize(title).includes(term)) ? 0 : 1;
        matches.push({ button, priority });
      }
    }
    matches.sort((a, b) => a.priority - b.priority);
    results.append(...matches.map(match => match.button));
    results.scrollTop = 0;
    empty.hidden = results.childElementCount > 0;
  };
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && !row.hidden) {
      event.preventDefault(); dismiss(); toggle.focus();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (row.hidden) toggle.click();
      input.focus();
    }
  });
  document.querySelectorAll(".category, #settingsBack, [data-topic]").forEach(button => button.addEventListener("click", dismiss));
  toggle.addEventListener("click", () => {
    if (!row.hidden) dismiss();
    else { toggle.hidden = true; row.hidden = false; toggle.setAttribute("aria-expanded", "true"); input.focus(); search(); }
  });
  input.addEventListener("input", search);
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); dismiss(); toggle.focus(); }
    else if (event.key === "Enter") results.querySelector<HTMLButtonElement>("button")?.click();
  });
  close.addEventListener("click", () => { dismiss(); toggle.focus(); });
}

function revealSetting(panel: HTMLElement, item: HTMLElement): void {
  for (const details of panel.querySelectorAll<HTMLDetailsElement>("details")) {
    if (details.contains(item)) details.open = true;
  }
  // Navigate to a disabled group's parent without enabling anything.
  const hiddenGroup = item.closest<HTMLElement>(".sound-children[hidden], [data-setting-parent][hidden]");
  const parent = hiddenGroup && document.querySelector<HTMLElement>(`[data-control="${hiddenGroup.dataset.soundParent ?? hiddenGroup.dataset.settingParent}"]`);
  const target = parent?.closest<HTMLElement>(".sound-volume-row, .setting") ?? item;
  document.querySelector(".settings-search-target")?.classList.remove("settings-search-target");
  target.classList.add("settings-search-target");
  target.scrollIntoView({ block: "center" });
  const control = target.matches("button, a") ? target : target.querySelector<HTMLElement>(
    'button, input:not([type="hidden"]), textarea, select, a, [tabindex]'
  );
  if (control && !control.closest("[inert], [hidden]")) control.focus({ preventScroll: true });
  window.setTimeout(() => target.classList.remove("settings-search-target"), 1800);
}
