import { rm } from "node:fs/promises";

export async function closeBrowserFixture({ child, websocket, server, root }) {
  websocket?.close();
  server?.close();
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    await new Promise(resolve => {
      const deadline = setTimeout(() => child.kill("SIGKILL"), 5000);
      child.once("exit", () => {
        clearTimeout(deadline);
        resolve();
      });
      child.kill();
    });
  }
  // Chromium helpers can finish flushing profile data just after the parent exits.
  await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
}
