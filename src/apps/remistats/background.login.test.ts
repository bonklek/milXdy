import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import registry from '../../platform/app-sdk/first-party-apps.json';
const mocks = vi.hoisted(() => ({ register: vi.fn(), popup: vi.fn(), tab: vi.fn(), session: vi.fn(), auth: vi.fn() }));
vi.mock('../../platform/background/router', () => ({ registerBackgroundMessageHandlers: mocks.register }));
vi.mock('../../platform/background/remilia-api-registration', () => ({ remiliaApiClient: {} }));
vi.mock('../../platform/auth/remilia-auth', () => ({ getRemiliaAuthStatus: mocks.auth }));
const sender = { id: 'extension-id', frameId: 0, url: 'https://x.com/home', tab: { id: 7, url: 'https://x.com/home' } };
const handler = () => mocks.register.mock.calls.flatMap(call => call[0]).find(item => item.type === 'remistats:openLogin');
afterEach(() => vi.unstubAllGlobals());
beforeEach(async () => {
  vi.resetModules(); vi.clearAllMocks();
  mocks.popup.mockResolvedValue(undefined); mocks.tab.mockResolvedValue({}); mocks.session.mockResolvedValue(undefined);
  vi.stubGlobal('chrome', { runtime: { id: 'extension-id', getURL: (path: string) => `chrome-extension://extension-id/${path}` }, action: { openPopup: mocks.popup }, tabs: { create: mocks.tab, query: vi.fn().mockResolvedValue([]) }, storage: { onChanged: { addListener: vi.fn() }, session: { set: mocks.session } } });
  await import('./background');
});
describe('poke sign-in settings shortcut', () => {
  it('opens the toolbar popup and focuses its existing sign-in section without starting authentication', async () => {
    expect(registry.find(app => app.id === 'remistats')?.background?.messageTypes).toContain('remistats:openLogin');
    expect(handler().matches({ type: 'remistats:openLogin' })).toBe(true);
    expect(await handler().handle({ type: 'remistats:openLogin' }, sender)).toEqual({ ok: true });
    expect(mocks.session).toHaveBeenCalledExactlyOnceWith({ 'milxdy.popup.focusRemiliaLogin': true });
    expect(mocks.popup).toHaveBeenCalledOnce();
    expect(mocks.tab).not.toHaveBeenCalled(); expect(mocks.auth).not.toHaveBeenCalled();
  });
  it('falls back to the same account settings in a tab when toolbar popups are unavailable', async () => {
    mocks.popup.mockRejectedValue(new Error('Unavailable'));
    expect(await handler().handle({ type: 'remistats:openLogin' }, sender)).toEqual({ ok: true });
    expect(mocks.tab).toHaveBeenCalledExactlyOnceWith({ url: 'chrome-extension://extension-id/popup.html?focus=remilia-login', active: true });
  });
  it('coalesces concurrent and rapid repeat clicks instead of spawning fallback tabs', async () => {
    mocks.popup.mockRejectedValue(new Error('Unavailable'));
    await Promise.all(Array.from({ length: 10 }, () => handler().handle({ type: 'remistats:openLogin' }, sender)));
    await handler().handle({ type: 'remistats:openLogin' }, sender);
    expect(mocks.popup).toHaveBeenCalledOnce(); expect(mocks.tab).toHaveBeenCalledOnce();
  });
  it('rejects extra fields, foreign origins, other extensions, and subframes', async () => {
    expect(handler().matches({ type: 'remistats:openLogin', url: 'https://example.invalid' })).toBe(false);
    for (const rejected of [{ ...sender, id: 'other-extension' }, { ...sender, frameId: 1 }, { ...sender, url: 'https://example.invalid' }]) {
      expect(await handler().handle({ type: 'remistats:openLogin' }, rejected)).toMatchObject({ ok: false });
    }
    expect(mocks.popup).not.toHaveBeenCalled(); expect(mocks.session).not.toHaveBeenCalled(); expect(mocks.tab).not.toHaveBeenCalled();
  });
});
