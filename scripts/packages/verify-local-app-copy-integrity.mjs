// A deterministic synthetic concurrent edit at the destination mkdir boundary.
// Both actual package-copy consumers must preserve the exact verified bytes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

await mkdir("tmp", { recursive: true });
const root = await mkdtemp("tmp/local-app-copy-integrity-");
const external = await mkdtemp(path.join(os.tmpdir(), "milxdy-synthetic-copy-"));
const hook = path.join(root, "synthetic-edit.mjs");
const targetFile = "dist/content.js";
const marker = "\n// Synthetic concurrent edit during packaging.\n";

await writeFile(hook, `
import fs from "node:fs/promises";
import path from "node:path";
import { syncBuiltinESMExports } from "node:module";
const mkdir = fs.mkdir;
let edited = false;
fs.mkdir = async (dir, ...args) => {
  if (!edited && typeof dir === "string" && path.resolve(dir).startsWith(process.env.SYNTHETIC_DEST_ROOT + path.sep)
      && path.basename(dir) === "dist") {
    edited = true;
    await fs.appendFile(process.env.SYNTHETIC_EDIT_SOURCE, ${JSON.stringify(marker)});
  }
  return mkdir(dir, ...args);
};
syncBuiltinESMExports();
`);

function run(args, mutation) {
  const result = spawnSync(process.execPath, [
    ...(mutation ? ["--import", path.resolve(hook)] : []),
    ...args,
  ], {
    encoding: "utf8", timeout: 180_000,
    env: {
      ...process.env,
      ...(mutation ? {
        SYNTHETIC_DEST_ROOT: path.resolve(mutation.destRoot),
        SYNTHETIC_EDIT_SOURCE: path.resolve(mutation.source),
      } : {}),
    },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

async function fixture(parent) {
  const pkg = path.join(parent, "dev-note");
  await cp("examples/packages/local-dev/dev-note", pkg, { recursive: true });
  const source = path.join(pkg, targetFile);
  return { pkg, source, before: await readFile(source) };
}

async function compose(pkg, out, extraArgs = [], mutation) {
  run([
    "scripts/packages/compose-local-app-packages.mjs",
    `--package=${pkg}`, `--out-dir=${out}`,
    "--allow-local-review", "--acknowledge-package-consent",
    ...extraArgs,
  ], mutation);
  return JSON.parse(await readFile(path.join(out, "build-plan.json"), "utf8"));
}

async function assertCopy(source, before, destination) {
  assert.notDeepEqual(await readFile(source), before, "concurrent edit must actually run");
  assert.deepEqual(await readFile(destination), before, "output must equal the exact verified bytes, not a later source version");
}

try {
  if (!process.argv.includes("--builder-only")) {
    const { pkg, source, before } = await fixture(external);
    const out = path.join(root, "stage");
    const plan = await compose(pkg, out, ["--stage-external-packages"], {
      destRoot: path.join(out, "staged-packages"), source,
    });
    const copy = plan.packageCopyMap.find((item) => item.packageId === "dev-note" && item.from === targetFile);
    assert.ok(copy);
    await assertCopy(source, before, path.join(copy.fromRoot, targetFile));
    console.log("External staging copied only verified bytes.");
  }

  if (process.argv.includes("--builder-only") || process.argv.includes("--include-builder")) {
    const packageRoot = path.join(root, "builder-fixture");
    const { pkg, source, before } = await fixture(packageRoot);
    const out = path.join(root, "compose-build");
    const buildOut = path.join(root, "build");
    const plan = await compose(pkg, out, [`--build-output-dir=${buildOut}`]);
    const copy = plan.packageCopyMap.find((item) => item.packageId === "dev-note" && item.from === targetFile);
    assert.ok(copy);
    run(["scripts/build/build-extension.mjs", "--target=chromium", `--local-app-plan=${path.join(out, "build-plan.json")}`], {
      destRoot: path.join(buildOut, "local-apps", "dev-note"), source,
    });
    await assertCopy(source, before, path.join(buildOut, copy.to));
    console.log("Local extension build copied only verified bytes.");
  }
} finally {
  await rm(root, { recursive: true, force: true });
  await rm(external, { recursive: true, force: true });
}
