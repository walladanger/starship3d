/* Procedural Starship + Super Heavy, built to flight-vehicle proportions.
 *
 * Coordinate frame: Y up, ground at y=0, +Z is the ship's windward (belly)
 * centreline, so azimuth 0 looks at the heat shield.  Units are metres.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HEX_PATCH } from './materials.js';
import { buildStarbase } from './site.js';
import { buildPlume, buildPadSmoke, buildPlasma, buildBoiloff } from './launchfx.js';
import { buildEarth } from './earth.js';

export const R = 4.5; // vehicle radius (9 m diameter)
export const OLM_TOP = 18.0; // orbital launch mount table height
export const BOOSTER_H = 71.0; // Super Heavy, base to top of hot-stage ring
export const SHIP_H = 50.3; // Ship, engine skirt to nose tip
export const SHIP_BASE = OLM_TOP + BOOSTER_H; // 89.0
export const STACK_TOP = SHIP_BASE + SHIP_H; // 139.3

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

/* --------------------------------------------------------------- helpers */

function mark(m, cast = true, recv = true) {
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function cyl(rt, rb, h, seg, mat, open = false) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat);
}

/* Merge pre-transformed geometries sharing one material into a single mesh. */
function merged(geos, mat, name) {
  const norm = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.Mesh(mergeGeometries(norm), mat);
  out.name = name;
  return mark(out);
}

/* Barrel section with weld-seam UVs (one texture tile per 1.83 m ring). */
function barrel(y0, y1, r, mat, seg = 96, seam = 1.83, thetaStart = 0, thetaLen = TAU) {
  const h = y1 - y0;
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true, thetaStart, thetaLen);
  scaleUV(g, 1, h / seam);
  const m = new THREE.Mesh(g, mat);
  m.position.y = (y0 + y1) / 2;
  return mark(m);
}

/* Tangent-ogive nose profile. r(y) and dr/dy for a nose starting at yBase. */
function ogive(yBase, L, rBase) {
  const rho = (rBase * rBase + L * L) / (2 * rBase);
  const rAt = (y) => {
    const x = Math.min(Math.max(y - yBase, 0), L);
    return Math.max(Math.sqrt(Math.max(rho * rho - x * x, 0)) + rBase - rho, 0);
  };
  const slopeAt = (y) => {
    const x = Math.min(Math.max(y - yBase, 0), L);
    const s = Math.sqrt(Math.max(rho * rho - x * x, 1e-6));
    return -x / s;
  };
  return { yBase, L, rBase, rAt, slopeAt, rho };
}

/* ---------------------------------------------------------------- engines */

function heatTint(y, bellLen) {
  const t = Math.min(1, Math.max(0, y / bellLen));
  const stops = [
    [0.0, '#c8ccd1'],
    [0.34, '#d0ccc0'],
    [0.52, '#c9b48e'],
    [0.68, '#b092ae'],
    [0.82, '#7d8cb4'],
    [1.0, '#55627f'],
  ];
  let a = stops[0];
  let b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i][0] && t <= stops[i + 1][0]) {
      a = stops[i];
      b = stops[i + 1];
      break;
    }
  }
  const f = (t - a[0]) / Math.max(b[0] - a[0], 1e-6);
  return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), f);
}

