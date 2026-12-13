import { mountDraftEmoji } from "../../apps/reminet-chat/draft-emoji";

export function installGlobalChatEmoji() {
  let current: HTMLTextAreaElement | null = null;
  let picker: HTMLSelectElement | undefined;
  const sync = () => {
    const input = document.querySelector<HTMLTextAreaElement>(".global-chat-panel .chat-composer__row textarea.chat-composer__input");
    const anchor = input?.closest(".chat-composer__input-wrap") ?? input;
    if (input === current && picker?.nextElementSibling === anchor) return;
    picker?.remove();
    document.querySelectorAll(".global-chat-panel [data-milxdy-emoji]").forEach(node => node.remove());
    current = input;
    picker = mountDraftEmoji(input, anchor);
  };
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  sync();
  return () => { observer.disconnect(); picker?.remove(); };
}
