/** Detect rendered navigation text rather than depending on X's label markup or language. */
export function homeLinkHasVisibleNavigationLabels(homeLink: HTMLAnchorElement): boolean {
  const header = homeLink.closest<HTMLElement>('header[role="banner"]');
  if (!header) return false;
  const controls = header.querySelectorAll<HTMLElement>('nav a, nav [role="button"], [data-testid^="AppTabBar_"]');
  for (const control of controls) {
    const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      if (!text.textContent?.trim() || text.parentElement?.closest('svg, [aria-hidden="true"], [data-testid="icon"]')) continue;
      const parent = text.parentElement;
      if (!parent) continue;
      const style = getComputedStyle(parent);
      if (style.visibility !== 'visible') continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      // A label is visible only if its painted text has space; hidden spans,
      // collapsed ancestors and icon-only rails must retain the square mark.
      const rect = range.getBoundingClientRect();
      if (rect.width <= 20 || rect.height <= 8) continue;
      let visible = true;
      for (let node: HTMLElement | null = parent; node && node !== header; node = node.parentElement) {
        const computed = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        if (computed.display === 'none' || computed.opacity === '0') { visible = false; break; }
        // X positions its sidebar inside a zero-height wrapper with visible
        // overflow. An empty ancestor box does not hide its painted children.
        if (computed.display === 'contents') continue;
        if ((box.width <= 1 && computed.overflowX !== 'visible') || (box.height <= 1 && computed.overflowY !== 'visible')) { visible = false; break; }
        if (/(hidden|clip)/.test(computed.overflowX) && (rect.right <= box.left || rect.left >= box.right)) { visible = false; break; }
      }
      if (visible) return true;
    }
  }
  return false;
}
