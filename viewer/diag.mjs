/* GPU-mode diagnostic: launch the app the way the shortcut does (no --headless,
 * real GPU) and print everything the page logs, plus a WebGL capability dump.
 *
 *   node viewer/diag.mjs
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((p) => p && existsSync(p));

const URL = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        (this.handlers.get(msg.method) || []).forEach((fn) => fn(msg.params));
      }
    });
  }
  on(m, fn) {
    if (!this.handlers.has(m)) this.handlers.set(m, []);
    this.handlers.get(m).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return 'EXCEPTION ' + r.exceptionDetails.text;
    return r.result?.value;
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
}

const profile = mkdtempSync(path.join(tmpdir(), 'ss-diag-'));
const port = 9571;
const proc = spawn(CHROME, [
  '--app=' + URL,
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1400,900',
], { stdio: 'ignore' });

for (let i = 0; i < 100; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (r.ok) break;
  } catch {}
  await sleep(150);
}
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
const cdp = new CDP(ws);

const logs = [];
cdp.on('Runtime.consoleAPICalled', (p) => {
  logs.push(`[${p.type}] ` + (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 800));
});
cdp.on('Runtime.exceptionThrown', (p) => {
  logs.push('[exception] ' + (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '').slice(0, 1200));
});
cdp.on('Log.entryAdded', (p) => logs.push(`[log:${p.entry.level}] ${p.entry.text}`.slice(0, 800)));

await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Log.enable');
await sleep(7000);

const info = await cdp.eval(`(() => {
  const c = document.createElement('canvas');
  const gl2 = c.getContext('webgl2');
  const dbg = gl2 && gl2.getExtension('WEBGL_debug_renderer_info');
  return JSON.stringify({
    ready: !!window.BRAIN?.ready,
    error: window.BRAIN?.error || null,
    webgl2: !!gl2,
    renderer: dbg ? gl2.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
    canvasSize: (() => { const el = document.getElementById('c'); return el ? [el.width, el.height, el.clientWidth, el.clientHeight] : null; })(),
    bodyClass: document.body.className,
    stats: window.BRAIN?.stats ? window.BRAIN.stats() : null,
    scene: window.BRAIN?.sceneInfo ? window.BRAIN.sceneInfo() : null,
  });
})()`);

console.log('--- page state ---');
console.log(info);
console.log('--- console (' + logs.length + ' entries) ---');
console.log(logs.join('\n') || '(none)');

await cdp.shot(path.resolve('renders/diag-gpu.png'));
console.log('screenshot: renders/diag-gpu.png');

try {
  ws.close();
  proc.kill();
} catch {}
await sleep(500);
try {
  rmSync(profile, { recursive: true, force: true });
} catch {}
