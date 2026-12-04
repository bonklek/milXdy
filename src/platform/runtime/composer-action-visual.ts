/** Monochrome toolbar glyphs inherit the same color as native composer actions. */
export function setComposerActionIcon(button: HTMLButtonElement, assetUrl: string): void {
  let icon = button.querySelector<HTMLElement>(':scope > .milxdy-composer-action-icon');
  if (!icon) {
    icon = document.createElement('span');
    icon.className = 'milxdy-composer-action-icon';
    icon.setAttribute('aria-hidden', 'true');
    button.replaceChildren(icon);
  }
  const mask = `url(${JSON.stringify(assetUrl)})`;
  if (icon.style.maskImage !== mask) {
    icon.style.maskImage = mask;
    icon.style.webkitMaskImage = mask;
  }
}

export function syncComposerActionColor(actionRow: HTMLElement): void {
  for (const button of actionRow.querySelectorAll<HTMLElement>('.milxdy-composer-action')) {
    button.style.removeProperty('color');
  }
  const nativeIcon = Array.from(actionRow.querySelectorAll<SVGElement>('button svg, [role="button"] svg'))
    .find(icon => {
      if (icon.closest('.milxdy-composer-action')) return false;
      const button = icon.closest('button, [role="button"]');
      return button && !button.matches(':disabled, [aria-disabled="true"]');
    });
  const color = nativeIcon ? getComputedStyle(nativeIcon).color : '';
  if (color) actionRow.style.setProperty('--milxdy-composer-action-color', color);
  else actionRow.style.removeProperty('--milxdy-composer-action-color');
  // Native glyphs can be brightened by a wrapper below the shared action row.
  // Computed color does not include those filters. Reproduce only the filters
  // below the row so a filter on the shared row is not applied twice.
  const filters: string[] = [];
  for (let node: Element | null = nativeIcon || null; node && node !== actionRow; node = node.parentElement) {
    const filter = getComputedStyle(node).filter;
    if (filter && filter !== 'none') filters.push(filter);
  }
  if (filters.length) actionRow.style.setProperty('--milxdy-composer-action-filter', filters.join(' '));
  else actionRow.style.removeProperty('--milxdy-composer-action-filter');
}
