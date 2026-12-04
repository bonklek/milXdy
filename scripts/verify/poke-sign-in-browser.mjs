import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
const root = await mkdtemp(path.join(tmpdir(), 'milxdy-poke-sign-in-browser-'));
let child, websocket;
try {
  await esbuild.build({ entryPoints: ['scripts/verify/poke-sign-in-browser-fixture.ts'], outfile: path.join(root, 'fixture.js'), bundle: true, format: 'iife', platform: 'browser', target: 'chrome120', loader: { '.css': 'text' }, define: { __POKE_ICON_URL__: JSON.stringify('data:image/png;base64,' + (await readFile('assets/apps/remistats/poke-outline.png')).toString('base64')) }, plugins: [{ name: 'poke-fixture-access', setup(build) { build.onLoad({ filter: /src\/apps\/remistats\/content\.js$/ }, async ({ path: file }) => ({ contents: await readFile(file, 'utf8') + '\nexport const __pokeTest = { setSender(fn) { runtimeSendMessage = fn; }, cache: setScoreCache, resolve: processPokeTargetBatch, create: createPokeButton, fill: fillActionPokeSlot, delegate: installRemiStatsDelegation, run: handlePokeClick, activate() { booted = true; }, clear: clearAllPokeCountdowns };', loader: 'js', resolveDir: path.dirname(file) })); } }] });
  const script = await readFile(path.join(root, 'fixture.js'), 'utf8');
  await writeFile(path.join(root, 'fixture.html'), `<!doctype html><meta charset="utf-8"><body><script>${script}</script>`);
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
  await send('Page.navigate', { url: pathToFileURL(path.join(root, 'fixture.html')).href });
  await loaded;
  for (const theme of ['dark', 'dim', 'light']) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
    const probeResult = await send('Runtime.evaluate', { expression: `new Promise((resolve, reject) => { const started = Date.now(); const poll = () => { if (globalThis.__pokeHoverProbe?.theme === ${JSON.stringify(theme)}) resolve(globalThis.__pokeHoverProbe); else if (globalThis.__pokeSignInResult?.passed === false) reject(new Error(globalThis.__pokeSignInResult.error)); else if (Date.now() - started > 20000) reject(new Error('Hover fixture timed out')); else setTimeout(poll, 20); }; poll(); })`, awaitPromise: true, returnByValue: true });
    if (probeResult.exceptionDetails) throw new Error(JSON.stringify(probeResult.exceptionDetails));
    const { x, y } = probeResult.result.value;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Runtime.evaluate', { expression: 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', awaitPromise: true });
    if (theme === 'dark' && process.env.MILXDY_POKE_SCREENSHOT) {
      const screenshot = await send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, x - 100), y: Math.max(0, y - 70), width: 200, height: 120, scale: 2 } });
      await writeFile(process.env.MILXDY_POKE_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    }
    await send('Runtime.evaluate', { expression: 'globalThis.__resumePokeHover()' });
  }
  const evaluated = await send('Runtime.evaluate', { expression: 'new Promise((resolve, reject) => { const started = Date.now(); const poll = () => { if (globalThis.__pokeSignInResult) resolve(globalThis.__pokeSignInResult); else if (Date.now() - started > 20000) reject(new Error("Browser fixture timed out")); else setTimeout(poll, 20); }; poll(); })', awaitPromise: true, returnByValue: true });
  if (evaluated.exceptionDetails) throw new Error(JSON.stringify(evaluated.exceptionDetails));
  const result = evaluated.result.value;
  console.log(JSON.stringify(result, null, 2)); if (!result.passed) process.exitCode = 1;
} finally { websocket?.close(); child?.kill(); await new Promise(resolve => setTimeout(resolve, 100)); await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); }
