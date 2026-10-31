/* Headless render harness — Chrome DevTools Protocol, no extra npm deps.
 *
 *   node capture.mjs plan  --url file:///.../starship-viewer.html --plan shots.json
 *   node capture.mjs shot  --url ... --out renders/raw/test.png --size 1500x2000
 *
 * `plan` loads the page once and captures every shot in the JSON plan, resizing
 * the viewport per shot with Emulation.setDeviceMetricsOverride (exact pixels,
 * unlike --window-size).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!CHROME) throw new Error('no Chrome binary found; set CHROME_PATH');

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
};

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
      throw new Error(
        r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || '')
      );
    }
    return r.result?.value;
  }
}

async function launch(w, h) {
  const profile = mkdtempSync(path.join(tmpdir(), 'zc-ss-'));
  const port = 9600 + Math.floor(Math.random() * 300);
  const gpu = process.argv.includes('--gpu'); // hardware GL — much faster frames
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      ...(gpu ? ['--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader']),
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
      `--window-size=${w},${h}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  let log = '';
  proc.stderr.on('data', (d) => {
    log += d.toString();
  });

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
  cdp.on('Runtime.consoleAPICalled', (p) => {
    const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
    console.error(`  page.${p.type}: ${text}`.slice(0, 500));
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    console.error(
      `  page.EXCEPTION: ${p.exceptionDetails?.text} ${p.exceptionDetails?.exception?.description || ''}`.slice(0, 900)
    );
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  return {
    cdp,
    cleanup: async () => {
      try {
        ws.close();
      } catch {}
      try {
        proc.kill();
      } catch {}
      await sleep(200);
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {}
    },
  };
}

async function boot(cdp, url) {
  await cdp.send('Page.navigate', { url });
  for (let i = 0; i < 500; i++) {
    const ready = await cdp.eval('!!(window.BRAIN && window.BRAIN.ready)');
    if (ready) return;
    if (i === 499) {
      const err = await cdp.eval('window.BRAIN ? window.BRAIN.error : "BRAIN missing"');
      throw new Error(`viewer never became ready: ${err}`);
    }
    await sleep(150);
  }
}

async function settle(cdp, frames = 4, ms = 420) {
  await cdp.eval(
    `new Promise(r => { let n = 0; const tick = () => (++n >= ${frames} ? r(1) : requestAnimationFrame(tick)); requestAnimationFrame(tick); })`,
    true
  );
  await sleep(ms);
}

async function shoot(cdp, out) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(r.data, 'base64'));
  const kb = (Buffer.from(r.data, 'base64').length / 1024).toFixed(0);
  console.log(`  -> ${out}  (${kb} kB)`);
}

/* ------------------------------------------------------------------- main */

const url = arg('url');
if (!url) throw new Error('--url is required');
const { cdp, cleanup } = await launch(1600, 2100);

try {
  await boot(cdp, url);
  await settle(cdp, 6);
  console.log('  stats:', JSON.stringify(await cdp.eval('BRAIN.stats()')));

  if (cmd === 'shot') {
    const size = (arg('size', '1500x2000')).split('x').map(Number);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size[0],
      height: size[1],
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(260);
    await settle(cdp, 4);
    await shoot(cdp, path.resolve(arg('out', 'renders/raw/shot.png')));
  } else if (cmd === 'plan') {
    const planPath = path.resolve(arg('plan', 'viewer/shots.json'));
    const plan = JSON.parse(readFileSync(planPath, 'utf8'));
    const only = arg('only', '')
      .split(',')
      .filter(Boolean);
    const outDir = path.resolve(arg('out-dir', 'renders/raw'));
    let n = 0;
    for (const s of plan) {
      if (only.length && !only.includes(s.name)) continue;
      const t0 = Date.now();
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: s.w,
        height: s.h,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(280);
      if (s.sun !== undefined) await cdp.eval(`BRAIN.setSun(${s.sun})`);
      if (s.tiles !== undefined) await cdp.eval(`BRAIN.option('tiles', ${JSON.stringify(s.tiles)})`);
      await cdp.eval(`BRAIN.setCam(${JSON.stringify(s.cam)})`);
      await settle(cdp, 4);
      await shoot(cdp, path.join(outDir, `${s.name}.png`));
      console.log(`     ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      n++;
    }
    console.log(`  captured ${n} shots`);
  } else if (cmd === 'anim') {
    // deterministic launch-cycle recording: seek per frame, capture, assemble
    // externally with tools/mkvideo.bat
    const fps = Number(arg('fps', '20'));
    const t0 = Number(arg('t0', '-12'));
    const t1 = Number(arg('t1', '195'));
    const outDir = path.resolve(arg('out', 'renders/anim'));
    mkdirSync(outDir, { recursive: true });
    const size = arg('size', '1280x720')
      .split('x')
      .map(Number);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size[0],
      height: size[1],
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(280);
    await boot(cdp, url);
    await settle(cdp, 4);
    // HUD on, ticking off: seek() must be the only state driver for
    // deterministic frames
    await cdp.eval("BRAIN.anim.play(); BRAIN.anim.pause();");
    const total = Math.round((t1 - t0) * fps);
    const started = Date.now();
    for (let i = 0; i < total; i++) {
      const t = t0 + i / fps;
      await cdp.eval(`BRAIN.anim.seek(${t.toFixed(3)})`);
      await settle(cdp, 2, 40);
      await shoot(cdp, path.join(outDir, `f${String(i).padStart(5, '0')}.png`));
      if (i % 50 === 0) {
        const rate = (i + 1) / ((Date.now() - started) / 1000);
        console.log(`  frame ${i}/${total} — ${rate.toFixed(1)} fps, eta ${(((total - i) / rate) / 60).toFixed(1)} min`);
      }
    }
    console.log(`  recorded ${total} frames -> ${outDir}`);
  } else if (cmd === 'glb') {
    const outDir = path.resolve(arg('out', 'renders'));
    mkdirSync(outDir, { recursive: true });
    await cdp.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: outDir,
      eventsEnabled: true,
    });
    // re-navigate now that downloads are allowed, so the exporter's click lands
    await cdp.send('Page.navigate', { url });
    for (let i = 0; i < 900; i++) {
      const st = await cdp.eval(
        'window.BRAIN ? { r: !!window.BRAIN.ready, e: !!window.BRAIN.exported, x: window.BRAIN.error } : {}'
      );
      if (st && st.x) throw new Error('export error: ' + st.x);
      if (st && st.e) break;
      if (i === 899) throw new Error('export never completed');
      await sleep(400);
    }
    await sleep(5000); // let the download flush to disk
    console.log('  exported to', outDir);
  } else {
    throw new Error(`unknown command ${cmd}`);
  }
} finally {
  await cleanup();
}
