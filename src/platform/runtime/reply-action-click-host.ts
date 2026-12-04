type ReplyClickHost = {
  ownerToken: string;
  disposed(): boolean;
  canHandle(): boolean;
  open(button: HTMLElement): Promise<void>;
  fallback(button: HTMLElement): void;
  report(error: unknown): void;
};

/** Only the current runtime may intercept Reply, including a replay to X. */
export function installReplyActionClickHost(host: ReplyClickHost): () => void {
  const root = document.documentElement;
  root.dataset.milxdyReplyActionRuntime = host.ownerToken;
  const ownsClick = () => !host.disposed() && root.dataset.milxdyReplyActionRuntime === host.ownerToken;
  const click = (event: MouseEvent) => {
    if (!ownsClick()) return;
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-testid="reply"]') : null;
    if (!button) return;
    if (button.dataset.milxdyNativeReply === 'true') {
      delete button.dataset.milxdyNativeReply;
      return;
    }
    if (!host.canHandle()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void host.open(button).catch(error => {
      host.report(error);
      if (ownsClick() && button.isConnected) host.fallback(button);
    });
  };
  document.addEventListener('click', click, true);
  return () => {
    document.removeEventListener('click', click, true);
    if (root.dataset.milxdyReplyActionRuntime === host.ownerToken) delete root.dataset.milxdyReplyActionRuntime;
  };
}