function makeEngine(MAT, exitR, bellLen, rich = true) {
  const g = new THREE.Group();
  const N = 26;
  const rOf = (t) => 0.17 + (exitR - 0.17) * Math.pow(1 - t, 1.55);
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(new THREE.Vector2(rOf(t), t * bellLen));
  }
  const outerG = new THREE.LatheGeometry(pts, 56);
  const pos = outerG.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(heatTint(pos.getY(i), bellLen));
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  outerG.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const outer = mark(new THREE.Mesh(outerG, MAT.nozzle));
  g.add(outer);

  // inner wall, darker and slightly offset
  const innerPts = pts.map((p) => new THREE.Vector2(Math.max(p.x - 0.05, 0.02), p.y + 0.03));
  const inner = new THREE.Mesh(new THREE.LatheGeometry(innerPts, 48), MAT.nozzleInner);
  g.add(inner);

  // exit lip
  const lip = mark(new THREE.Mesh(new THREE.TorusGeometry(exitR - 0.012, 0.028, 6, 64), MAT.engine));
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.01;
  g.add(lip);

  // throat + chamber
  const throat = mark(cyl(0.195, 0.185, 0.16, 24, MAT.engine));
  throat.position.y = bellLen + 0.02;
  g.add(throat);

  const chamber = mark(cyl(0.28, 0.2, 0.52, 24, MAT.darkSteel));
  chamber.position.y = bellLen + 0.33;
  g.add(chamber);

  const dome = mark(new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 12, 0, TAU, 0, 1.6), MAT.engine));
  dome.position.y = bellLen + 0.58;
  g.add(dome);

  if (rich) {
    // twin turbopumps
    for (const s of [-1, 1]) {
      const tp = mark(cyl(0.15, 0.19, 0.44, 18, MAT.darkSteel));
      tp.position.set(s * 0.32, bellLen + 0.34, s * 0.06);
      tp.rotation.z = s * 0.16;
      g.add(tp);
      const cap = mark(cyl(0.11, 0.15, 0.1, 14, MAT.engine));
      cap.position.set(s * 0.36, bellLen + 0.58, s * 0.06);
      g.add(cap);
      // feed line into the chamber
      const pipe = mark(cyl(0.055, 0.055, 0.42, 10, MAT.greySteel));
      pipe.position.set(s * 0.2, bellLen + 0.44, s * 0.1);
      pipe.rotation.z = s * 0.9;
      g.add(pipe);
    }
    // gimbal block
    const gim = mark(box(0.3, 0.22, 0.3, MAT.darkSteel));
    gim.position.y = bellLen + 0.72;
    g.add(gim);
    const pin = mark(cyl(0.085, 0.085, 0.46, 12, MAT.greySteel));
    pin.rotation.z = Math.PI / 2;
    pin.position.y = bellLen + 0.84;
    g.add(pin);
  }
  return g;
}

/* --------------------------------------------------------------- grid fin */

function makeGridFin(MAT) {
  const g = new THREE.Group();
  const W = 2.55;
  const H = 4.5;
  const T = 0.34;
  const bar = 0.045;

  for (let i = 0; i <= 8; i++) {
    const x = (i / 8) * W;
    const m = mark(box(bar, H, T, MAT.structure));
    m.position.set(x, 0, 0);
    g.add(m);
  }
  for (let j = 0; j <= 9; j++) {
    const y = -H / 2 + (j / 9) * H;
    const m = mark(box(W, bar, T, MAT.structure));
    m.position.set(W / 2, y, 0);
    g.add(m);
  }
  // perimeter frame
  const frame = [
    [W, 0.17, 0, -H / 2],
    [W, 0.17, 0, H / 2],
    [0.17, H, 0, 0],
  ];
  const f1 = mark(box(W + 0.1, 0.17, T + 0.06, MAT.structure));
  f1.position.set(W / 2, -H / 2, 0);
  g.add(f1);
  const f2 = f1.clone();
  f2.position.y = H / 2;
  g.add(f2);
  const f3 = mark(box(0.17, H, T + 0.06, MAT.structure));
  f3.position.set(0, 0, 0);
  g.add(f3);
  const f4 = f3.clone();
  f4.position.x = W;
  g.add(f4);
  void frame;
  return g;
}

/* ------------------------------------------------------------- heat shield */

