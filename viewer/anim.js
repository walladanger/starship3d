/* Launch-cycle animation: deterministic, seekable flight sequence with a
 * webcast-style HUD.
 *
 * Everything is a pure function of show-time t (seek(t) fully re-derives the
 * scene state), so the CDP recorder can step frame-by-frame without drift.
 * Vehicle paths are authored waypoints (east downrange, altitude, pitch,
 * throttle, mission clock, speed) — compressed where the real mission coasts.
 *
 * Flame scaling follows the photo-measured curve: bright core ≈ 1.2× booster
 * at sea level, ≈ 1.8-3× with heavy expansion at altitude.
 */
const D2R = Math.PI / 180;

/* [t, east(m), alt(m), pitchDeg(from vertical, toward +X east), throttle,
 *    missionT(s), speedKm/h] */
const BOOSTER = [
  [-12, 0, 18, 0, 0, -12, 0],
  [-3, 0, 18, 0, 0.25, -3, 0],
  [0, 0, 18, 0, 1, 0, 40],
  [10, 2, 110, 0, 1, 10, 180],
  [25, 60, 1400, 18, 1, 34, 850],
  [45, 900, 11000, 42, 1, 72, 2300],
  [70, 5800, 34000, 62, 1, 120, 4900],
  [95, 13600, 56000, 72, 1, 159, 7600], // MECO
  [100, 15400, 60500, 74, 0, 167, 7650], // stage separation, engines off
  [104, 16300, 62500, 118, 0, 172, 7400], // flip complete
  [107, 16800, 63200, 176, 1, 178, 7200], // boostback ignition
  [130, 15200, 68000, 178, 0, 231, 2400], // boostback cutoff
  [148, 11200, 71500, 168, 0, 300, 900], // apogee drift
  [166, 4200, 42000, 118, 0, 372, 3600], // descending engines-first
  [176, 900, 12000, 100, 1, 400, 4300], // landing burn
  [184, -20, 1200, 88, 1, 414, 900],
  [188, -38, 27, 0, 1, 420, 60], // catch — hot-stage ring into the arms
  [195, -38, 27, 0, 0, 420, 0],
];

const SHIP = [
  // stacked on the booster (base at booster alt + 89) until separation
  [-12, 0, 89, 0, 0, -12, 40],
  [0, 0, 89, 0, 0, 0, 40],
  [10, 2, 181, 0, 0, 10, 180],
  [25, 60, 1471, 18, 0, 34, 850],
  [45, 900, 11789, 42, 0, 72, 2300],
  [70, 5800, 42789, 62, 0, 120, 4900],
  [95, 13600, 64789, 72, 0, 159, 7600],
  [100, 15450, 60571, 74, 1, 167, 7650], // separation + ignition
  [112, 17800, 68000, 70, 1, 200, 8300],
  [130, 25000, 88000, 58, 1, 330, 26800], // SECO
  [131, 25400, 88800, 55, 0, 336, 26900],
  [150, 38000, 104000, 30, 0, 1500, 27400], // coast (compressed)
  [162, 56000, 86000, 92, 0, 2640, 27300], // entry interface, belly forward
  [172, 47000, 40000, 97, 0, 2820, 25500], // plasma peak
  [180, 30000, 9000, 88, 1, 3060, 1800], // landing burn
  [188, 18500, 300, 84, 1, 3720, 320],
  [191, 17000, 0, 84, 0, 3900, 0], // splashdown
  [195, 17000, 0, 84, 0, 3900, 0],
];

/* [t, phase label, hud focus vehicle] */
const PHASES = [
  [-12, 'T-MINUS · TERMINAL COUNT', 'booster'],
  [0, 'LIFTOFF', 'booster'],
  [42, 'MAX-Q', 'booster'],
  [93, 'MECO · BOOSTER CUTOFF', 'booster'],
  [99, 'STAGE SEPARATION', 'booster'],
  [104, 'BOOSTBACK BURN', 'booster'],
  [131, 'BOOSTER COAST · GRID FINS', 'booster'],
  [150, 'SHIP COAST', 'ship'],
  [160, 'SHIP RE-ENTRY', 'ship'],
  [168, 'BOOSTER LANDING BURN', 'booster'],
  [186, 'BOOSTER CATCH', 'booster'],
  [190, 'SHIP SPLASHDOWN', 'ship'],
  [194, 'MISSION COMPLETE', 'ship'],
];

