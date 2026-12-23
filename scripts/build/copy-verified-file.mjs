import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Copy the same bytes we verify, without reopening a mutable source path. */
export async function copyVerifiedFile(source, destination, expectedSha256, mismatchMessage) {
  if (!expectedSha256) throw new Error(mismatchMessage);
  const bytes = await readFile(source);
  const actualSha256 = createHash("sha256").update(bytes).digest("hex");
  if (actualSha256 !== expectedSha256) {
    throw new Error(mismatchMessage);
  }
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
}
