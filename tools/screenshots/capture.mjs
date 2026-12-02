// Renders the README images into docs/ with headless Chrome (driven over the
// DevTools protocol, no npm packages) and ffmpeg for the GIF.
//
//   node tools/screenshots/capture.mjs
//
// Set CHROME to the Chrome binary if it isn't in the default macOS location.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOCS = join(ROOT, 'docs');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEBUG_PORT = 9339;
const FPS = 20;
await mkdir(DOCS, { recursive: true });

// ---------- Static server; /popup.html?demo gets the fake chrome.* APIs ----------

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    let body = await readFile(join(ROOT, decodeURIComponent(url.pathname)));
    if (url.pathname === '/popup.html' && url.searchParams.has('demo')) {
      body = String(body).replace('<script type="module" src="popup.js">',
        '<script type="module" src="/tools/screenshots/fake-chrome.js"></script>\n  $&');
    }
    res.writeHead(200, { 'content-type': TYPES[extname(url.pathname)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

// ---------- Chrome over the DevTools protocol ----------

const profile = await mkdtemp(join(tmpdir(), 'tab-grouper-shots-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank',
], { stdio: 'ignore' });

let target;
for (let i = 0; i < 50 && !target; i++) {
  await new Promise((r) => setTimeout(r, 200));
  try {
    const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    target = list.find((t) => t.type === 'page');
  } catch { /* not up yet */ }
}
if (!target) throw new Error('Chrome did not start; set CHROME to its binary');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 0;
const pending = new Map();
const waiters = [];
ws.addEventListener('message', ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method) {
    for (const w of waiters.filter((w) => w.method === msg.method)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(msg.params);
    }
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const once = (method) => new Promise((resolve) => waiters.push({ method, resolve }));
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(path, { width, height, scheme = 'light' }) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url: ORIGIN + path });
  await loaded;
}
async function shoot(clip) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true });
  return Buffer.from(data, 'base64');
}

await send('Page.enable');
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

// ---------- Popup: light with settings open, dark with them closed ----------

const popups = [];
for (const [scheme, quickOpen] of [['light', true], ['dark', false]]) {
  await open('/popup.html?demo&lang=en', { width: 344, height: 640, scheme });
  const reloaded = once('Page.loadEventFired');
  await evaluate(`localStorage.setItem('quickOpen', '${quickOpen ? 1 : 0}'); setTimeout(() => location.reload())`);
  await reloaded;
  await sleep(800); // chip animation
  const box = await evaluate('(({ width, height }) => ({ width, height }))(document.body.getBoundingClientRect())');
  popups.push({ png: await shoot({ x: 0, y: 0, ...box }), ...box });
}

// Both popups side by side on a transparent background, like they float over the browser.
await open('/tools/screenshots/tabstrip.html', { width: 800, height: 800 });
const pair = await evaluate(`(() => {
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;background:transparent';
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:inline-flex;gap:28px;align-items:flex-start;padding:22px 26px 34px';
  for (const src of ${JSON.stringify(popups.map((p) => `data:image/png;base64,${p.png.toString('base64')}`))}) {
    const img = new Image();
    img.src = src;
    img.style.cssText = 'width:${popups[0].width}px;border-radius:10px;box-shadow:0 2px 6px rgba(60,64,67,.25),0 10px 28px rgba(60,64,67,.22)';
    wrap.append(img);
  }
  document.body.append(wrap);
  return Promise.all([...wrap.querySelectorAll('img')].map((i) => i.decode()))
    .then(() => ({ width: wrap.offsetWidth, height: wrap.offsetHeight }));
})()`);
await writeFile(join(DOCS, 'popup.png'), await shoot({ x: 0, y: 0, ...pair }));
console.log('docs/popup.png');

// ---------- Grouping animation ----------

await open('/tools/screenshots/tabstrip.html', { width: 1000, height: 150 });
for (let i = 0; i < 50 && !(await evaluate('window.ready === true')); i++) await sleep(100);
const duration = await evaluate('window.DURATION');
const frames = await mkdtemp(join(tmpdir(), 'tab-grouper-frames-'));
const total = Math.round(duration * FPS);
for (let f = 0; f < total; f++) {
  await evaluate(`render(${f / FPS})`);
  const png = await shoot({ x: 0, y: 0, width: 1000, height: 150 });
  await writeFile(join(frames, `f${String(f).padStart(4, '0')}.png`), png);
}
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%04d.png'),
  '-vf', 'scale=1000:-1:flags=lanczos,format=rgb24,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  '-loop', '0', join(DOCS, 'grouping.gif'),
]);
console.log('docs/grouping.gif');

ws.close();
chrome.kill();
server.close();
await rm(frames, { recursive: true, force: true });
await rm(profile, { recursive: true, force: true });