/* [t, camera params; follow:'booster'|'ship' anchors tx/tz/look to the vehicle] */
const CAMS = [
  [-12, { az: 150, el: 5, dist: 280, look: 55, fov: 34, tx: -12, tz: -6 }],
  [-2, { az: 142, el: 7, dist: 230, look: 70, fov: 32, tx: -12, tz: -6 }],
  [8, { az: 120, el: 16, dist: 560, look: 130, fov: 34, follow: 'booster' }],
  [26, { az: 100, el: 18, dist: 950, look: 150, fov: 35, follow: 'booster' }],
  [48, { az: 78, el: 12, dist: 2100, look: 170, fov: 36, follow: 'booster' }],
  [70, { az: 64, el: 9, dist: 2600, look: 190, fov: 37, follow: 'booster' }],
  [93, { az: 48, el: 6, dist: 1100, look: 150, fov: 32, follow: 'booster' }],
  [99, { az: 30, el: 5, dist: 520, look: 120, fov: 30, follow: 'booster' }],
  [105, { az: -28, el: 12, dist: 1500, look: 120, fov: 36, follow: 'booster' }],
  [128, { az: -62, el: 20, dist: 4200, look: 110, fov: 38, follow: 'booster' }],
  [142, { az: 40, el: 34, dist: 1600, look: 100, fov: 38, follow: 'booster' }],
  [149, { az: 28, el: 24, dist: 26000, look: 110, fov: 46, follow: 'ship', cut: true }],
  [156, { az: 12, el: 30, dist: 15000, look: 120, fov: 44, follow: 'ship' }],
  [158, { az: 82, el: 16, dist: 850, look: 90, fov: 34, follow: 'booster', cut: true }],
  [170, { az: 118, el: 10, dist: 420, look: 80, fov: 34, follow: 'booster' }],
  [176, { az: 140, el: 4, dist: 290, look: 70, fov: 33, tx: -30, tz: -10 }],
  [184, { az: 142, el: 9, dist: 230, look: 75, fov: 34, tx: -30, tz: -10 }],
  [188, { az: 76, el: 12, dist: 2400, look: 80, fov: 35, follow: 'ship' }],
  [192, { az: 86, el: 3, dist: 1100, look: 40, fov: 33, follow: 'ship' }],
];

const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => u * u * (3 - 2 * u);

function sample(track, t) {
  if (t <= track[0][0]) return track[0];
  const last = track[track.length - 1];
  if (t >= last[0]) return last;
  let i = 1;
  while (track[i][0] < t) i++;
  const a = track[i - 1];
  const b = track[i];
  const u = smooth((t - a[0]) / (b[0] - a[0]));
  const out = [];
  for (let k = 1; k < a.length; k++) out.push(lerp(a[k], b[k], u));
  return out; // [east, alt, pitch, thr, mt, kmh]
}

