import { createHash } from "node:crypto";

export function compositionFingerprintFor({ extensionVersion, sdkVersion, target, records }) {
  const packages = records.map((record) => ({
    id: record.id,
    version: record.manifest.version,
    packageSha256: record.packageSha256,
    // Folder package hashes cover payload files, not manifest-only runtime
    // configuration such as enablement, permissions, and storage declarations.
    manifestSha256: record.manifestSha256,
  })).sort((a, b) => a.id.localeCompare(b.id));
  return createHash("sha256")
    .update(JSON.stringify({ extensionVersion, sdkVersion, target, packages }))
    .digest("hex");
}
