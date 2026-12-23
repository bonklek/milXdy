import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

await mkdir("tmp", { recursive: true });
const root = await mkdtemp("tmp/local-app-fingerprint-");
const pkg = path.join(root, "dev-note");
const manifestPath = path.join(pkg, "milxdy.app.json");
const out = path.join(root, "composition").replaceAll("\\", "/");

async function compose() {
  const result = spawnSync(process.execPath, [
    "scripts/packages/compose-local-app-packages.mjs",
    `--package=${pkg}`, `--out-dir=${out}`, "--allow-local-review", "--acknowledge-package-consent",
  ], { encoding: "utf8", timeout: 30_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return JSON.parse(await readFile(path.join(out, "build-plan.json"), "utf8"));
}

try {
  await cp("examples/packages/local-dev/dev-note", pkg, { recursive: true });
  const original = await compose();
  const repeated = await compose();
  assert.equal(repeated.compositionFingerprint, original.compositionFingerprint);
  assert.equal(repeated.buildId, original.buildId);

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.defaultEnabled = true;
  manifest.settings[0].defaultValue = true;
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const changed = await compose();

  assert.equal(changed.diagnostics[0].packageSha256, original.diagnostics[0].packageSha256);
  assert.notEqual(changed.diagnostics[0].manifestSha256, original.diagnostics[0].manifestSha256);
  assert.notEqual(changed.apps.find((app) => app.id === "dev-note").defaultEnabled, original.apps.find((app) => app.id === "dev-note").defaultEnabled);
  assert.notEqual(changed.compositionFingerprint, original.compositionFingerprint,
    "Manifest-only changes that affect runtime configuration must change composition identity.");
  assert.notEqual(changed.buildId, original.buildId);
  const changedRepeat = await compose();
  assert.equal(changedRepeat.compositionFingerprint, changed.compositionFingerprint);
  assert.equal(changedRepeat.buildId, changed.buildId);
  console.log("Local app composition fingerprint verification passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
