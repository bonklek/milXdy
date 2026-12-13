/** Each route owns existing DOM nodes. Shared editors keep their draft and bindings. */
export type Topic = { id: string; title: string; hint: string; parts: HTMLElement[] };

function topic(panel: HTMLElement, id: string, title: string, hint: string, selector: string): Topic {
  const parts = [...panel.querySelectorAll<HTMLElement>(selector)];
  return { id, title, hint, parts };
}

function feed(panel: HTMLElement): Topic[] {
  return [
    topic(panel, "media", "Videos & GIFs", "Autoplay and hidden posts", '[aria-label="Feed filters"]'),
    topic(panel, "maxxer", "Milady Maxxer", "Collections, account lists and post visibility", '[data-app-id="miladymaxxer"], [aria-label^="Milady Maxxer"], .resource-links'),
    topic(panel, "facelord", "Facelord Fixer", "Detection, treatment and exceptions", "#facelordSettings"),
    topic(panel, "unfollow", "Unfollow suggestions", "Suggestion hints and accounts to keep", "#unfollowSettings"),
    topic(panel, "discovery", "Discovery inserts", "Where suggestions come from and how often they appear", '[data-app-id="feedDiscovery"]'),
    topic(panel, "usage", "Usage monitor", "Time limits, reminders and breaks", '[data-app-id="usageMonitor"]'),
  ];
}

function appearance(panel: HTMLElement): Topic[] {
  const editor = (id: string, title: string, hint: string, selector: string) =>
    topic(panel, id, title, hint, selector + ", .appearance-commit-bar, .appearance-live-preview, .popup-commit");
  return [
    editor("themes", "Themes & presets", "Presets, saved themes, fonts and colors", '[aria-label="Visual presets"], .theme-toolbar, .theme-basics, .appearance-color-row'),
    editor("interface", "X interface & likes", "Like emoji, buttons and notifications", '[data-appearance-group="x-interface"]'),
    editor("media", "Avatars & media", "Photo shapes, image height and spacing", '[data-appearance-group="avatars-media"]'),
    editor("windows", "App windows", "Window style and shadows", '[data-appearance-group="app-chrome"]'),
    editor("export", "Share Kit images", "Post contents, colors and borders", '[data-appearance-group="export"]'),
    editor("remilia", "RemiliaNET styling", "Stats icons, badges and poke effects", '[data-appearance-group="reminet"], [aria-label="RemiStats appearance"]'),
    editor("maxxer", "Maxxer styling", "Intensity, shimmer and separators", '[data-appearance-group="maxxer"]'),
    topic(panel, "backup", "Import & export", "Theme codes, files and settings packs", ".appearance-sharing, .popup-transfer"),
  ];
}

function audio(panel: HTMLElement): Topic[] {
  const topics = [
    topic(panel, "playback", "Read aloud", "Playback buttons, speed, volume and auto-next", '[aria-label="Read aloud quick controls"]'),
    topic(panel, "voice", "Voice & highlighting", "TTS engine, voice selection and word timing", '[aria-label="Read aloud voice"]'),
    topic(panel, "content", "What to read", "Post text, links and images", '[aria-label="Read aloud content"]'),
    topic(panel, "player", "Player", "Position and controls", '[aria-label="Read aloud interface"]'),
    topic(panel, "shortcuts", "Keyboard shortcuts", "Playback and navigation keys", '[aria-label="Read aloud keyboard shortcuts"]'),
    topic(panel, "sounds", "Interface & X sounds", "Buttons, panels, posts and messages", '[aria-labelledby="interfaceSoundsTitle"], [aria-labelledby="xSoundsTitle"]'),
    topic(panel, "music", "Music recognition", "Automatic matches and volume", '#voiceSettings [data-app-id="music"]'),
  ];
  for (const card of panel.querySelectorAll<HTMLElement>("#appSoundGroups > [data-app-id]")) {
    const name = card.querySelector(".bundled-app-name")!.textContent;
    topics.push({ id: "sound-" + card.dataset.appId, title: name + " sounds",
      hint: card.dataset.appId === "reminetChat" ? "Messages, reactions and pentatonic tones" : "Sound effects and playback cues", parts: [card] });
  }
  return topics;
}

function remilia(panel: HTMLElement): Topic[] {
  return [
    topic(panel, "friends", "Friends & Besties", "Profile indicators, sidebar and friend discovery", "#friendSettings"),
    topic(panel, "chat", "Chat & muting", "Global chat and local mutes", '[data-app-id="reminetChat"]'),
    topic(panel, "pokes", "Pokes", "Poke placement and reactions to likes", '#pokeSettings, [aria-label="Remilia Chat"], [data-app-id="remistats"]'),
    topic(panel, "badges", "RemiStats badges", "Score badges and hover details", '[aria-label="RemiNet badges"]'),
    topic(panel, "banner", "Profile banner", "Banner art and trophy shelf", '[aria-label="Profile banner"]'),
    topic(panel, "beetle", "Beetle", "Panel, animation and results", '[aria-label="Beetol"], [data-app-id="beetol"]'),
    topic(panel, "links", "Remilia resources", "Community sites and project links", ".resource-links"),
  ];
}

function apps(panel: HTMLElement): Topic[] {
  const topics: Topic[] = [];
  for (const card of panel.querySelectorAll<HTMLElement>("#bundledAppsList > [data-app-id]")) {
    const title = card.querySelector(".bundled-app-name")!.textContent ?? "";
    const hint = card.querySelector(".bundled-app-settings > p")?.textContent ?? "";
    topics.push({ id: card.dataset.appId!, title, hint, parts: [card] });
  }
  topics.push(topic(panel, "install", "Install add-ons", "Local folders, ZIP files and rebuilding", ".addon-installation"));
  return topics;
}

export function topicsFor(panel: HTMLElement): Topic[] {
  switch (panel.dataset.panel) {
    case "feed": return feed(panel);
    case "visual": return appearance(panel);
    case "remilia": return remilia(panel);
    case "audio": return audio(panel);
    case "addons": return apps(panel);
    case "suite": return [
      topic(panel, "theme", "Menu theme", "Light, dark or match your system", '[aria-label="Popup appearance"]'),
      topic(panel, "performance", "Performance", "Responsiveness and app loading", '[aria-label="Global performance"]'),
      topic(panel, "setup", "Quick setup", "Starter settings, X and toolbar setup", "#onboardingStart"),
    ];
    case "support": return [
      topic(panel, "updates", "Updates", "Installed version and available downloads", "#updateStatus, #updateMessage"),
      topic(panel, "report", "Report a bug", "Prepare a report for X or GitHub", ".report-box"),
      topic(panel, "status", "Extension status", "Loaded features and runtime information", ".extension-status"),
      topic(panel, "diagnostics", "Diagnostics", "Performance measurements and troubleshooting", "#troubleshootingSettings"),
    ];
    default: return [];
  }
}
