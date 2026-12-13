type Draft = HTMLInputElement | HTMLTextAreaElement;
const choices = [
  ["😹", "Joy cat"], ["😂", "Laugh"], ["❤️", "Heart"], ["👍", "Thumbs up"],
  ["🫡", "Salute"], ["🥹", "Tearing up"], ["🤩", "Star eyes"], ["🪲", "Beetle"],
];

export function mountDraftEmoji(input: Draft | null, anchor: Element | null = input) {
  if (!input || !anchor?.parentElement) return;
  const select = document.createElement("select");
  select.dataset.milxdyEmoji = "true";
  select.setAttribute("aria-label", "Insert emoji into draft");
  select.title = "Insert emoji";
  select.style.cssText = "width:3.2em;flex:none;align-self:center;min-height:28px;cursor:pointer";
  select.add(new Option("☺", ""));
  for (const [emoji, label] of choices) select.add(new Option(emoji + " " + label, emoji));
  select.addEventListener("change", () => {
    const emoji = select.value;
    select.selectedIndex = 0;
    if (!emoji || !input.isConnected || input.disabled || input.readOnly) return;
    const start = input.selectionStart, end = input.selectionEnd;
    if (start === null || end === null) return;
    const next = input.value.slice(0, start) + emoji + input.value.slice(end);
    if (input.maxLength >= 0 && next.length > input.maxLength) return;
    input.setRangeText(emoji, start, end, "end");
    input.focus({ preventScroll: true });
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: emoji, inputType: "insertText" }));
  });
  anchor.before(select);
  return select;
}
