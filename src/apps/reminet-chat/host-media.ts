export function isXPhotoRoute(): boolean {
  return /\/photo\/\d+(?:$|[/?#])/.test(location.pathname);
}

export function hasXPhotoLink(dialog: HTMLElement): boolean {
  return Boolean(dialog.querySelector<HTMLAnchorElement>('a[href*="/photo/"]'));
}

export function hasXMediaViewerSignature(dialog: HTMLElement): boolean {
  const swipeContainer = dialog.querySelector<HTMLElement>('[data-testid="swipe-to-dismiss"]');
  if (!swipeContainer) return false;
  return Boolean(swipeContainer.querySelector<HTMLElement>(
    [
      'img[src*="pbs.twimg.com/media"]',
      'img[src*="twimg.com/media"]',
      "video",
    ].join(", "),
  ));
}
