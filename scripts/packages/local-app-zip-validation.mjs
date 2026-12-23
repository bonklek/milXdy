import path from "node:path";

export function validateZipPackageEntries(archive, entries) {
  if (entries.length === 0) throw new Error("zip archive is empty");
  if (entries.length > 2000) throw new Error(`zip archive has too many files: ${entries.length}`);
  const manifests = entries.map((entry) => entry.fileName).filter((name) => name === "milxdy.app.json" || name.endsWith("/milxdy.app.json"));
  if (!manifests.includes("milxdy.app.json")) throw new Error("zip package must contain milxdy.app.json at the archive root");
  if (manifests.length > 1) throw new Error(`zip package must contain exactly one manifest, found: ${manifests.join(", ")}`);
  const seen = new Set();
  for (const entry of entries) {
    if (!isSafeArchivePath(entry.fileName)) throw new Error(`zip entry has unsafe path: ${entry.fileName}`);
    // Reject archive names that resolve to the same file on common filesystems.
    const key = entry.fileName.normalize("NFC").toLowerCase();
    if (seen.has(key)) throw new Error(`zip entry path collision: ${entry.fileName}`);
    seen.add(key);
    if (entry.encrypted) throw new Error(`zip entry is encrypted and cannot be inspected safely: ${entry.fileName}`);
    if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
      throw new Error(`zip entry uses unsupported compression method ${entry.compressionMethod}: ${entry.fileName}`);
    }
    if (entry.uncompressedSize > 25 * 1024 * 1024) throw new Error(`zip entry is too large: ${entry.fileName}`);
  }
  const totalUncompressed = entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
  if (totalUncompressed > 100 * 1024 * 1024) throw new Error(`${archive}: zip package is too large after extraction`);
}


function isSafeArchivePath(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  if (value.includes("\\") || value.includes("\0")) return false;
  if (/[\x00-\x1f\x7f]/.test(value)) return false;
  if (value.startsWith("/") || value.startsWith("./") || /^[A-Za-z]:/.test(value)) return false;
  const normalized = path.posix.normalize(value);
  return normalized === value && !normalized.startsWith("../") && normalized !== ".." && !normalized.split("/").includes("..");
}