function tileField(group, MAT, rng, opts) {
  const { yStart, yEnd, rAt, slopeAt, azHalf, hexR = 0.168 } = opts;
  const dx = Math.sqrt(3) * hexR;
  const ds = 1.5 * hexR;

  const items = [];
  const pos = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const qs = new THREE.Quaternion();
  const scl = new THREE.Vector3(1, 1, 1);
  const m4 = new THREE.Matrix4();

  let y = yStart;
  let row = 0;
  while (y <= yEnd) {
    const r = rAt(y);
    if (r < 0.55) break;
    const arc = 2 * azHalf * r;
    const n = Math.floor(arc / dx);
    if (n < 3) break;
    const dTh = (2 * azHalf) / n;
    const off = row % 2 ? dTh * 0.5 : 0;
    const sl = slopeAt ? slopeAt(y) : 0;

    for (let i = 0; i < n; i++) {
      const th = -azHalf + off + i * dTh + dTh * 0.5;
      if (Math.abs(th) > azHalf * 0.99) continue;
      // a few positions ship with the tile missing — bare tank wall shows
      if (rng() < 0.007) continue;
      const st = Math.sin(th);
      const ct = Math.cos(th);
      pos.set(r * st, y, r * ct);
      nrm.set(st, -sl, ct).normalize();
      pos.addScaledVector(nrm, 0.042);
      // a touch of build tolerance so the skin does not read as a perfect grid
      pos.x += (rng() - 0.5) * 0.004;
      pos.y += (rng() - 0.5) * 0.004;
      pos.z += (rng() - 0.5) * 0.004;
      q.setFromUnitVectors(up, nrm);
      qs.setFromAxisAngle(up, (rng() - 0.5) * 0.03);
      q.multiply(qs);
      m4.compose(pos, q, scl);
      items.push(m4.clone());
    }
    y += ds / Math.sqrt(1 + sl * sl);
    row++;
  }

  const geo = new THREE.CylinderGeometry(hexR * 0.995, hexR * 0.975, 0.028, 6, 1);
  const mesh = new THREE.InstancedMesh(geo, MAT.tile, items.length);
  mesh.name = "tileGeo";
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const col = new THREE.Color();
  const base = new THREE.Color('#313338'); // flight tiles: black that still reads under AgX
  const greyTile = new THREE.Color('#3c3d41'); // replacement tiles
  const scorch = new THREE.Color('#7a5230'); // coppery re-entry staining
  for (let i = 0; i < items.length; i++) {
    mesh.setMatrixAt(i, items[i]);
    const roll = rng();
    if (roll < 0.02) {
      col.copy(greyTile);
    } else {
      const v = 0.75 + rng() * 0.5;
      col.setRGB(base.r * v, base.g * v, base.b * v);
      // a few tiles already show re-entry scorching
      if (roll > 0.99) col.lerp(scorch, 0.15 + rng() * 0.2);
    }
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ booster */

function buildBooster(MAT, rng) {
  const g = new THREE.Group();
  const base = 0;
  const top = BOOSTER_H; // 71
  const hotBottom = 68.6;

  // ---- engine skirt and tank barrel
  g.add(barrel(base - 0.02, 2.5, 4.515, MAT.hull));
  g.add(barrel(2.5, hotBottom, R, MAT.hull));
  const skirtLip = mark(new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.055, 6, 96), MAT.structure));
  skirtLip.rotation.x = Math.PI / 2;
  skirtLip.position.y = 0.04;
  g.add(skirtLip);

  // ---- engine section stiffeners
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU + 0.13;
    const r = box(0.075, 3.1, 0.05, MAT.structure);
    r.position.set((R + 0.02) * Math.sin(a), 1.6, (R + 0.02) * Math.cos(a));
    r.rotation.y = a;
    g.add(mark(r));
  }

  // ---- hot-stage ring: two bands joined by a vent band of vertical slots
  // (flight reference: dozens of thin bars, not a few chunky posts)
  const hsTop = top;
  g.add(barrel(hotBottom, hotBottom + 0.5, 4.5, MAT.structure));
  g.add(barrel(hsTop - 0.45, hsTop, 4.5, MAT.structure));
  for (let i = 0; i < 66; i++) {
    const a = (i / 66) * TAU;
    const p = box(0.14, hsTop - hotBottom - 0.95, 0.3, MAT.structure);
    p.position.set(4.36 * Math.sin(a), (hsTop + hotBottom) / 2, 4.36 * Math.cos(a));
    p.rotation.y = a;
    g.add(mark(p));
  }
  // dark interior so the ring does not read as see-through
  const inner = mark(cyl(4.16, 4.16, hsTop - hotBottom, 64, MAT.engineDark, true));
  inner.position.y = (hsTop + hotBottom) / 2;
  g.add(inner);
  const rim = mark(new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.07, 8, 96), MAT.structure));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = hsTop - 0.02;
  g.add(rim);

  // ---- grid fins + actuator fairings
  for (let i = 0; i < 4; i++) {
    const a = (45 + i * 90) * D2R;
    const fair = box(1.5, 3.4, 0.75, MAT.structure);
    fair.position.set((R + 0.2) * Math.sin(a), 64.4, (R + 0.2) * Math.cos(a));
    fair.rotation.y = a;
    g.add(mark(fair));
    const collar = mark(cyl(0.42, 0.5, 0.9, 16, MAT.darkSteel));
    collar.position.set((R + 0.05) * Math.sin(a), 67.2, (R + 0.05) * Math.cos(a));
    g.add(collar);

    const fin = makeGridFin(MAT);
    const holder = new THREE.Group();
    holder.position.set(4.5 * Math.sin(a), 64.6, 4.5 * Math.cos(a));
    holder.rotation.y = a - Math.PI / 2; // local +X points radially outward
    holder.add(fin);
    g.add(holder);
  }

  // ---- main raceway (leeward) plus two conduits
  const race = box(0.78, 64.4, 0.3, MAT.structure);
  race.position.set(0, 2.8 + 32.2, R + 0.13);
  const raceG = new THREE.Group();
  raceG.rotation.y = Math.PI;
  raceG.add(mark(race));
  for (let i = 0; i < 21; i++) {
    const y = 5 + i * 3.0;
    const c = box(0.9, 0.16, 0.42, MAT.darkSteel);
    c.position.set(0, y, R + 0.16);
    raceG.add(mark(c));
  }
  g.add(raceG);

  for (const az of [158, 202]) {
    const a = az * D2R;
    const pipe = mark(cyl(0.075, 0.075, 62, 10, MAT.greySteel));
    pipe.position.set((R + 0.1) * Math.sin(a), 34, (R + 0.1) * Math.cos(a));
    g.add(pipe);
  }

  // ---- access panels, vents, umbilical plate
  const plates = [
    [102, 58, 1.5, 2.2, 0.1],
    [104, 33, 1.1, 1.6, 0.1],
    [250, 20, 1.7, 1.2, 0.1],
    [286, 47, 1.2, 1.9, 0.1],
  ];
  for (const [az, y, w, h, d] of plates) {
    const a = az * D2R;
    const p = box(w, h, d, MAT.darkSteel);
    p.position.set((R + 0.02) * Math.sin(a), y, (R + 0.02) * Math.cos(a));
    p.rotation.y = a;
    g.add(mark(p));
  }
  for (const [az, y] of [[120, 66], [300, 66], [75, 12]]) {
    const a = az * D2R;
    const hood = box(0.9, 0.55, 0.5, MAT.darkSteel);
    hood.position.set((R + 0.1) * Math.sin(a), y, (R + 0.1) * Math.cos(a));
    hood.rotation.y = a;
    g.add(mark(hood));
  }

  // ---- 33 Raptors: 3 gimbaling centre, 10 mid, 20 outer
  const rings = [
    { n: 3, r: 0.98, tilt: true },
    { n: 10, r: 2.36, tilt: false },
    { n: 20, r: 3.44, tilt: false },
  ];
  const boosterEngine = makeEngine(MAT, 0.62, 2.12, false);
  for (const ring of rings) {
    for (let i = 0; i < ring.n; i++) {
      const a = (i / ring.n) * TAU + (ring.n === 3 ? Math.PI / 2 : 0.12);
      const e = boosterEngine.clone();
      e.position.set(ring.r * Math.sin(a), 0.02, ring.r * Math.cos(a));
      if (ring.tilt) {
        e.rotation.z = 0.035 * Math.cos(a);
        e.rotation.x = -0.035 * Math.sin(a);
      }
      e.rotation.y = a;
      g.add(e);
    }
  }
  void rng;
  return g;
}

