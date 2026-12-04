import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSettingsTab } from './settings-tab';
afterEach(() => vi.unstubAllGlobals());
function browser(existing: unknown[] = []) {
  const create = vi.fn().mockResolvedValue({ id: 2 });
  const update = vi.fn().mockResolvedValue({ id: 1, windowId: 7 });
  const focus = vi.fn().mockResolvedValue({});
  vi.stubGlobal('chrome', { runtime: { getURL: (path: string) => `chrome-extension://fixture/${path}` }, tabs: { query: vi.fn().mockResolvedValue(existing), update, create }, windows: { update: focus } });
  return { create, update, focus };
}
describe('full-page settings tabs', () => {
  it('opens the selected section in a normal tab', async () => {
    const b = browser(); await openSettingsTab({ hash: '#audio' });
    expect(b.create).toHaveBeenCalledExactlyOnceWith({ url: 'chrome-extension://fixture/popup.html#audio', active: true });
  });
  it('reuses and focuses an existing settings tab for sign-in', async () => {
    const b = browser([{ id: 1, url: 'chrome-extension://fixture/popup.html#audio' }]); await openSettingsTab({ focus: 'remilia-login' });
    expect(b.update).toHaveBeenCalledExactlyOnceWith(1, { url: 'chrome-extension://fixture/popup.html?focus=remilia-login', active: true });
    expect(b.focus).toHaveBeenCalledExactlyOnceWith(7, { focused: true });
    expect(b.create).not.toHaveBeenCalled();
  });
  it('recovers when a tab closes during activation', async () => {
    const b = browser([{ id: 1, url: 'chrome-extension://fixture/popup.html' }]); b.update.mockRejectedValue(new Error('Closed'));
    await openSettingsTab(); expect(b.create).toHaveBeenCalledOnce();
  });
});
