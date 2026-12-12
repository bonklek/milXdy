import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { transform } from "esbuild";
import { LIKE_BUTTON_STYLES } from "./reskin-profile";
describe("extracted production reskin stylesheet", () => {
  it("contains evaluated CSS rather than JavaScript template implementation", async () => {
    const css = readFileSync(resolve(process.cwd(), "src/platform/visuals/reskin.css"), "utf8");
    expect(css).not.toMatch(/\$\{|\b(?:export\s+const|const\s+\w+\s*=)|`/u);
    expect((await transform(css, { loader: "css" })).warnings).toEqual([]);
  });
});

describe("like button emoji styles", () => {
  const css = readFileSync(resolve(process.cwd(), "src/platform/visuals/reskin.css"), "utf8");
  const start = css.indexOf("*/", css.indexOf("/* Opt-in emoji like styles")) + 2;
  const block = css.slice(start, css.indexOf("@media (forced-colors: active)", start));
  const likeRules = css.split("\n").filter((line) => line.includes("[data-milxdy-visual-like-style]"));

  it("defines a glyph for every opt-in style and none for the default heart", () => {
    for (const style of LIKE_BUTTON_STYLES.filter((value) => value !== "default")) {
      expect(css).toContain(`html[data-milxdy-visual-like-style="${style}"] { --milxdy-like-glyph: url('data:image/svg+xml,`);
    }
    expect(css).not.toContain('html[data-milxdy-visual-like-style="default"] {');
    expect(likeRules.length).toBeGreaterThan(0);
    expect(likeRules.every((line) => line.includes(':not([data-milxdy-visual-like-style="default"])'))).toBe(true);
  });

  it("only restyles the glyph and keeps the native control interactive", () => {
    expect(block).toMatch(/\[data-testid="unlike"\] svg \{\s*filter: none !important;\s*opacity: 1 !important;/u);
    expect(block).toMatch(/transition: filter 180ms ease, opacity 180ms ease/u);
    expect(block).not.toMatch(/pointer-events|display:\s*none|visibility:\s*hidden|content:|aria-/u);
  });

  it("keeps popup and app-sdk options in sync with the settings model", () => {
    const popup = readFileSync(resolve(process.cwd(), "assets/extension/popup/popup.html"), "utf8");
    const select = popup.match(/<select id="visualLikeButtonStyle">([\s\S]*?)<\/select>/u)?.[1] ?? "";
    expect([...select.matchAll(/value="([^"]+)"/gu)].map(([, value]) => value)).toEqual([...LIKE_BUTTON_STYLES]);
    const manifest = readFileSync(resolve(process.cwd(), "src/platform/app-sdk/first-party-apps.json"), "utf8");
    const entry = manifest.slice(manifest.indexOf('"id": "rootVisuals.likeButtonStyle"'));
    expect(entry).toContain('"defaultValue": "default"');
    for (const style of LIKE_BUTTON_STYLES) expect(entry.slice(0, entry.indexOf('"reset"'))).toContain(`"value": "${style}"`);
  });
});
