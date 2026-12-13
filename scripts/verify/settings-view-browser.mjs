import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import { copyPopupAssets } from '../build/popup-assets.mjs';
const root = await mkdtemp(path.join(tmpdir(), 'milxdy-settings-view-'));
let child, websocket;
try {
  await esbuild.build({ entryPoints: ['scripts/verify/settings-view-browser-fixture.ts'], outfile: path.join(root, 'fixture.js'), bundle: true, format: 'iife', platform: 'browser', target: 'chrome120', loader: { '.css': 'text' } });
  const script = await readFile(path.join(root, 'fixture.js'), 'utf8');
  await copyPopupAssets(root);
  await mkdir(path.join(root, 'brand'));
  await copyFile('assets/brand/milxdy-home-logo-wide.png', path.join(root, 'brand/milxdy-home-logo-wide.png'));
  const html = (await readFile('assets/extension/popup/popup.html', 'utf8')).replace(/<script[^>]*src="popup.js"[^>]*><\/script>/g, '').replace('</body>', `<script>${script}</script></body>`);
  await writeFile(path.join(root, 'fixture.html'), html);
  const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  child = spawn(chrome, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--user-data-dir=' + path.join(root, 'profile'), '--remote-debugging-port=0', 'about:blank']);
  const endpoint = await new Promise((resolve, reject) => {
    let stderr = ''; const timeout = setTimeout(() => reject(new Error('Chrome debugging endpoint unavailable')), 15000);
    child.stderr.on('data', data => { stderr += data; const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timeout); resolve(match[1]); } });
    child.on('error', error => { clearTimeout(timeout); reject(error); });
  });
  const origin = endpoint.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.+$/, '');
  const page = await (await fetch(`${origin}/json/new?${encodeURIComponent("about:blank")}`, { method: 'PUT' })).json();
  websocket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { websocket.onopen = resolve; websocket.onerror = reject; });
  let sequence = 0; const pending = new Map();
  let pageLoaded; const loaded = new Promise(resolve => { pageLoaded = resolve; });
  websocket.onmessage = event => { const message = JSON.parse(event.data); if (message.method === "Page.loadEventFired") pageLoaded(); if (message.id && pending.has(message.id)) { const handler = pending.get(message.id); pending.delete(message.id); message.error ? handler.reject(new Error(JSON.stringify(message.error))) : handler.resolve(message.result); } };
  const send = (method, params) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); websocket.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable', {});
  await send('Page.bringToFront', {});
  const results = [];
  for (const [mode, width, height] of [['popup',32,600], ['popup',80,600], ['popup',440,600], ['tab',320,760], ['tab',440,800], ['tab',768,900], ['tab',1280,900], ['tab',1920,1080]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const nextLoad = new Promise(resolve => { pageLoaded = resolve; });
    await send('Page.navigate', { url: pathToFileURL(path.join(root, 'fixture.html')).href + '?testView=' + mode });
    await nextLoad;
    const evaluated = await send('Runtime.evaluate', { expression: 'new Promise((resolve, reject) => { const started = Date.now(); const poll = () => { if (globalThis.__settingsViewResult) resolve(globalThis.__settingsViewResult); else if (Date.now() - started > 20000) reject(new Error("Settings fixture timed out")); else setTimeout(poll, 20); }; poll(); })', awaitPromise: true, returnByValue: true });
    if (evaluated.exceptionDetails) throw new Error(JSON.stringify(evaluated.exceptionDetails));
    const result = evaluated.result.value;
    results.push(result);
    if (!result.passed) { console.log(JSON.stringify(results, null, 2)); process.exitCode = 1; break; }
    if (mode === 'popup' && width === 440 && process.env.SETTINGS_SCREENSHOT) {
      await send('Runtime.evaluate', { expression: 'document.getElementById("settingsBack").click(); document.getElementById("settingsBack").click(); document.activeElement.blur()' });
      const popup = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, '-popup.png'), Buffer.from(popup.data, 'base64'));
    }
    if (mode === 'popup' && width === 440 && process.env.SETTINGS_SCREENSHOT) {
      for (const [name, selector] of [["feed", ".category[data-panel=feed]"], ["fixer", "#settings-feed [data-topic=facelord]"], ["audio", ".category[data-panel=audio]"], ["voice", "#settings-audio [data-topic=voice]"], ["friends", "#settings-remilia [data-topic=friends]"]]) {
        await send('Runtime.evaluate', { expression: `document.querySelector("${selector}").click()` });
        const capture = await send("Page.captureScreenshot", { format: "png" });
        await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, `-popup-${name}.png`), Buffer.from(capture.data, "base64"));
      }
    }
    if (mode === 'tab' && process.env.SETTINGS_SCREENSHOT) {
      await send('Runtime.evaluate', { expression: 'document.querySelector(\'.category[data-panel="feed"]\').click()' });
      const feed = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, `-feed-${width}.png`), Buffer.from(feed.data, 'base64'));
      await send('Runtime.evaluate', { expression: 'document.querySelector("#settings-visual [data-topic=themes]").click()' });
      const screenshot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, `-${width}.png`), Buffer.from(screenshot.data, 'base64'));
      if (width === 1280) {
        await send('Runtime.evaluate', { expression: 'document.documentElement.dataset.theme = "light"; window.scrollTo(0, 700)' });
        const light = await send('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, '-light.png'), Buffer.from(light.data, 'base64'));
        await send('Runtime.evaluate', { expression: 'document.documentElement.dataset.theme = "dark"; window.scrollTo(0, 0)' });
        const layout = await send('Page.getLayoutMetrics', {});
        const full = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: layout.cssContentSize.height, scale: 1 } });
        await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, '-full.png'), Buffer.from(full.data, 'base64'));
        await send('Runtime.evaluate', { expression: 'document.querySelector("#settings-visual [data-topic=backup]").click(); document.querySelector(".appearance-sharing").scrollIntoView()' });
        const sharing = await send('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, '-sharing.png'), Buffer.from(sharing.data, 'base64'));
      }
      if (width === 320) {
        await send('Runtime.evaluate', { expression: 'window.scrollTo(0, 1800)' });
        const small = await send('Page.captureScreenshot', { format: 'png' });
        await writeFile(process.env.SETTINGS_SCREENSHOT.replace(/\.png$/, '-small-scrolled.png'), Buffer.from(small.data, 'base64'));
      }
    }
  }
  if (!process.exitCode) console.log(JSON.stringify({ passed: true, scenarios: results }, null, 2));
} finally { websocket?.close(); child?.kill(); await new Promise(resolve => setTimeout(resolve, 100)); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); }
