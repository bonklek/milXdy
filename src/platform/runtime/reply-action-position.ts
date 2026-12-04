export type ReplyActionRect = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type ReplyActionPanelPosition = {
  left: number;
  top: number;
  placement: "above" | "below";
  scale: number;
  hidden: boolean;
};

type ResolveReplyActionPanelPositionOptions = {
  anchor: ReplyActionRect;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  stickyHeaderBottom: number;
  gap?: number;
  viewportPadding?: number;
};

export function resolveReplyActionPanelPosition({
  anchor,
  panelWidth,
  panelHeight,
  viewportWidth,
  viewportHeight,
  stickyHeaderBottom,
  gap = 8,
  viewportPadding = 8,
}: ResolveReplyActionPanelPositionOptions): ReplyActionPanelPosition {
  const availableWidth = Math.max(0, viewportWidth - (viewportPadding * 2));
  const measuredWidth = panelWidth > 0 ? panelWidth : Math.min(300, availableWidth);
  const lowerEdge = viewportHeight - viewportPadding;
  const upperEdge = Math.max(viewportPadding, stickyHeaderBottom + viewportPadding);
  const below = Math.max(0, lowerEdge - anchor.bottom - gap);
  const above = Math.max(0, anchor.top - gap - upperEdge);
  const placement = panelHeight <= below ? "below"
    : panelHeight <= above || above > below ? "above" : "below";
  const availableHeight = placement === "above" ? above : below;
  // Extremely short viewports still get the complete menu, without scrollbars.
  const scale = Math.min(1, availableWidth / Math.max(1, measuredWidth), panelHeight > 0 ? availableHeight / panelHeight : 1);
  const boundedWidth = measuredWidth * scale;
  const left = Math.max(viewportPadding, Math.min(anchor.left, viewportWidth - boundedWidth - viewportPadding));
  const top = placement === "above" ? anchor.top - gap - panelHeight * scale : anchor.bottom + gap;
  const anchorOutsideViewport = anchor.right <= 0
    || anchor.left >= viewportWidth
    || anchor.bottom <= stickyHeaderBottom
    || anchor.top >= viewportHeight;
  const hidden = anchorOutsideViewport || availableHeight <= 0;

  return {
    left,
    top,
    placement,
    scale,
    hidden,
  };
}
