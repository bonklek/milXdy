import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createDeterministicZip } from "../build/deterministic-zip.mjs";

export async function runZipNamespaceCases({ tmpRoot, runCase, assertStaticCoverage }) {
  assertStaticCoverage("zip inflated length is checked after decompression", "inflated.byteLength !== entry.uncompressedSize");
  const source = path.join(tmpRoot, "zip-namespace");
  await cp("examples/packages/local-dev/dev-note", source, { recursive: true });
  // The archive writer produces complete, valid local and central directory headers.
  // Rename both headers of a second benign file, leaving its data/CRC unchanged.
  await cp(path.join(source, "dist/content.js"), path.join(source, "dist/another.js"));
  const ordinary = path.join(tmpRoot, "ordinary.zip");
  await createDeterministicZip(source, ordinary);
  const archive = await readFile(ordinary);
  const run = (label, file, status, expectedText) => runCase(label, [
    "--check", `--package=${file}`, "--allow-local-review", "--acknowledge-package-consent",
  ], status, expectedText);
  run("ordinary distinct ZIP paths accepted", ordinary, 0, "accepted");
  for (const [label, name] of [
    ["exact duplicate ZIP entry rejected", "dist/content.js"],
    ["case-ambiguous ZIP entry rejected", "dist/CONTENT.js"],
  ]) {
    const changed = Buffer.from(archive);
    const oldName = Buffer.from("dist/another.js");
    const newName = Buffer.from(name);
    let offset = 0;
    let count = 0;
    while ((offset = changed.indexOf(oldName, offset)) !== -1) {
      newName.copy(changed, offset);
      offset += newName.length;
      count += 1;
    }
    if (count !== 2 || oldName.length !== newName.length) throw new Error("ZIP fixture header mismatch");
    const file = path.join(tmpRoot, `${count}-${name.split("/")[1]}.zip`);
    await writeFile(file, changed);
    run(label, file, 1, "zip entry path collision");
  }
}