/* --------------------------------------------------------------------- ship */

function buildShip(MAT, rng) {
  const g = new THREE.Group();
  const skirtTop = 2.0;
  const noseBase = 35.7;
  const L = SHIP_H - noseBase; // 14.6
  const nose = ogive(noseBase, L, R);

  g.add(barrel(-0.02, skirtTop, 4.52, MAT.hull));
  g.add(barrel(skirtTop, noseBase, R, MAT.hull));

  // nose cone
  const pts = [];
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const y = noseBase + (i / N) * L;
    pts.push(new THREE.Vector2(Math.max(nose.rAt(y), 0.012), y));
  }
  const noseG = new THREE.LatheGeometry(pts, 110);
  scaleUV(noseG, 1, L / 1.83);
  g.add(mark(new THREE.Mesh(noseG, MAT.hull)));

  // engine skirt stiffeners + base ring
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + 0.1;
    const r = box(0.07, 2.4, 0.05, MAT.structure);
    r.position.set((R + 0.02) * Math.sin(a), 1.1, (R + 0.02) * Math.cos(a));
    r.rotation.y = a;
    g.add(mark(r));
  }

  // ---- heat shield: dark backing + ~8k conformal tiles
  const azHalf = 87 * D2R;
  const backing = new THREE.Mesh(
    new THREE.CylinderGeometry(R + 0.004, R + 0.004, noseBase - 2.2, 96, 1, true, -azHalf, 2 * azHalf),
    MAT.tileBacking
  );
  backing.position.y = (noseBase + 2.2) / 2;
  g.add(backing);

  const noseBacking = new THREE.Mesh(
    new THREE.LatheGeometry(
      pts.filter((p) => p.y >= noseBase).map((p) => new THREE.Vector2(p.x + 0.004, p.y)),
      96,
      -azHalf,
      2 * azHalf
    ),
    MAT.tileBacking
  );
  g.add(noseBacking);

  const t1 = tileField(g, MAT, rng, {
    yStart: 2.25,
    yEnd: noseBase,
    rAt: () => R,
    slopeAt: null,
    azHalf,
  });
  const t2 = tileField(g, MAT, rng, {
    yStart: noseBase,
    yEnd: SHIP_H - 0.15,
    rAt: nose.rAt,
    slopeAt: nose.slopeAt,
    azHalf,
  });

  // ---- distance LOD: the same tile field as a mipmapped texture shell.
  // Real tile geometry aliases into noise once a tile is under ~4 px, so wide
  // shots use this and only close-ups switch the instanced tiles back on.
  const shell = new THREE.Group();
  shell.name = "tileShell";
  const bodyArc = 2 * azHalf * R;
  const bodyH = noseBase - 2.2;
  const shellBodyGeo = new THREE.CylinderGeometry(
    R + 0.055,
    R + 0.055,
    bodyH,
    96,
    1,
    true,
    -azHalf,
    2 * azHalf
  );
  scaleUV(shellBodyGeo, bodyArc / HEX_PATCH.w, bodyH / HEX_PATCH.h);
  const shellBody = new THREE.Mesh(shellBodyGeo, MAT.tileFar);
  shellBody.name = "tileShell";
  shellBody.position.y = (noseBase + 2.2) / 2;
  shell.add(mark(shellBody));

  const nosePts = pts.filter((p) => p.y >= noseBase).map((p) => new THREE.Vector2(p.x + 0.055, p.y));
  let arcLen = 0;
  for (let i = 1; i < nosePts.length; i++) {
    arcLen += Math.hypot(nosePts[i].x - nosePts[i - 1].x, nosePts[i].y - nosePts[i - 1].y);
  }
  const shellNoseGeo = new THREE.LatheGeometry(nosePts, 96, -azHalf, 2 * azHalf);
  scaleUV(shellNoseGeo, (2 * azHalf * R) / HEX_PATCH.w, arcLen / HEX_PATCH.h);
  const shellNose = mark(new THREE.Mesh(shellNoseGeo, MAT.tileFar));
  shellNose.name = "tileShell";
  shell.add(shellNose);

  g.add(shell);
  t1.visible = false;
  t2.visible = false;

  // tile field edge trims
  for (const s of [-1, 1]) {
    const a = s * azHalf;
    const trim = box(0.09, noseBase - 2.2, 0.16, MAT.blanket);
    trim.position.set((R + 0.05) * Math.sin(a), (noseBase + 2.2) / 2, (R + 0.05) * Math.cos(a));
    trim.rotation.y = a;
    g.add(mark(trim));
  }

  // ---- flaps: broad face fore/aft, plate extends radially outward
  function flap(azDeg, yc, chord, len) {
    const a = azDeg * D2R;
    const shape = new THREE.Shape();
    const ch = chord / 2;
    shape.moveTo(0.02, -ch);
    shape.lineTo(len * 0.9, -ch * 0.76);
    shape.quadraticCurveTo(len, -ch * 0.74, len, -ch * 0.5);
    shape.lineTo(len, ch * 0.5);
    shape.quadraticCurveTo(len, ch * 0.74, len * 0.9, ch * 0.76);
    shape.lineTo(0.02, ch);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.075,
      bevelSegments: 2,
      curveSegments: 10,
    });
    geo.translate(0, 0, -0.1);
    // broad faces face windward/leeward: windward side is black tile, the
    // leeward face and edges stay bare steel (ExtrudeGeometry mat index 0 =
    // the two flat faces)
    const m = mark(new THREE.Mesh(geo, [MAT.tileFar, MAT.hull]));
    const holder = new THREE.Group();
    holder.position.set(R * Math.sin(a), yc, R * Math.cos(a));
    holder.rotation.y = a - Math.PI / 2;
    holder.add(m);
    g.add(holder);

    // hinge fairing + root shield
    const hinge = box(0.42, chord * 0.92, 0.62, MAT.structure);
    hinge.position.set((R + 0.12) * Math.sin(a), yc, (R + 0.12) * Math.cos(a));
    hinge.rotation.y = a;
    g.add(mark(hinge));
    const blanket = box(0.1, chord * 1.06, 1.5, MAT.blanket);
    blanket.position.set((R + 0.02) * Math.sin(a), yc, (R + 0.02) * Math.cos(a));
    blanket.rotation.y = a;
    g.add(mark(blanket));
  }
  flap(90, 7.2, 6.2, 4.05);
  flap(-90, 7.2, 6.2, 4.05);
  flap(90, 36.6, 5.0, 3.5);
  flap(-90, 36.6, 5.0, 3.5);

  // ---- nose thrusters / vents
  for (const az of [104, -104]) {
    const a = az * D2R;
    const rr = nose.rAt(44.2);
    const pod = mark(cyl(0.26, 0.3, 0.8, 14, MAT.darkSteel));
    pod.position.set((rr - 0.1) * Math.sin(a), 44.2, (rr - 0.1) * Math.cos(a));
    pod.rotation.z = Math.PI / 2;
    pod.rotation.y = a;
    g.add(pod);
  }

  // ---- leeward conduit + hatch details
  const a0 = Math.PI;
  const pipe = mark(cyl(0.09, 0.09, 30, 10, MAT.greySteel));
  pipe.position.set((R + 0.08) * Math.sin(a0), 19, (R + 0.08) * Math.cos(a0));
  g.add(pipe);

  // ---- six engines: 3 sea level (centre) + 3 vacuum (outer)
  const sl = makeEngine(MAT, 0.62, 1.95, true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    const e = sl.clone();
    e.position.set(1.45 * Math.sin(a), 0.02, 1.45 * Math.cos(a));
    e.rotation.z = 0.03 * Math.cos(a);
    g.add(e);
  }
  const vac = makeEngine(MAT, 1.15, 3.15, true);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU - Math.PI / 2;
    const e = vac.clone();
    e.position.set(2.55 * Math.sin(a), 0.02, 2.55 * Math.cos(a));
    e.rotation.y = a;
    g.add(e);
  }

  const baseRing = mark(new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.05, 6, 96), MAT.structure));
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.04;
  g.add(baseRing);

  return { group: g, tiles: t1.count + t2.count, tileMeshes: [t1, t2], tileShell: shell };
}

