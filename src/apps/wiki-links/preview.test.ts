import { afterEach, expect, it, vi } from "vitest";
import { getPreview } from "./preview";
import { findWikiMatches } from "./matcher";

afterEach(() => vi.unstubAllGlobals());
function setup(page: object) {
  const set = vi.fn(async () => {});
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set } } });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ query: { pages: { 1: page } } }))));
  return { set };
}
it('loads and caches the real article extract and thumbnail', async () => {
  const { set } = setup({ title: 'Example', extract: 'An article summary.', thumbnail: { source: 'https://wiki.remilia.org/images/example.png' }, fullurl: 'https://wiki.remilia.org/Example' });
  const data = await getPreview('Example', 'https://wiki.remilia.org/Example');
  expect(data.extract).toBe('An article summary.');
  expect(data.thumbnail).toContain('/images/example.png');
  expect(set).toHaveBeenCalledOnce();
});
it('does not cache an empty missing article as a useful preview', async () => {
  const { set } = setup({ title: 'Deleted', missing: '' });
  expect((await getPreview('Deleted', 'https://wiki.remilia.org/Deleted')).extract).toContain('no longer available');
  expect(set).not.toHaveBeenCalled();
});
it('does not link the programming language to the Remilio background', () => {
  expect(findWikiMatches('Written in Rust, Ginux has its own memory management', 20).some(item => item.label === 'Rust')).toBe(false);
  expect(findWikiMatches('My Remilio has the Rust background trait', 20).find(item => item.label === 'Rust')?.url).toBe('https://wiki.remilia.org/Rust_(Remilio_background)');
});
