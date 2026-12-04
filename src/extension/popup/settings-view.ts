import { setupAppearancePage } from './settings-appearance-view';
import { openSettingsTab } from '../../platform/browser/settings-tab';

/** The same settings document supports the toolbar popup and a normal tab. */
export async function setupSettingsView(): Promise<void> {
  const current = await chrome.tabs.getCurrent().catch(() => undefined);
  document.documentElement.dataset.settingsView = current?.id !== undefined ? 'tab' : 'popup';
  if (current?.id !== undefined) {
    setupAppearancePage();
    const title = document.createElement('div');
    title.className = 'settings-page-heading';
    title.innerHTML = '<h1>Settings</h1><p>Make milXdy your own.</p>';
    document.querySelector('.topbar-brand')?.append(title);
  }
  const button = document.getElementById('settingsOpenTab') as HTMLButtonElement | null;
  if (!button) return;
  button.hidden = current?.id !== undefined;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await openSettingsTab({ hash: location.hash, focus: new URL(location.href).searchParams.get('focus') === 'remilia-login' ? 'remilia-login' : undefined });
      window.close();
    } finally { button.disabled = false; }
  });
}