function fmtClock(mt) {
  const neg = mt < 0;
  const s = Math.abs(Math.round(mt));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${neg ? 'T-' : 'T+'}${mm}:${ss}`;
}

export function createLaunchAnim(ctx) {
  const { booster, ship, plumeB, plumeS, plasma, smoke, boiloff, earth, dome, water, applyCam, view, dirtyFn, shakeFn } = ctx;

  const S = { playing: false, t: -12, dur: 195, free: !!ctx.free, ended: false };

  /* ------------------------------------------------------------------ HUD */
  const hud = {};
  function buildHud() {
    if (hud.root) return;
    const root = document.createElement('div');
    root.id = 'launchHud';
    root.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:40;display:none;font-family:Segoe UI,Arial,sans-serif;color:#fff';
    const chip = (css) => {
      const d = document.createElement('div');
      d.style.cssText = css + ';background:rgba(8,10,14,.55);padding:6px 14px;border-radius:4px;letter-spacing:.14em';
      root.appendChild(d);
      return d;
    };
    hud.phase = chip('position:absolute;top:18px;left:50%;transform:translateX(-50%);font-size:15px;font-weight:600');
    hud.clock = chip('position:absolute;left:26px;bottom:22px;font-family:Consolas,monospace;font-size:44px;font-weight:700;letter-spacing:.06em');
    hud.alt = chip('position:absolute;right:26px;bottom:96px;font-family:Consolas,monospace;font-size:20px;text-align:right;min-width:170px');
    hud.spd = chip('position:absolute;right:26px;bottom:34px;font-family:Consolas,monospace;font-size:20px;text-align:right;min-width:170px');
    hud.count = document.createElement('div');
    hud.count.style.cssText =
      'position:absolute;top:34%;left:50%;transform:translateX(-50%);font-family:Consolas,monospace;font-size:72px;font-weight:700;color:#ff5a3c;text-shadow:0 0 18px rgba(255,90,60,.6)';
    root.appendChild(hud.count);
    hud.bar = document.createElement('div');
    hud.bar.style.cssText = 'position:absolute;bottom:0;left:0;height:3px;width:0;background:#ff5a3c';
    root.appendChild(hud.bar);
    // free-cam toggle: the only interactive HUD element
    hud.cam = chip(
      'position:absolute;top:18px;left:18px;font-size:12px;font-weight:600;pointer-events:auto;cursor:pointer;user-select:none'
    );
    hud.cam.onclick = () => setFree(!S.free);
    // playback cluster: play/pause + restart, centered above the progress bar
    hud.play = chip(
      'position:absolute;bottom:18px;left:50%;transform:translateX(-50%) translateX(-52px);font-size:13px;font-weight:600;pointer-events:auto;cursor:pointer;user-select:none'
    );
    hud.play.onclick = () => (S.playing ? doPause() : doPlay());
    hud.restart = chip(
      'position:absolute;bottom:18px;left:50%;transform:translateX(-50%) translateX(52px);font-size:13px;font-weight:600;pointer-events:auto;cursor:pointer;user-select:none'
    );
    hud.restart.onclick = doRestart;
    // end-of-mission overlay
    hud.replay = chip(
      'position:absolute;top:42%;left:50%;transform:translateX(-50%);font-size:24px;font-weight:700;pointer-events:auto;cursor:pointer;user-select:none;display:none;padding:12px 26px;border-radius:6px;border:1px solid rgba(255,90,60,.55);background:rgba(8,10,14,.78);letter-spacing:.18em'
    );
    hud.replay.onclick = doRestart;
    // mission title + engine status line
    hud.title = chip(
      'position:absolute;top:18px;right:18px;font-size:12px;font-weight:700'
    );
    hud.eng = chip(
      'position:absolute;right:26px;bottom:150px;font-family:Consolas,monospace;font-size:15px;min-width:170px;text-align:right'
    );
    // throttle bar (vertical, right edge)
    hud.thBar = document.createElement('div');
    hud.thBar.style.cssText = 'position:absolute;right:14px;bottom:196px;width:10px;height:120px;background:rgba(255,255,255,.14);border-radius:5px';
    hud.thFill = document.createElement('div');
    hud.thFill.style.cssText = 'position:absolute;bottom:0;left:0;right:0;background:#ff5a3c;border-radius:5px;transition:none';
    hud.thBar.appendChild(hud.thFill);
    root.appendChild(hud.thBar);
    // click-to-scrub strip over the progress bar
    hud.scrub = document.createElement('div');
    hud.scrub.style.cssText = 'position:absolute;bottom:0;left:0;right:0;height:16px;pointer-events:auto;cursor:pointer';
    hud.scrub.addEventListener('pointerdown', (e) => scrubTo(e.clientX));
    root.appendChild(hud.scrub);
    document.body.appendChild(root);
    hud.root = root;
  }

  function setFree(v) {
    S.free = v;
    if (hud.cam) hud.cam.textContent = v ? 'CAM · FREE — drag to orbit, scroll to zoom' : 'CAM · AUTO CINEMATIC';
  }

  function seekTo(t) {
    S.t = Math.min(Math.max(t, -12), S.dur);
    S.ended = S.t >= S.dur - 0.01;
    apply(S.t);
  }

  function syncPlay() {
    if (hud.play) hud.play.textContent = S.playing ? '❚❚ PAUSE' : '▶ PLAY';
  }

  function doPlay() {
    buildHud();
    hud.root.style.display = 'block';
    if (S.t >= S.dur) seekTo(-12);
    S.ended = false;
    S.playing = true;
    syncPlay();
    dirtyFn();
  }

  function doPause() {
    S.playing = false;
    syncPlay();
    dirtyFn();
  }

  function doRestart() {
    seekTo(-12);
    S.ended = false;
    S.playing = true;
    syncPlay();
    dirtyFn();
  }

  function scrubTo(clientX) {
    const f = Math.min(Math.max(clientX / window.innerWidth, 0), 1);
    doPause();
    seekTo(-12 + f * (S.dur + 12));
  }

  function updateHud(t, b, s, pi) {
    hud.phase.textContent = PHASES[pi][1];
    hud.title.textContent = 'SPACEX · STARSHIP FLIGHT TEST';
    const focus = PHASES[pi][2] === 'ship' ? s : b;
    hud.clock.textContent = fmtClock(focus.mt);
    hud.alt.textContent = `ALTITUDE ${(focus.alt / 1000).toFixed(1)} km`;
    hud.spd.textContent = `SPEED ${Math.round(focus.kmh).toLocaleString()} km/h`;
    const shipFocused = PHASES[pi][2] === 'ship';
    const thr = shipFocused ? s.thr : b.thr;
    hud.eng.textContent = `${shipFocused ? 'SHIP · 6 ENGINES' : 'BOOSTER · 33 ENGINES'} · ${thr > 0.9 ? 'FULL THRUST' : thr > 0.02 ? 'THROTTLE' : 'OFF'}`;
    hud.thFill.style.height = `${Math.round(thr * 100)}%`;
    const cdown = t < 0;
    hud.count.style.display = cdown ? 'block' : 'none';
    if (cdown) hud.count.textContent = fmtClock(t);
    hud.bar.style.width = `${((t + 12) / (S.dur + 12)) * 100}%`;
  }

  /* ------------------------------------------------------------- sampling */
  function vehicleAt(track, t) {
    const v = sample(track, t);
    return { east: v[0], alt: v[1], pitch: v[2], thr: v[3], mt: v[4], kmh: v[5] };
  }

  function camAt(t) {
    let i = 1;
    while (i < CAMS.length - 1 && CAMS[i][0] <= t) i++;
    const a = CAMS[Math.max(0, i - 1)];
    const b = CAMS[i];
    const pa = a[1];
    const pb = b[1];
    // a cut key holds the previous params until its own timestamp, then the
    // camera jumps — that's how the film switches shots mid-flight
    if (pb.cut && t < b[0]) {
      const out = { ...pa };
      if (pa.follow) {
        const v = vehicleAt(pa.follow === 'ship' ? SHIP : BOOSTER, t);
        out.tx = v.east;
        out.tz = 0;
        out.look = Math.max(v.alt, 12); // the hold must keep tracking its vehicle
      }
      return out;
    }
    const u = smooth(Math.min(Math.max((t - a[0]) / Math.max(b[0] - a[0], 1e-6), 0), 1));
    const out = {};
    for (const k of ['az', 'el', 'dist', 'look', 'fov']) out[k] = lerp(pa[k], pb[k], u);
    const follow = pb.follow || pa.follow;
    const track = follow === 'ship' ? SHIP : BOOSTER;
    if (follow) {
      const v = vehicleAt(track, t);
      out.tx = v.east;
      out.tz = 0;
      out.look = Math.max(v.alt, 12); // aim at the vehicle itself
    } else {
      out.tx = lerp(pa.tx, pb.tx, u);
      out.tz = lerp(pa.tz, pb.tz, u);
    }
    return out;
  }

  /* ------------------------------------------------------- state (pure fn) */
  function apply(t) {
    S.t = t;
    const b = vehicleAt(BOOSTER, t);
    const s = vehicleAt(SHIP, t);

    booster.position.set(b.east, b.alt, 0);
    booster.rotation.z = -b.pitch * D2R;
    plumeB.setPlume(b.alt, b.thr, {
      start: t <= 0 ? 0 : Math.min(t / 2.2, 1), // 33-engine ignition sequence
      flick: t,
    });

    if (t < 100) {
      // pre-separation the ship rides the booster: its base sits BOOSTER_H
      // (71 m) along the STACK's tilted axis. Rotating each group about its
      // own origin leaves a vertical offset that visually tears the stack
      // apart as pitch grows (the early-separation bug).
      const pr = b.pitch * D2R;
      ship.group.position.set(b.east + 71 * Math.sin(pr), b.alt + 71 * Math.cos(pr), 0);
      ship.group.rotation.z = -b.pitch * D2R;
    } else {
      ship.group.position.set(s.east, s.alt, 0);
      ship.group.rotation.z = -s.pitch * D2R;
    }
    plumeS.setPlume(s.alt, s.thr, {
      start: t <= 100 ? 0 : Math.min((t - 100) / 1.5, 1),
      flick: t,
    });
    if (boiloff) {
      boiloff.setBoiloff(t < -8 ? 0 : t < -3 ? (t + 8) / 5 : t < 8 ? 1 - Math.max(0, (t - 4) / 6) : 0);
    }
    if (shakeFn) shakeFn(t);

    // plasma ramps in over entry interface and dies as the burn starts
    const pf = t < 158 ? 0 : t < 172 ? Math.min(1, (t - 158) / 6) : t < 180 ? 1 - (t - 172) / 10 : 0;
    plasma.setPlasma(Math.max(0, pf) * (s.thr > 0 ? 0.3 : 1));

    // pad steam: builds during count, dies as the vehicle clears the area
    const fade = t < -8 ? 0 : t < -3 ? (t + 8) / 5 : t < 70 ? 1 : Math.max(0, 1 - (t - 70) / 25);
    smoke.setFade(fade);

    const pi = (() => {
      let i = 0;
      while (i + 1 < PHASES.length && PHASES[i + 1][0] <= t) i++;
      return i;
    })();

    if (S.free) {
      // free cam: the look target stays locked to the focused vehicle while
      // az/el/dist/fov stay under the user's orbit controls
      const pos = PHASES[pi][2] === 'ship' ? s : b;
      view.tx = pos.east;
      view.tz = 0;
      view.look = Math.max(pos.alt, 12);
      applyCam();
    } else {
      const c = camAt(t);
      Object.assign(view, c);
      applyCam();
    }

    // planet handoff: above ~15 km the flat world cross-fades to the Earth
    // sphere (1/10 scale — curvature reads dramatically at 100 km)
    if (earth) {
      const focusAlt = Math.max(b.alt, s.alt);
      const f = Math.min(Math.max((focusAlt - 15000) / 20000, 0), 1);
      const fade = f * f * (3 - 2 * f);
      earth.setFade(fade, t);
      if (dome) {
        dome.material.uniforms.uOpacity.value = 1 - fade;
        dome.visible = fade < 0.999;
      }
      if (water) {
        water.traverse((o) => {
          if (o.isMesh && o.material) {
            o.material.transparent = true;
            o.material.opacity = 1 - fade;
          }
        });
      }
    }

    if (hud.root) updateHud(t, b, s, pi);
    dirtyFn();
  }

  buildHud();
  hud.root.style.display = 'none';
  setFree(S.free);
  // NOTE: no apply() here — the constructor runs before main.js creates the
  // camera; the first seek/tick applies state.

  const api = {
    play() {
      buildHud();
      hud.root.style.display = 'block';
      S.playing = true;
      if (S.t >= S.dur) this.seek(-12);
      dirtyFn();
    },
    pause() {
      S.playing = false;
      dirtyFn();
    },
    seek(t) {
      S.t = Math.min(Math.max(t, -12), S.dur);
      apply(S.t);
    },
    stop() {
      S.playing = false;
      hud.root.style.display = 'none';
      this.seek(-12);
    },
    setFree,
    state: S,
  };

  if (ctx.autoplay) setTimeout(() => api.play(), 300); // after init creates the camera

  return {
    state: S,
    api,
    tick(dt) {
      if (!S.playing) return;
      const t = S.t + dt;
      if (t >= S.dur) {
        apply(S.dur);
        S.playing = false;
        return;
      }
      apply(t);
    },
  };
}

