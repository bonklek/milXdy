export function keybindInput(label: string, value: string, onChange: (value: string) => void): HTMLLabelElement {
  const wrapper = document.createElement("label");
  wrapper.textContent = label;
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.placeholder = "Ctrl+Alt+ArrowDown";
  input.addEventListener("keydown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const next = eventToKeybind(event);
    if (!next) return;
    input.value = next;
    onChange(next);
  });
  input.addEventListener("change", () => {
    if (input.value.trim()) onChange(input.value.trim());
  });
  wrapper.append(input);
  return wrapper;
}

function eventToKeybind(event: KeyboardEvent): string | null {
  const key = normalizeKey(event.key);
  if (!key) return null;
  const parts = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Meta");
  parts.push(key);
  return parts.join("+");
}

function normalizeKey(key: string): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(key)) return null;
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key;
}
