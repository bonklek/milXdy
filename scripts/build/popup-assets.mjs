import { copyFile, cp, readFile, writeFile } from 'node:fs/promises';
/** Keep the popup document, presentation, and local login assets in one build step. */
export async function copyPopupAssets(output) {
  const styles = await Promise.all(["popup", "settings-layout"].map(name =>
    readFile(`assets/extension/popup/${name}.css`, "utf8")
  ));
  await Promise.all([
    copyFile('assets/extension/popup/popup.html', `${output}/popup.html`),
    writeFile(`${output}/popup.css`, styles.join("\n")),
    copyFile('assets/extension/popup/connection-status.svg', `${output}/connection-status.svg`),
    cp('assets/shared/fonts', `${output}/remilia-fonts`, { recursive: true }),
    cp('assets/extension/popup/remilia-login', `${output}/remilia-login`, { recursive: true }),
  ]);
}
