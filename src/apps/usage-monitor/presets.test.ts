import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioCueVolumes } from "../../lib/audio-cue-volumes";
import { PRESET_STYLE_ID, USAGE_PRESET_ATTRIBUTE, applyUsagePreset, presetStyleText } from "./presets";

function fakeDocument() {
  const attributes = new Map<string, string>();
  const elements = new Map<string, { id: string; textContent: string; remove(): void }>();
  const documentElement = {
    getAttribute: (name: string) => attributes.get(name) ?? null,
    setAttribute: (name: string, value: string) => { attributes.set(name, value); },
    removeAttribute: (name: string) => { attributes.delete(name); },
    appendChild: (element: { id: string }) => { elements.set(element.id, element as never); },
  };
  return {
    attributes,
    elements,
    doc: {
      documentElement,
      getElementById: (id: string) => elements.get(id) ?? null,
      createElement: () => {
        const element = { id: "", textContent: "", remove: () => { elements.delete(element.id); } };
        return element;
      },
    } as unknown as Document,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usage monitor presets", () => {
  it("applies and fully reverts a preset", () => {
    const { doc, attributes, elements } = fakeDocument();
    applyUsagePreset(doc, "grayscale");
    expect(attributes.get(USAGE_PRESET_ATTRIBUTE)).toBe("grayscale");
    expect(elements.has(PRESET_STYLE_ID)).toBe(true);
    applyUsagePreset(doc, null);
    expect(attributes.has(USAGE_PRESET_ATTRIBUTE)).toBe(false);
    expect(elements.size).toBe(0);
  });

  it("filters the root element rather than body so fixed X chrome keeps its layout", () => {
    const css = presetStyleText();
    expect(css).toContain(`html[${USAGE_PRESET_ATTRIBUTE}="grayscale"] { filter: grayscale(1)`);
    expect(css).not.toMatch(/body[^{]*\{[^}]*filter/);
    expect(css).toContain('[data-testid="tweetPhoto"]');
  });

  it("silences shared milXdy cue sounds only while the calm preset is active", () => {
    const { doc } = fakeDocument();
    vi.stubGlobal("document", doc);
    const volumes = new AudioCueVolumes(["post"]);
    expect(volumes.get("post")).toBe(1);
    applyUsagePreset(doc, "calm");
    expect(volumes.get("post")).toBe(0);
    applyUsagePreset(doc, null);
    expect(volumes.get("post")).toBe(1);
  });
});
