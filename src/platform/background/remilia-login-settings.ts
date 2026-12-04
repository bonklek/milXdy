import { browserAction } from './browser-action';
import { openSettingsTab } from '../browser/settings-tab';

let opening: Promise<{ ok: true }> | null = null;
let lastOpenedAt = -Infinity;

/** Open the existing account UI; signing in still requires its own user action. */
export function openRemiliaLoginSettings(): Promise<{ ok: true }> {
  if (opening) return opening;
  if (Date.now() - lastOpenedAt < 1000) return Promise.resolve({ ok: true });
  opening = open().then(result => { lastOpenedAt = Date.now(); return result; }).finally(() => { opening = null; });
  return opening;
}

async function open(): Promise<{ ok: true }> {
  await chrome.storage.session.set({ 'milxdy.popup.focusRemiliaLogin': true });
  try {
    await browserAction.openPopup();
  } catch {
    await openSettingsTab({ focus: 'remilia-login' });
  }
  return { ok: true };
}
