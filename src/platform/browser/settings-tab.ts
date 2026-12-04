/** Reuse the extension's full-page settings instead of spawning duplicate tabs. */
export async function openSettingsTab(options: { hash?: string; focus?: 'remilia-login' } = {}): Promise<void> {
  const base = chrome.runtime.getURL('popup.html');
  const url = new URL(base);
  if (options.hash) url.hash = options.hash;
  if (options.focus) url.searchParams.set('focus', options.focus);
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const existing = tabs.find(tab => typeof tab.id === 'number'
    && tab.url?.split(/[?#]/, 1)[0] === base);
  if (existing?.id !== undefined) {
    try {
      const tab = await chrome.tabs.update(existing.id, { url: url.toString(), active: true });
      if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
      return;
    } catch { /* The tab can close between query and activation. */ }
  }
  await chrome.tabs.create({ url: url.toString(), active: true });
}
