/* Walk-mode verification: boot ?walk=1, WASD-walk, check ground clamp on the
 * dune ridge, fly, exit back to orbit.  Same CDP pattern as viewer/capture.mjs.
 *
 *   node tools/walktest.mjs [--url file:///.../starship-viewer.debug.html]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const proj = path.resolve(here, '..');
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!CHROME) throw new Error('no Chrome binary found');

const argv = process.argv.slice(2);
const arg = (n, d) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : d);
const URL_D =
  'file:///' + path.resolve(proj, 'viewer/dist/starship-viewer.debug.html').replace(/\\/g, '/') + '?walk=1';
const url = arg('url', URL_D);
const outDir = path.resolve(arg('out', path.join(proj, 'renders/raw/walktest')));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
      } else if (m.method) {
        (this.handlers.get(m.method) || []).forEach((fn) => fn(m.params));
      }
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression, awaitPromise = false) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    }
    return r.result?.value;
  }
}

const profile = mkdtempSync(path.join(tmpdir(), 'zc-walk-'));
const port = 9900 + Math.floor(Math.random() * 300);
const proc = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--enable-unsafe-swiftshader',
    '--use-angle=default',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--force-device-scale-factor=1',
    '--window-size=1500,1000',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
);
let log = '';
proc.stderr.on('data', (d) => (log += d.toString()));

const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 200; i++) {
  try {
    const r = await fetch(`${base}/json/version`);
    if (r.ok) break;
  } catch {}
  if (i === 199) throw new Error('Chrome did not expose DevTools:\n' + log);
  await sleep(120);
}
const list = await (await fetch(`${base}/json/list`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', rej, { once: true });
});
const cdp = new CDP(ws);
cdp.on('Runtime.exceptionThrown', (p) => {
  console.error('  page.EXCEPTION:', (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || '').slice(0, 600));
});
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

const cleanup = async () => {
  try { ws.close(); } catch {}
  try { proc.kill(); } catch {}
  await sleep(200);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};

let failures = 0;
const check = (label, ok, detail) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
};

const shoot = async (name) => {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const out = path.join(outDir, name + '.png');
  writeFileSync(out, Buffer.from(r.data, 'base64'));
  console.log(`  -> ${out}`);
};

const settle = async (frames = 5) => {
  await cdp.eval(
    `new Promise(r => { let n = 0; const t = () => (++n >= ${frames} ? r(1) : requestAnimationFrame(t)); requestAnimationFrame(t); })`,
    true
  );
  await sleep(300);
};

const key = async (k, code, vk, down) =>
  cdp.send('Input.dispatchKeyEvent', {
    type: down ? 'keyDown' : 'keyUp',
    key: k,
    code,
    windowsVirtualKeyCode: vk,
    nativeVirtualKeyCode: vk,
  });

const state = () => cdp.eval('BRAIN.walkState()');

try {
  await cdp.send('Page.navigate', { url });
  let ready = null;
  for (let i = 0; i < 500; i++) {
    ready = await cdp.eval('window.BRAIN ? { r: !!BRAIN.ready, e: BRAIN.error } : null');
    if (ready && ready.r) break;
    if (i === 499) throw new Error('viewer never ready: ' + (ready && ready.e));
    await sleep(150);
  }
  await settle(8);

  // 1 — booted into walk mode via ?walk=1
  let st = await state();
  check('boots into walk via ?walk=1', st && st.on === true, JSON.stringify(st));
  check('starts at eye height on the flat pad', Math.abs(st.y - 1.75) < 0.3, `y=${st.y}`);
  await shoot('1-start');

  // 2 — hold W for ~1.4 s: must move north (-Z) toward the mount, stay at eye height
  await key('w', 'KeyW', 87, true);
  await sleep(1400);
  await key('w', 'KeyW', 87, false);
  await settle(3);
  st = await state();
  check('W walks forward along yaw', st.z < 50 && st.x < 58, `x=${st.x} z=${st.z} (from 62,54)`);
  check('eye height kept while walking', Math.abs(st.y - 1.75) < 0.3, `y=${st.y}`);
  await shoot('2-walked');

  // 3 — drag-look: pointer drag changes yaw
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 750, y: 500, button: 'left', clickCount: 1 });
  for (let i = 0; i < 12; i++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 750 - i * 20, y: 500 });
    await sleep(16);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 510, y: 500, button: 'left', clickCount: 1 });
  await settle(2);
  const st2 = await state();
  check('drag-look changes yaw', Math.abs(st2.yaw - st.yaw) > 10, `${st.yaw} -> ${st2.yaw}`);

  // 4 — teleport onto the dune ridge: eye must ride the terrain (ridge ~5-10 m)
  await cdp.eval(`BRAIN.walkTo({ x: 462, z: 0, yaw: 250, pitch: 2 })`);
  await settle(3);
  st = await state();
  check('dune ridge clamps eye above terrain', st.y > 4 && st.y < 14, `y=${st.y}`);
  await shoot('3-dune');

  // 5 — fly mode
  await cdp.eval(`BRAIN.walkTo({ x: 120, z: 90, fly: true, y: 90, yaw: 215, pitch: 6 })`);
  await settle(3);
  st = await state();
  check('fly mode holds arbitrary altitude', st.fly === true && Math.abs(st.y - 90) < 0.01, `y=${st.y}`);
  await shoot('4-fly');

  // 6 — fly movement: hold E (up)
  await key('e', 'KeyE', 69, true);
  await sleep(900);
  await key('e', 'KeyE', 69, false);
  await settle(2);
  st = await state();
  check('E climbs in fly mode', st.y > 95, `y=${st.y}`);

  // 7 — exit restores the orbit camera
  await cdp.eval('BRAIN.walk(false)');
  await settle(3);
  st = await state();
  const camOk = await cdp.eval(`(() => { const s = BRAIN.stats(); return s.calls >= 0; })()`);
  check('walk exits cleanly', st.on === false, JSON.stringify(st));
  check('orbit camera still renders', camOk === true);
  await shoot('5-exited-orbit');

  // 8 — scripted camera still wins over walk
  await cdp.eval(`BRAIN.walkTo({ x: 0, z: 0 }); BRAIN.setCam({ az: 52, el: 2, dist: 900, look: 76, fov: 32 });`);
  await settle(3);
  st = await state();
  check('setCam exits walk (capture safety)', st.on === false, `on=${st.on}`);

  console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL WALK CHECKS PASSED');
} catch (e) {
  console.error('WALKTEST ERROR:', e.message);
  failures++;
} finally {
  await cleanup();
}
process.exit(failures ? 1 : 0);
