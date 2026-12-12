import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Follows an entry's `export * from "./content"` re-export to the content module source. */
export async function resolveEntrySource(entryPoint) {
  const entry = await readFile(entryPoint, "utf8");
  const exportMatches = Array.from(entry.matchAll(/export\s+\*\s+from\s+["']([^"']+)["']/g));
  const exportAll = exportMatches.find((match) => /\/content(?:\.[jt]s)?$/.test(match[1]));
  if (!exportAll) return entryPoint;
  const target = exportAll[1];
  if (/\.[cm]?[jt]s$/.test(target)) {
    const withExtension = path.normalize(path.join(path.dirname(entryPoint), target));
    return existsSync(withExtension) ? withExtension : withExtension.replace(/\.js$/, ".ts");
  }
  const resolved = path.normalize(path.join(path.dirname(entryPoint), `${target}.ts`));
  if (existsSync(resolved)) return resolved;
  const jsResolved = path.normalize(path.join(path.dirname(entryPoint), `${target}.js`));
  return existsSync(jsResolved) ? jsResolved : resolved;
}

export function lifecycleExports(source) {
  const names = new Set();
  const regex = /export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g;
  for (const match of source.matchAll(regex)) names.add(match[1]);
  return names;
}