/* ------------------------------------------------------------ launch mount */

function buildOLM(MAT) {
  const g = new THREE.Group();
  const top = OLM_TOP;
  const thick = 2.5;

  // concrete plinth
  const plinth = mark(cyl(17.5, 18.5, 1.2, 6, MAT.blast));
  plinth.position.y = 0.6;
  g.add(plinth);

  // hexagonal steel table with a circular throat
  const hexR = 11.6;
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    const x = hexR * Math.cos(a);
    const y = hexR * Math.sin(a);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 7.55, 0, TAU, true);
  shape.holes.push(hole);
  const tableGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 48,
  });
  const table = mark(new THREE.Mesh(tableGeo, MAT.structure));
  table.rotation.x = -Math.PI / 2;
  table.position.y = top - thick;
  g.add(table);

  // table top ring + vehicle support cradle
  const ring = mark(cyl(11.75, 11.75, 0.3, 6, MAT.structure, true));
  ring.position.y = top - 0.15;
  g.add(ring);
  const cradle = mark(cyl(5.35, 5.1, 0.9, 64, MAT.structure, true));
  cradle.position.y = top - 0.45;
  g.add(cradle);

  // 20 hold-down clamps around the support ring (photo ref: pairs of chunky
  // jaws every few degrees — they let go at T-0)
  const clamps = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + 0.13;
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.62), MAT.darkSteel);
    c.position.set(5.75 * Math.cos(a), top - 0.3, 5.75 * Math.sin(a));
    c.rotation.y = -a;
    c.updateMatrix();
    clamps.push(c.geometry.clone().applyMatrix4(c.matrix));
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.5), MAT.greySteel);
    jaw.position.set((5.75 + 0.42) * Math.cos(a), top + 0.05, (5.75 + 0.42) * Math.sin(a));
    jaw.rotation.y = -a;
    jaw.updateMatrix();
    clamps.push(jaw.geometry.clone().applyMatrix4(jaw.matrix));
  }
  g.add(merged(clamps, MAT.darkSteel, 'holddownClamps'));

  // six legs + bracing
  const legTopR = 10.4;
  const legBotR = 13.2;
  const legTopY = top - thick;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    const p0 = new THREE.Vector3(legTopR * Math.cos(a), legTopY, legTopR * Math.sin(a));
    const p1 = new THREE.Vector3(legBotR * Math.cos(a), 1.0, legBotR * Math.sin(a));
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dir = p1.clone().sub(p0);
    const len = dir.length();
    const leg = mark(box(2.0, len, 2.0, MAT.structure));
    leg.position.copy(mid);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    g.add(leg);
    // foot
    const foot = mark(box(2.9, 0.8, 2.9, MAT.structure));
    foot.position.set(p1.x, 1.0, p1.z);
    g.add(foot);
    // knee brace back to the table centre
    const kp0 = new THREE.Vector3(legTopR * 0.55 * Math.cos(a), top - thick - 0.6, legTopR * 0.55 * Math.sin(a));
    const kp1 = new THREE.Vector3(p1.x, 6.2, p1.z);
    const kmid = kp0.clone().add(kp1).multiplyScalar(0.5);
    const kd = kp1.clone().sub(kp0);
    const knee = mark(box(0.7, 0.7, kd.length(), MAT.structure));
    knee.position.copy(kmid);
    knee.lookAt(kp1);
    g.add(knee);
  }

  // flame bucket under the table
  const bucket = mark(cyl(8.3, 4.6, 7.4, 44, MAT.darkSteel, true));
  bucket.position.y = 4.9;
  g.add(bucket);
  const bucketBase = mark(cyl(4.7, 5.6, 1.0, 44, MAT.darkSteel));
  bucketBase.position.y = 0.9;
  g.add(bucketBase);
  // horizontal bracing rings between legs
  for (const [yy, rr] of [[6.0, 12.0], [11.6, 11.1]]) {
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * TAU + Math.PI / 6 + 0.06;
      const a1 = ((i + 1) / 6) * TAU + Math.PI / 6 - 0.06;
      const p0 = new THREE.Vector3(rr * Math.cos(a0), yy, rr * Math.sin(a0));
      const p1 = new THREE.Vector3(rr * Math.cos(a1), yy, rr * Math.sin(a1));
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const dir = p1.clone().sub(p0);
      const br = mark(box(0.5, 0.5, dir.length(), MAT.structure));
      br.position.copy(mid);
      br.lookAt(p1);
      g.add(br);
    }
  }
  // deluge manifold
  const del = mark(new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.42, 8, 64), MAT.darkSteel));
  del.rotation.x = Math.PI / 2;
  del.position.y = 14.2;
  g.add(del);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const nozzle = mark(cyl(0.14, 0.22, 0.7, 10, MAT.darkSteel));
    nozzle.position.set(8.6 * Math.cos(a), 13.7, 8.6 * Math.sin(a));
    g.add(nozzle);
  }

  // hold-down clamps at the cradle
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.PI / 6;
    const cl = new THREE.Group();
    const body = mark(box(1.0, 1.5, 1.0, MAT.darkSteel));
    body.position.y = 0.6;
    cl.add(body);
    const arm = mark(box(0.5, 0.5, 1.5, MAT.darkSteel));
    arm.position.set(0, 1.15, -0.55);
    cl.add(arm);
    cl.position.set(5.6 * Math.cos(a), top - 0.1, 5.6 * Math.sin(a));
    cl.rotation.y = -a + Math.PI / 2;
    g.add(cl);
  }

  return g;
}

