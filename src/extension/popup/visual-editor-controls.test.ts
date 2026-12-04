import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_VISUAL_THEME, VISUAL_THEME_KEY } from '../../platform/visuals/reskin-profile';
import { saveVisualMaxxerEnabled } from './visual-editor-controls';

afterEach(() => vi.unstubAllGlobals());
it('saves the immediate Maxxer toggle without applying a draft profile, font or accent', async () => {
  const saved = { ...DEFAULT_VISUAL_THEME, profile: 'min', uiFont: 'menlo', interfaceAccentColor: '#663399' };
  const set = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('chrome', { storage: { local: { get: vi.fn().mockResolvedValue({ [VISUAL_THEME_KEY]: saved }), set } } });
  await saveVisualMaxxerEnabled(true);
  expect(set).toHaveBeenCalledExactlyOnceWith({ [VISUAL_THEME_KEY]: { ...saved, disableMaxxer: true } });
  expect(saved.disableMaxxer).toBe(DEFAULT_VISUAL_THEME.disableMaxxer);
});