/* ------------------------------------------------------------------- world */

export function buildWorld(MAT, rng, opts = {}) {
  const root = new THREE.Group();

  root.add(buildStarbase(MAT, rng));

  const olm = buildOLM(MAT);
  root.add(olm);

  const booster = buildBooster(MAT, rng);
  if (opts.catch) {
    // booster hangs in the chopstick cradle: arms at 96 m sit just under the
    // hot-stage ring (booster spans 27.5..98.5 m); the ship stays off-stage
    booster.position.y = 27.5;
  } else if (opts.launch) {
    // just cleared the mount: flame column down into the deluge steam
    booster.position.y = OLM_TOP + 70;
  } else {
    booster.position.y = OLM_TOP;
  }
  root.add(booster);

  const ship = buildShip(MAT, rng);
  if (!opts.catch) {
    ship.group.position.y = SHIP_BASE + (opts.launch ? 70 : 0);
    root.add(ship.group);
  }

  // flight FX ride with the vehicle; only attached in launch/anim builds so
  // the default GLB stays clean (glTF has no per-node visibility, so hidden
  // cones would come back to life in Blender)
  let plumeB = null;
  let plumeS = null;
  let plasma = null;
  let smoke = null;
  let boiloff = null;
  let earth = null;
  if (opts.launch || opts.anim) {
    plumeB = buildPlume(MAT, rng, 1);
    plumeS = buildPlume(MAT, rng, 0.55);
    plasma = buildPlasma(MAT);
    boiloff = buildBoiloff(MAT, rng);
    booster.add(plumeB.group);
    ship.group.add(plumeS.group);
    ship.group.add(plasma.group);
    booster.add(boiloff.group); // rides the stack; wispy pre-launch vent
    smoke = buildPadSmoke(MAT, rng);
    root.add(smoke.group);
    if (opts.launch) {
      plumeB.setPlume(2000, 1);
      plumeS.setPlume(2000, 1);
      smoke.setFade(1);
    } else {
      plumeB.setPlume(0, 0);
      plumeS.setPlume(0, 0);
      plasma.setPlasma(0);
      smoke.setFade(0);
    }
  }

  // 1/10-scale planet for the orbit phase — anim builds get it; the default
  // and catch GLBs stay clean
  if (opts.anim || opts.earth) {
    earth = buildEarth(rng);
    root.add(earth.group);
    if (!opts.anim) earth.setFade(1);
  }

  return {
    root, tiles: ship.tiles, tileMeshes: ship.tileMeshes, tileShell: ship.tileShell,
    booster, ship, plumeB, plumeS, plasma, smoke, boiloff, earth,
  };
}
