/* Starbase launch complex, laid out from the FAA Boca Chica site plan.
 *
 * Georeference: `starbase-site-plan.png` (2023 Written Re-evaluation figure),
 * scale bar 140 ft = 115 src px -> 0.3711 m/px; plan covers ~724 x 468 m.
 * World frame: origin at the OLM-1 mount centre, +X east (toward the Gulf),
 * -Z north (toward Highway 4), +Z south. Everything is metres, Y up.
 *
 * The production campus (Mega Bays, rocket garden) is north of Highway 4 and
 * outside the plan's coverage — placed from Feb 2026 photo geometry instead.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './materials.js';

const TAU = Math.PI * 2;

/* --------------------------------------------------------------- helpers */

function mark(m, cast = true, recv = true) {
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function cyl(rt, rb, h, seg, mat, open = false) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), mat);
}

/* Merge a list of meshes or pre-transformed geometries into one mesh. */
function merged(items, mat, name) {
  const geos = items.map((m) => {
    let g;
    if (m.isBufferGeometry) {
      g = m;
    } else {
      m.updateMatrix();
      g = m.geometry.clone().applyMatrix4(m.matrix);
    }
    if (g.index) g = g.toNonIndexed(); // extrudes are non-indexed; boxes/cyls are
    g.deleteAttribute('uv'); // box/cyl uvs differ; merged mesh uses flat colour
    return g;
  });
  const out = new THREE.Mesh(mergeGeometries(geos), mat);
  out.name = name;
  return mark(out);
}

const ss = (a, b, x) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(canvas, srgb = true, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

/* ------------------------------------------------------------ materials */

function makeSiteMaterials(MAT, rng) {
  const M = { ...MAT };

  const asphaltC = cv(256, 256);
  {
    const g = asphaltC.getContext('2d');
    g.fillStyle = '#3a3b3e';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = 52 + Math.floor(rng() * 26);
      g.fillStyle = `rgba(${v},${v},${v + 2},0.5)`;
      g.fillRect(rng() * 256, rng() * 256, 1.6, 1.6);
    }
    for (let i = 0; i < 8; i++) {
      g.fillStyle = 'rgba(90,88,84,0.12)';
      g.beginPath();
      g.ellipse(rng() * 256, rng() * 256, 30 + rng() * 60, 20 + rng() * 40, rng() * 3, 0, TAU);
      g.fill();
    }
  }
  M.asphalt = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex(asphaltC, true, 40, 1), roughness: 0.94, metalness: 0 });

  // light crushed-rock / concrete surfaces (pads, lots) — the dark asphalt
  // canvas multiplied to near-black at distance last time
  const gravelC = cv(256, 256);
  {
    const g = gravelC.getContext('2d');
    g.fillStyle = '#bcb1a0';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const v = 150 + Math.floor(rng() * 70);
      g.fillStyle = `rgba(${v},${v - 8},${v - 22},0.55)`;
      g.fillRect(rng() * 256, rng() * 256, 2.2, 2.2);
    }
  }
  M.gravel = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex(gravelC, true, 24, 24), roughness: 0.97, metalness: 0 });
  M.padSurface = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, map: tex(gravelC, true, 14, 14), roughness: 0.92, metalness: 0 });

  const terrainC = cv(256, 256);
  {
    const g = terrainC.getContext('2d');
    g.fillStyle = '#8f8a7d';
    g.fillRect(0, 0, 256, 256);
    // keep this whisper-subtle: at 36 m/tile in Cycles any strong blotch tiles
    // visibly across the flats (the ellipse-stamp artefact from the first pass)
    for (let i = 0; i < 2600; i++) {
      const v = 128 + Math.floor(rng() * 34);
      g.fillStyle = `rgba(${v},${v - 5},${v - 15},0.09)`;
      g.fillRect(rng() * 256, rng() * 256, 1.5 + rng() * 3, 1.5 + rng() * 3);
    }
  }
  M.terrain = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex(terrainC, true, 110, 110),
    roughness: 0.97,
    metalness: 0,
    vertexColors: true,
  });

  M.water = new THREE.MeshStandardMaterial({ color: 0x2e666d, roughness: 0.16, metalness: 0.08, envMapIntensity: 1.2 });
  M.earth = new THREE.MeshStandardMaterial({ color: 0x7d6b51, roughness: 0.96, metalness: 0 });
  const tankPaintC = cv(256, 256);
  {
    const g = tankPaintC.getContext('2d');
    g.fillStyle = '#e6e4df';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
      const v = 222 + Math.floor(rng() * 20);
      g.fillStyle = `rgba(${v},${v},${v - 4},0.10)`;
      g.fillRect(rng() * 256, rng() * 256, 2.5, 2.5);
    }
    for (let y = 0; y < 256; y += 32) {
      g.fillStyle = 'rgba(110,108,102,0.30)';
      g.fillRect(0, y, 256, 1.3);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(0, y + 1.3, 256, 0.8);
    }
    for (let i = 0; i < 8; i++) {
      const x = rng() * 256;
      const y = 32 + Math.floor(rng() * 7) * 32;
      g.strokeStyle = `rgba(140,88,48,${0.10 + rng() * 0.12})`;
      g.lineWidth = 1.5 + rng() * 1.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rng() - 0.5) * 6, y + 12 + rng() * 20);
      g.stroke();
    }
  }
  M.whitePaint = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.06,
    map: tex(tankPaintC, true, 2, 6), // weld rings + rust drips on the tanks
  });

  const corrugC = cv(128, 128);
  {
    const g = corrugC.getContext('2d');
    g.fillStyle = '#23262b';
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 8) {
      const gr = g.createLinearGradient(x, 0, x + 8, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.09)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.02)');
      gr.addColorStop(1, 'rgba(0,0,0,0.16)');
      g.fillStyle = gr;
      g.fillRect(x, 0, 8, 128);
    }
  }
  M.primer = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.72, metalness: 0.35 });
  M.alu = new THREE.MeshStandardMaterial({ color: 0xb6bcc2, roughness: 0.45, metalness: 0.7 });
  M.rust = new THREE.MeshStandardMaterial({ color: 0x8a5f43, roughness: 0.9, metalness: 0.3 });
  M.bronze = new THREE.MeshStandardMaterial({ color: 0x6e4f33, roughness: 0.42, metalness: 0.88, envMapIntensity: 1.1 });
  M.scarf = new THREE.MeshStandardMaterial({ color: 0x157f8c, roughness: 0.92, metalness: 0 });
  M.bandaid = new THREE.MeshStandardMaterial({ color: 0xe490b5, roughness: 0.85, metalness: 0 });
  M.eye = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.5, metalness: 0.2 });
  M.stucco = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.9, metalness: 0 });
  M.darkBuilding = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0.2,
    map: tex(corrugC, true, 30, 8), // corrugated siding on the sheds
  });
  M.yellow = new THREE.MeshStandardMaterial({ color: 0xd8a418, roughness: 0.6, metalness: 0.35 });
  M.red = new THREE.MeshStandardMaterial({ color: 0xb03028, roughness: 0.6, metalness: 0.3 });
  M.fence = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.6, metalness: 0.6, transparent: true, opacity: 0.38, side: THREE.DoubleSide });
  M.palmTrunk = new THREE.MeshStandardMaterial({ color: 0x8a7455, roughness: 0.95, metalness: 0 });
  M.palmFrond = new THREE.MeshStandardMaterial({ color: 0x4d7a38, roughness: 0.9, metalness: 0 });

  const scorchC = cv(512, 512);
  {
    const g = scorchC.getContext('2d');
    const rad = g.createRadialGradient(256, 256, 10, 256, 256, 250);
    rad.addColorStop(0, 'rgba(16,14,12,0.9)');
    rad.addColorStop(0.45, 'rgba(30,26,22,0.55)');
    rad.addColorStop(1, 'rgba(30,26,22,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 7; i++) {
      const a = (0.6 + i * 0.42) % TAU;
      g.strokeStyle = 'rgba(20,17,14,0.35)';
      g.lineWidth = 14 + rng() * 26;
      g.beginPath();
      g.moveTo(256, 256);
      g.lineTo(256 + Math.cos(a) * 250, 256 + Math.sin(a) * 250);
      g.stroke();
    }
  }
  M.scorch = new THREE.MeshBasicMaterial({ map: tex(scorchC), transparent: true, depthWrite: false });

  // Mega Bay front: dark panels + big white X + SPACEX
  const mbC = cv(1024, 512);
  {
    const g = mbC.getContext('2d');
    g.fillStyle = '#151719';
    g.fillRect(0, 0, 1024, 512);
    g.strokeStyle = '#1e2124';
    g.lineWidth = 3;
    for (let x = 0; x <= 1024; x += 42) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, 512);
      g.stroke();
    }
    g.strokeStyle = '#e8e8e8';
    g.lineWidth = 34;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(430, 60);
    g.lineTo(650, 300);
    g.moveTo(650, 60);
    g.lineTo(430, 300);
    g.stroke();
    g.fillStyle = '#e8e8e8';
    g.font = 'bold 52px Arial';
    g.textAlign = 'center';
    g.fillText('S P A C E X', 540, 400);
  }
  M.megaBayFace = new THREE.MeshStandardMaterial({ map: tex(mbC), roughness: 0.5, metalness: 0.3 });

  return M;
}

/* --------------------------------------------------------------- terrain */

/* Vertex-coloured displaced ground: dune ridge + beach + Gulf slope east,
 * wet flats west/south, everything graded flat inside the built footprints. */
function buildTerrain(M, rng) {
  const W = 4000;
  const D = 2000;
  const SX = 200;
  const SZ = 130;
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(-600, 0, -100); // world x [-2600,1400], z [-1100,900]

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const rectMask = (x, x0, x1, z, z0, z1) =>
    ss(x0 - 10, x0 + 14, x) * (1 - ss(x1 - 14, x1 + 10, x)) *
    ss(z0 - 10, z0 + 14, z) * (1 - ss(z1 - 14, z1 + 10, z));
  const circleMask = (x, z, cx, cz, r) => 1 - ss(r - 12, r + 12, Math.hypot(x - cx, z - cz));

  const cScrub = new THREE.Color(0xb8a987);
  const cSand = new THREE.Color(0xd8c9a4);
  const cWet = new THREE.Color(0x8d8a74);
  const cCompound = new THREE.Color(0xa8a29a);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // keep the flats nearly flat: 1 m sin-rolls read as blotchy lit/shaded
    // ellipses under the hard Cycles sun (three.js hides them, Cycles doesn't)
    let h = 0.16 * Math.sin(x * 0.011 + z * 0.007) + 0.12 * Math.sin(x * 0.023 - z * 0.017) + 0.08 * Math.sin((x + z * 1.3) * 0.041);

    const wetW = 1 - ss(-650, -330, x); // west flats get progressively wetter
    const wetS = ss(160, 430, z); // and the south delta plain
    h = h * (1 - 0.55 * wetW) - 0.35 * wetW;
    h = h * (1 - 0.3 * wetS) - 0.18 * wetS;

    // the coastal dune ridge, broken only by the beach corridor
    const ridge = Math.exp(-Math.pow((x - 462) / 52, 2)) * (0.75 + 0.35 * Math.sin(z * 0.012 + 1.3) + 0.25 * Math.sin(z * 0.033));
    h += ridge * 7.0;

    h = lerp(h, -0.8, ss(470, 600, x)); // beach face
    h = lerp(h, -7.5, ss(610, 830, x) * 0.92); // Gulf bed

    const flat = Math.max(
      rectMask(x, -455, 175, z, -148, 98), // launch compound
      circleMask(x, z, -372, 63, 118), // Pad B wedge area
      rectMask(x, -1930, -1180, z, -335, -162), // production campus
      rectMask(x, -425, -325, z, -235, -180), // parking lot
    );
    h = lerp(h, 0, Math.min(1, flat));
    h = lerp(h, 0.22, Math.min(1, 1 - ss(12, 17, Math.abs(z + 157)))); // highway roadbed

    pos.setY(i, h);

    // colour: dune/beach sand, wet flats, compound fill
    const sandy = Math.max(ridge * 1.4, ss(420, 470, x));
    const wetness = Math.max(wetW, wetS * (1 - sandy));
    const built = Math.max(flat, 1 - ss(14, 20, Math.abs(z + 157)));
    tmp.copy(cScrub).lerp(cSand, Math.min(1, sandy)).lerp(cWet, Math.min(0.85, wetness * 0.9)).lerp(cCompound, Math.min(1, built));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const ground = new THREE.Mesh(geo, M.terrain);
  ground.name = 'Terrain';
  ground.receiveShadow = true;
  ground.castShadow = false;
  return ground;
}

function buildWater(M) {
  const g = new THREE.Group();
  g.name = 'Water';

  // Gulf extends far east — the launch animation flies 10-60 km downrange and
  // the ship splashes down at ~17 km
  const gulf = new THREE.Mesh(new THREE.PlaneGeometry(60000, 34000), M.water);
  gulf.rotation.x = -Math.PI / 2;
  gulf.position.set(30400, -0.62, 0);
  gulf.receiveShadow = false;
  g.add(gulf);

  // flame-diverter collection ponds (plan: FD ponds 1, 2 and the Pad B pond)
  const pond = (x, z, rx, rz) => {
    const p = new THREE.Group();
    const berm = new THREE.Mesh(new THREE.TorusGeometry(1, 0.14, 8, 48), M.earth);
    berm.rotation.x = -Math.PI / 2;
    berm.scale.set(rx, rz, 5);
    berm.position.y = 0.75;
    mark(berm, true, true);
    p.add(berm);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.94, 40), M.water);
    water.rotation.x = -Math.PI / 2;
    water.scale.set(rx, rz, 1);
    water.position.y = 0.18;
    p.add(water);
    p.position.set(x, 0, z);
    return p;
  };
  g.add(pond(-35, 43, 22, 15)); // FD collection pond 1
  g.add(pond(-17, 72, 19, 14)); // FD collection pond 2
  g.add(pond(-354, 96, 27, 18)); // Pad B flame-diverter pond
  return g;
}

/* ----------------------------------------------------------------- roads */

function buildRoads(M) {
  const g = new THREE.Group();
  g.name = 'Roads';

  const strip = (w, l, x, z, y, yaw = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), M.asphalt);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = yaw;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    return m;
  };

  g.add(strip(15, 2900, -1150, -157, 0.06)); // Highway 4
  g.add(strip(7, 92, 66, -104, 0.05, Math.PI / 2)); // D3 access
  g.add(strip(7, 52, -379, -124, 0.05, Math.PI / 2)); // D1 access
  g.add(strip(320, 7, -220, -64, 0.05)); // tank-farm service road
  g.add(strip(9, 130, 60, -10, 0.05, Math.PI / 2)); // pad apron west road

  const apron = new THREE.Mesh(new THREE.CircleGeometry(100, 64), M.slab);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.045;
  apron.receiveShadow = true;
  g.add(apron);

  const padB = new THREE.Mesh(new THREE.CircleGeometry(80, 48), M.padSurface);
  padB.rotation.x = -Math.PI / 2;
  padB.position.set(-372, 0.04, 62);
  padB.receiveShadow = true;
  g.add(padB);

  // lane markings: solid white edges + dashed centre
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.85, metalness: 0 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(2900, 0.22), lineMat);
    e.rotation.x = -Math.PI / 2;
    e.position.set(-1150, 0.075, -157 + s * 5.6);
    g.add(e);
  }
  const dashes = [];
  for (let x = -2600; x < 300; x += 15) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(3, 0.012, 0.28), lineMat);
    d.position.set(x, 0.07, -157);
    dashes.push(d);
  }
  g.add(merged(dashes, lineMat, 'laneDashes'));

  return g;
}

/* ---------------------------------------------------------------- fences */

function fenceRun(M, geos, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const n = Math.max(1, Math.round(len / 24));
  for (let i = 0; i <= n; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.5, 0.09), M.alu);
    p.position.set(x0 + (dx * i) / n, 1.25, z0 + (dz * i) / n);
    p.updateMatrix();
    geos.posts.push(p.geometry.clone().applyMatrix4(p.matrix));
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 2.3), M.fence);
  mesh.position.set(x0 + dx / 2, 1.2, z0 + dz / 2);
  mesh.rotation.y = yaw;
  mesh.receiveShadow = false;
  geos.panels.push(mesh);
}

function buildFences(M) {
  const g = new THREE.Group();
  g.name = 'Fences';
  const geos = { posts: [], panels: [] };

  // compound perimeter with gate gaps at D1/D2/D3
  fenceRun(M, geos, -455, -148, -395, -148);
  fenceRun(M, geos, -381, -148, -269, -148);
  fenceRun(M, geos, -255, -148, 62, -148);
  fenceRun(M, geos, 76, -148, 175, -148);
  fenceRun(M, geos, 175, -148, 175, 98);
  fenceRun(M, geos, 175, 98, -455, 98);
  fenceRun(M, geos, -455, 98, -455, -148);

  if (geos.posts.length) g.add(merged(geos.posts, M.alu, 'fencePosts'));
  geos.panels.forEach((p) => g.add(p));

  // gates: guard hut + barrier arm
  const hut = (x, z) => {
    const h = new THREE.Group();
    const b = mark(box(3, 2.7, 2.4, M.whitePaint));
    b.position.y = 1.35;
    h.add(b);
    const roof = mark(box(3.4, 0.2, 2.8, M.darkSteel));
    roof.position.y = 2.8;
    h.add(roof);
    const arm = mark(cyl(0.09, 0.09, 5.5, 8, M.yellow));
    arm.rotation.z = Math.PI / 2;
    arm.position.set(2.6, 1.1, 1.6);
    h.add(arm);
    h.position.set(x, 0, z);
    return h;
  };
  g.add(hut(-390, -152));
  g.add(hut(-264, -152));
  g.add(hut(71, -152));

  return g;
}

/* ----------------------------------------------------------- launch core */

function buildTower(M0, x, z, H = 148, yaw = 0) {
  // galvanised launch tower: lattice column, chopstick arms, QD arm
  const M = { ...M0, structure: M0.tower };
  const g = new THREE.Group();
  const S = 7.4;
  const colW = 1.25;
  const bay = 7.4;

  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const c = mark(box(colW, H, colW, M.structure));
    c.position.set(sx * S, H / 2, sz * S);
    g.add(c);
  }

  const nBays = Math.floor(H / bay);
  for (let b = 0; b <= nBays; b++) {
    const y = b * bay;
    for (const [ax, az] of [[1, 0], [0, 1]]) {
      const bx = mark(box(ax ? S * 2 : 0.55, 0.55, ax ? 0.55 : S * 2, M.structure));
      bx.position.set(0, y, az ? S : 0);
      g.add(bx.clone());
      bx.position.set(0, y, az ? -S : 0);
      g.add(bx.clone());
      if (az) {
        bx.position.set(S, y, 0);
        g.add(bx.clone());
        bx.position.set(-S, y, 0);
        g.add(bx);
      }
    }
    if (b === nBays) break;
    for (const face of [0, 1, 2, 3]) {
      const y0 = y;
      const y1 = y + bay;
      for (const dir of [1, -1]) {
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();
        if (face === 0) {
          p0.set(-S * dir, y0, S);
          p1.set(S * dir, y1, S);
        } else if (face === 1) {
          p0.set(S, y0, S * dir);
          p1.set(S, y1, -S * dir);
        } else if (face === 2) {
          p0.set(S * dir, y0, -S);
          p1.set(-S * dir, y1, -S);
        } else {
          p0.set(-S, y0, -S * dir);
          p1.set(-S, y1, S * dir);
        }
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const d = p1.clone().sub(p0);
        const br = mark(box(0.32, 0.32, d.length(), M.structure));
        br.position.copy(mid);
        br.lookAt(p1);
        g.add(br);
      }
    }
  }

  const shaft = mark(box(1.9, H * 0.9, 1.9, M.greySteel));
  shaft.position.set(0, H * 0.45, -S + 1.7);
  g.add(shaft);
  for (const yy of [29.6, 59.2, 88.8, 118.4]) {
    const plat = mark(box(S * 2 + 0.5, 0.28, S * 2 + 0.5, M.greySteel));
    plat.position.y = yy;
    g.add(plat);
  }

  // carriage + chopstick arms
  const carY = 96;
  for (const s of [-1, 1]) {
    const a = mark(box(S * 2 + 1.3, 1.5, 1.3, M.structure));
    a.position.set(0, carY, s * (S + 0.6));
    g.add(a);
    const b2 = mark(box(1.3, 1.5, S * 2 + 1.3, M.structure));
    b2.position.set(s * (S + 0.6), carY, 0);
    g.add(b2);
    const arm = mark(box(3.2, 1.4, 27, M.structure));
    arm.position.set(s * 0.9, carY - 1.3, s * 15);
    arm.rotation.x = s * 0.05;
    g.add(arm);
    // rail runs + cradle pads along the arm top
    for (const rx of [-1, 1]) {
      const rail = mark(box(0.22, 0.16, 26.4, M.greySteel));
      rail.position.set(s * 0.9 + rx * 1.42, carY - 0.45, s * 15);
      rail.rotation.x = s * 0.05;
      g.add(rail);
    }
    for (const cz of [-6, 6]) {
      const pad = mark(box(3.0, 0.5, 1.6, M.darkSteel));
      pad.position.set(s * 0.9, carY - 0.35, s * (15 + cz));
      pad.rotation.x = s * 0.05;
      g.add(pad);
    }
    const tip = mark(box(3.4, 4.4, 1.8, M.greySteel));
    tip.position.set(s * 0.9, carY - 2.6, s * 27.6);
    g.add(tip);
    const ram = mark(cyl(0.35, 0.35, 9, 10, M.greySteel));
    ram.position.set(s * 0.9, carY - 3.4, s * 12);
    ram.rotation.x = Math.PI / 2;
    g.add(ram);
  }

  // quick-disconnect arm on the pad-facing (+local Z) face
  {
    const truss = mark(box(1.6, 1.6, 15, M.structure));
    truss.position.set(0, 62, S + 7.5);
    g.add(truss);
    const qd = mark(cyl(1.7, 2.1, 13, 12, M.whitePaint));
    qd.position.set(0, 66, S + 17);
    g.add(qd);
    const plate = mark(box(4.4, 5.2, 0.8, M.alu));
    plate.position.set(0, 63.5, S + 12.5);
    g.add(plate);
  }

  const crane = mark(box(3.0, 2.2, 8.0, M.structure));
  crane.position.set(0, H + 1.0, 2.0);
  g.add(crane);
  const mast = mark(cyl(0.28, 0.42, 14, 10, M.structure));
  mast.position.set(0, H + 7, 0);
  g.add(mast);

  for (const yy of [58, 118]) {
    for (const s of [-1, 1]) {
      const rig = mark(box(0.7, 3.2, 4.6, M.darkSteel));
      rig.position.set(s * (S + 0.7), yy, 0);
      g.add(rig);
      for (let i = 0; i < 4; i++) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.5), M.light);
        lamp.position.set(s * (S + 1.06), yy - 1.1 + i * 0.72, 0);
        g.add(lamp);
      }
    }
  }

  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  g.name = 'LaunchTower';
  return g;
}

/* Pad B: the mount sits on a massive flame-deflector wedge — vertical wall
 * facing the tower (north), long slope descending south into the pond. */
function buildPadB(M) {
  const g = new THREE.Group();
  g.name = 'PadB';

  // explicit prism: north wall up to h, flat top strip, slope down to the south
  const W = 62; // east-west
  const D = 52; // north-south
  const H = 23;
  const flatD = 16; // flat strip at the top, on the north side
  const x0 = -W / 2;
  const x1 = W / 2;
  const zN = -D / 2;
  const zM = zN + flatD; // top/slope seam
  const zS = D / 2;
  const tri = (a, b, c) => [a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z]; // CCW from outside
  const V = (x, y, z) => ({ x, y, z });
  const verts = [
    // north wall (two tris)
    ...tri(V(x0, 0, zN), V(x1, 0, zN), V(x1, H, zN)),
    ...tri(V(x0, 0, zN), V(x1, H, zN), V(x0, H, zN)),
    // flat top
    ...tri(V(x0, H, zN), V(x1, H, zN), V(x1, H, zM)),
    ...tri(V(x0, H, zN), V(x1, H, zM), V(x0, H, zM)),
    // south slope
    ...tri(V(x0, H, zM), V(x1, H, zM), V(x1, 0, zS)),
    ...tri(V(x0, H, zM), V(x1, 0, zS), V(x0, 0, zS)),
    // gable ends
    ...tri(V(x1, 0, zN), V(x1, 0, zS), V(x1, H, zM)),
    ...tri(V(x1, 0, zN), V(x1, H, zM), V(x1, H, zN)),
    ...tri(V(x0, 0, zS), V(x0, 0, zN), V(x0, H, zM)),
    ...tri(V(x0, 0, zN), V(x0, H, zN), V(x0, H, zM)),
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  const wedge = new THREE.Mesh(geo, M.slab);
  wedge.position.set(-372, 0, 64);
  mark(wedge);
  g.add(wedge);

  // mount ring on the flat top
  const table = mark(cyl(12, 12.6, 5, 6, M.structure));
  table.position.set(-372, H + 2.5, 64 + zN + flatD / 2);
  g.add(table);
  const throat = mark(cyl(6.4, 6.4, 5.2, 24, M.darkSteel, true));
  throat.position.set(-372, H + 2.5, 64 + zN + flatD / 2);
  g.add(throat);
  const mountZ = 64 + zN + flatD / 2; // 56
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const leg = mark(box(2, H, 2, M.structure));
    leg.position.set(-372 + 10.4 * Math.cos(a), H / 2, mountZ + 10.4 * Math.sin(a));
    g.add(leg);
  }
  return g;
}

function buildLaunchCore(M) {
  const g = new THREE.Group();
  g.name = 'LaunchCore';

  // water-cistern / ship-booster lift station beside the mount (plan)
  const ring = mark(cyl(7.2, 7.6, 1.5, 32, M.concrete));
  ring.position.set(8, 0.75, -30);
  g.add(ring);
  const spokes = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.25, 0.5), M.darkSteel);
    sp.position.set(8 + 3.4 * Math.cos(a), 1.6, -30 + 3.4 * Math.sin(a));
    sp.rotation.y = -a;
    spokes.push(sp);
  }
  g.add(merged(spokes, M.darkSteel, 'liftSpokes'));
  const hub = mark(cyl(1.6, 1.6, 2.4, 16, M.darkSteel));
  hub.position.set(8, 1.9, -30);
  g.add(hub);

  // launch scorch apron
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(55, 40), M.scorch);
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.set(6, 0.055, 6);
  g.add(scorch);

  // blast-protection berms (plan: main wall + extension)
  const berm = (x0, z0, x1, z1, h = 3.4, w = 8) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const grp = new THREE.Group();
    const base = mark(box(len, h * 0.55, w, M.earth));
    base.position.y = (h * 0.55) / 2;
    grp.add(base);
    const top = mark(box(len, h * 0.45, w * 0.55, M.earth));
    top.position.y = h * 0.775;
    grp.add(top);
    grp.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    grp.rotation.y = Math.atan2(x1 - x0, z1 - z0);
    return grp;
  };
  g.add(berm(-275, -52, -95, -45));
  g.add(berm(-250, -36, -160, -34, 2.8, 6));

  // 15-ft wall along the highway (plan)
  const wall = mark(box(155, 4.6, 0.7, M.concrete));
  wall.position.set(-12.5, 2.3, -149.4);
  g.add(wall);

  // floodlight masts around the pad and tank farm
  const mastLight = (x, z, h = 26) => {
    const m = new THREE.Group();
    const pole = mark(cyl(0.42, 0.6, h, 8, M.structure));
    pole.position.y = h / 2;
    m.add(pole);
    const head = mark(box(4.4, 1.3, 0.9, M.darkSteel));
    head.position.y = h + 0.4;
    m.add(head);
    for (let k = -1; k <= 1; k++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.14), M.light);
      lamp.position.set(k * 1.4, h + 0.4, 0.5);
      m.add(lamp);
    }
    m.position.set(x, 0, z);
    return m;
  };
  for (const [x, z] of [[-60, -58], [34, -68], [-132, -58], [-58, 44], [118, -62], [-230, -70]]) {
    g.add(mastLight(x, z));
  }

  return g;
}

/* ------------------------------------------------------------- tank farm */

function vTank(M, x, z, d, h, mat) {
  const t = new THREE.Group();
  const body = mark(cyl(d / 2, d / 2, h * 0.86, 24, mat));
  body.position.y = h * 0.43 + 0.3;
  t.add(body);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(d / 2, 24, 12, 0, TAU, 0, Math.PI / 2), mat);
  cap.position.y = h * 0.86 + 0.3;
  cap.castShadow = true;
  t.add(cap);
  const skirt = mark(cyl(d / 2 + 0.15, d / 2 + 0.15, 0.6, 24, M.darkSteel));
  skirt.position.y = 0.3;
  t.add(skirt);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(d / 2 + 0.18, 0.07, 6, 28), M.alu);
  rail.rotation.x = Math.PI / 2;
  rail.position.y = h * 0.86 + d / 2 + 0.3;
  t.add(rail);
  const ladder = mark(box(0.5, h * 0.86, 0.12, M.alu));
  ladder.position.set(d / 2 + 0.25, h * 0.45, 0);
  t.add(ladder);
  t.position.set(x, 0, z);
  return t;
}

function hTank(M, x, z, len, d, axisX = true, mat) {
  const t = new THREE.Group();
  const body = mark(cyl(d / 2, d / 2, len, 20, mat));
  body.rotation.z = Math.PI / 2;
  if (!axisX) body.rotation.y = Math.PI / 2;
  body.position.y = d / 2 + 1.3;
  t.add(body);
  const capA = new THREE.Mesh(new THREE.SphereGeometry(d / 2, 20, 10, 0, TAU, 0, Math.PI / 2), mat);
  capA.position.y = d / 2 + 1.3;
  capA.rotation.z = axisX ? Math.PI / 2 : 0;
  if (axisX) capA.position.x = len / 2;
  else {
    capA.rotation.y = Math.PI / 2;
    capA.position.z = len / 2;
  }
  capA.castShadow = true;
  t.add(capA);
  const capB = capA.clone();
  capB.rotation.z = axisX ? -Math.PI / 2 : Math.PI;
  if (axisX) capB.position.x = -len / 2;
  else capB.position.z = -len / 2;
  t.add(capB);
  for (const s of [-1, 1]) {
    const sad = mark(box(0.5, 1.3, d + 0.8, M.darkSteel));
    sad.position.set(s * len * 0.28, 0.65, 0);
    if (!axisX) sad.rotation.y = Math.PI / 2;
    t.add(sad);
  }
  t.position.set(x, 0, z);
  return t;
}

function pipeRack(M, x, z, len, axisX = true) {
  const g = new THREE.Group();
  const posts = [];
  const n = Math.round(len / 12);
  for (let i = 0; i <= n; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6, 0.32), M.darkSteel);
    p.position.set((axisX ? 1 : 0) * (-len / 2 + (len * i) / n), 3, (axisX ? 0 : 1) * (-len / 2 + (len * i) / n));
    p.updateMatrix();
    posts.push(p.geometry.clone().applyMatrix4(p.matrix));
  }
  g.add(merged(posts, M.darkSteel, 'rackPosts'));
  for (const [y, w] of [[3.4, 2.6], [5.8, 2.6]]) {
    const r = mark(box(axisX ? len : 0.4, 0.35, axisX ? 0.4 : len, M.darkSteel));
    r.position.set(axisX ? 0 : 0, y, axisX ? 0 : 0);
    if (!axisX) r.rotation.y = Math.PI / 2;
    r.scale.set(axisX ? 1 : w, 1, axisX ? w : 1);
    g.add(r);
    const r2 = r.clone();
    r2.position.y = y;
    r2.position.x = axisX ? 0 : -1.6;
    r2.position.z = axisX ? -1.6 : 0;
    g.add(r2);
  }
  for (let i = 0; i < 3; i++) {
    const p = mark(cyl(0.3, 0.3, len, 10, M.alu));
    p.rotation.z = Math.PI / 2;
    if (!axisX) p.rotation.y = Math.PI / 2;
    p.position.set(axisX ? 0 : -0.8 + i * 0.8, 6.4, axisX ? -0.8 + i * 0.8 : 0);
    g.add(p);
  }
  g.position.set(x, 0, z);
  return g;
}

function buildTankFarm(M) {
  const g = new THREE.Group();
  g.name = 'TankFarm';

  // shared tank farm: two rows of small cryo tanks + pipe rack between
  for (const [rowZ, count] of [[-101, 11], [-77, 11]]) {
    for (let i = 0; i < count; i++) {
      g.add(vTank(M, -150 + i * 6.6, rowZ, 5.2, 21, M.whitePaint));
    }
  }
  g.add(pipeRack(M, -116, -89, 74, true));

  // tank-farm expansion (future, plan): pads + primer tanks + racks
  for (let i = 0; i < 6; i++) {
    g.add(vTank(M, -262 + i * 8.6, -101, 5.2, 21, M.primer));
  }
  const slab = new THREE.Mesh(new THREE.BoxGeometry(120, 0.24, 34), M.concrete);
  slab.position.set(-212, 0.12, -88);
  slab.receiveShadow = true;
  g.add(slab);
  g.add(pipeRack(M, -212, -77, 100, true));

  // big cryo storage (aerial): 4 + 2 vertical tanks ~17.6 m dia
  for (const x of [-8, 10, 28, 46]) g.add(vTank(M, x, -121, 17.6, 19, M.whitePaint));
  for (const x of [1, 19]) g.add(vTank(M, x, -96, 17.6, 19, M.whitePaint));
  // interconnect pipe bridge
  const bridge = mark(cyl(0.5, 0.5, 56, 12, M.alu));
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(19, 4.5, -108.5);
  g.add(bridge);
  for (const x of [-8, 10, 28, 46]) {
    const drop = mark(cyl(0.35, 0.35, 10, 8, M.alu));
    drop.position.set(x, 9.7, -108.5);
    g.add(drop);
  }

  // valve boxes + instrument stubs at the pipe-rack ends
  for (const [x, z] of [[-116, -85], [-116, -93], [-80, -85], [-80, -93]]) {
    const vbox = mark(box(1.4, 1.1, 1.4, M.alu));
    vbox.position.set(x, 0.55, z);
    g.add(vbox);
    const handwheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 14), M.yellow);
    handwheel.position.set(x, 1.1, z);
    handwheel.rotation.x = Math.PI / 2;
    g.add(handwheel);
  }

  // truck offload stations: gravel yard + skids + canopy
  const yard = new THREE.Mesh(new THREE.BoxGeometry(99, 0.18, 11), M.gravel);
  yard.position.set(17.5, 0.09, -132.5);
  yard.receiveShadow = true;
  g.add(yard);
  for (const x of [-8, 24, 52]) {
    const skid = new THREE.Group();
    const b = mark(box(6, 2.4, 3, M.alu));
    b.position.y = 1.8;
    skid.add(b);
    for (let i = 0; i < 3; i++) {
      const p = mark(cyl(0.3, 0.3, 3.4, 8, M.darkSteel));
      p.position.set(-1.6 + i * 1.6, 4.4, 0);
      skid.add(p);
    }
    skid.position.set(x, 0, -132.5);
    g.add(skid);
  }
  for (const x of [-12, 8, 30, 50, 68]) {
    const post = mark(cyl(0.28, 0.28, 7, 8, M.darkSteel));
    post.position.set(x, 3.5, -138);
    g.add(post);
  }
  const canopy = mark(box(86, 0.3, 5, M.darkSteel));
  canopy.position.set(28, 7.1, -138);
  g.add(canopy);

  // fluid bunker 1: bunded horizontal cylinders
  const bund = new THREE.Group();
  for (const [w, d, x, z] of [[74, 0.6, 0, -7.5], [74, 0.6, 0, 7.5], [0.6, 15.6, -37, 0], [0.6, 15.6, 37, 0]]) {
    const wallB = mark(box(w, 1.1, d, M.concrete));
    wallB.position.set(x, 0.55, z);
    bund.add(wallB);
  }
  bund.position.set(10, 0, -71.5);
  g.add(bund);
  for (let i = 0; i < 4; i++) {
    g.add(hTank(M, 10, -76.5 + i * 3.4, 26, 4, true, M.whitePaint));
  }
  for (const x of [-14, 34]) {
    const pump = mark(box(5, 2.6, 3.4, M.alu));
    pump.position.set(x, 1.3, -66.5);
    g.add(pump);
  }

  // blast berm between the big tanks and the bunker (plan)
  const mound = mark(box(64, 5, 10, M.earth));
  mound.position.set(12, 2.5, -88);
  g.add(mound);
  const moundTop = mark(box(48, 2.4, 6, M.earth));
  moundTop.position.set(12, 5.6, -88);
  g.add(moundTop);

  // the classic white sphere near the pad
  const skirt = mark(cyl(5.6, 6.2, 7, 24, M.whitePaint));
  skirt.position.set(-200, 3.5, -40);
  g.add(skirt);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(9, 28, 20), M.whitePaint);
  ball.position.set(-200, 12.5, -40);
  ball.castShadow = true;
  g.add(ball);

  // street lights along Highway 4 — the compound frontage reads as a real
  // installation at dusk/night
  for (let x = -1100; x <= 1350; x += 130) {
    const pole = mark(cyl(0.16, 0.2, 9, 8, M.alu));
    pole.position.set(x, 4.5, -165.5);
    g.add(pole);
    const arm = mark(cyl(0.09, 0.09, 3.2, 6, M.alu));
    arm.rotation.z = Math.PI / 2;
    arm.position.set(x, 8.9, -164.4);
    g.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.5), M.light);
    lamp.position.set(x, 8.8, -162.6);
    g.add(lamp);
  }

  return g;
}

function buildWaterFarms(M) {
  const g = new THREE.Group();
  g.name = 'WaterFarms';

  // water farm 1, just west of the pad (plan)
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      g.add(hTank(M, -102 + c * 8.4, -3 + r * 8.5, 20, 5, true, M.whitePaint));
    }
  }
  const skid = mark(box(6, 2.2, 3, M.alu));
  skid.position.set(-78, 1.1, 6);
  g.add(skid);

  // water farm 2, west of the compound (plan): 5 x 4 grid of horizontal tanks
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      g.add(hTank(M, -347 + c * 12.5, -76 + r * 7.6, 17, 4.2, true, M.whitePaint));
    }
  }
  const bermW = mark(box(72, 1.8, 1.2, M.earth));
  bermW.position.set(-321, 0.9, -45);
  g.add(bermW);

  return g;
}

function buildSupport(M) {
  const g = new THREE.Group();
  g.name = 'Support';

  // air separation unit (plan, west end)
  const asu = new THREE.Group();
  const cb1 = mark(box(7, 22, 6, M.alu));
  cb1.position.set(-6, 11, 0);
  asu.add(cb1);
  const cb2 = mark(box(7, 16, 6, M.alu));
  cb2.position.set(4, 8, -8);
  asu.add(cb2);
  for (let i = 0; i < 3; i++) {
    asu.add(vTank(M, 10 + i * 6, 8, 4, 12, M.whitePaint));
  }
  const flare = mark(cyl(0.45, 0.6, 26, 10, M.alu));
  flare.position.set(-14, 13, 6);
  asu.add(flare);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), M.light);
  tip.position.set(-14, 26.2, 6);
  asu.add(tip);
  asu.position.set(-425, 0, -91);
  g.add(asu);

  // power / information bays + office (plan labels)
  const shed = (x, z, w, h, d, mat) => {
    const b = mark(box(w, h, d, mat));
    b.position.set(x, h / 2, z);
    return b;
  };
  g.add(shed(125, -135, 40, 8, 12, M.whitePaint)); // power bay 1
  g.add(shed(125, -118, 30, 7, 10, M.whitePaint)); // information bay 1
  g.add(shed(-316, -140, 35, 8, 12, M.primer)); // power bay 2 (future)
  g.add(shed(-308, -122, 25, 7, 10, M.primer)); // information bay 2 (future)
  const office = mark(box(18, 6, 10, M.whitePaint));
  office.position.set(-346, 3, -126);
  g.add(office);
  const winStrip = mark(box(18.2, 1.4, 10.2, M.darkSteel));
  winStrip.position.set(-346, 4.2, -126);
  g.add(winStrip);

  // commodity trenches (plan): three covered runs
  for (let i = 0; i < 3; i++) {
    const t = mark(box(44, 1.3, 3, M.concrete));
    t.position.set(-330, 0.65, -110 + i * 5);
    t.rotation.y = 0.06;
    g.add(t);
  }

  // break room
  const br = mark(box(25, 6, 12, M.whitePaint));
  br.position.set(-180, 3, -17);
  g.add(br);
  const brRoof = mark(box(25.6, 0.4, 12.6, M.darkSteel));
  brRoof.position.set(-180, 6.2, -17);
  g.add(brRoof);

  // parking lot + port-a-john strip + pooled cars (plan strip north of highway)
  const lot = new THREE.Mesh(new THREE.BoxGeometry(90, 0.16, 46), M.gravel);
  lot.position.set(-372, 0.08, -206);
  lot.receiveShadow = true;
  g.add(lot);
  const johns = [];
  for (let i = 0; i < 12; i++) {
    const j = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.3, 1.15), M.scarf);
    j.position.set(-392 + i * 1.45, 1.15, -192);
    j.updateMatrix();
    johns.push(j.geometry.clone().applyMatrix4(j.matrix));
  }
  g.add(merged(johns, M.scarf, 'portajohns'));

  return g;
}

/* -------------------------------------------------------- production site */

function buildCybertruck(M) {
  // one angular wedge truck, merged, for instancing
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.45);
  shape.lineTo(0.15, 1.85);
  shape.lineTo(2.9, 1.9);
  shape.lineTo(5.65, 0.95);
  shape.lineTo(5.65, 0.45);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2.05, bevelEnabled: false });
  geo.translate(-2.8, 0, -1.02);
  const parts = [geo];
  for (const [wx, wz] of [[-1.9, 1.02], [-1.9, -1.02], [1.9, 1.02], [1.9, -1.02]]) {
    const wgeo = new THREE.CylinderGeometry(0.46, 0.46, 0.36, 12);
    wgeo.rotateX(Math.PI / 2);
    wgeo.translate(wx, 0.46, wz);
    parts.push(wgeo);
  }
  const m = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), M.cyberSteel);
  return mark(m);
}

function buildProductionSite(M, rng) {
  const g = new THREE.Group();
  g.name = 'ProductionSite';

  const bigShed = (x, z, w, d, h, faceMat, opts = {}) => {
    const b = new THREE.Group();
    const body = mark(box(w, h, d, M.darkBuilding));
    body.position.y = h / 2;
    b.add(body);
    const band = mark(box(w + 0.4, 12, d + 0.4, M.whitePaint));
    band.position.y = 6;
    b.add(band);
    const glass = mark(box(w + 0.3, 5, d + 0.3, M.darkSteel));
    glass.position.y = 14.5;
    b.add(glass);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, h * 0.8), faceMat);
    face.position.set(0, h * 0.55, d / 2 + 0.25);
    b.add(face);
    b.position.set(x, 0, z);
    return b;
  };

  // Mega Bay 1 + 2 (Feb 2026: both standing, 2 has roof cranes + scaffolds)
  g.add(bigShed(-1450, -250, 112, 64, 80, M.megaBayFace));
  g.add(bigShed(-1590, -250, 116, 66, 84, M.megaBayFace));

  const roofCrane = (x, z, yaw, mat) => {
    const c = new THREE.Group();
    const mast = mark(box(1.5, 30, 1.5, mat));
    mast.position.y = 15;
    c.add(mast);
    const jib = mark(box(26, 1.1, 1.1, mat));
    jib.position.set(11, 30.5, 0);
    c.add(jib);
    const counter = mark(box(9, 1.4, 1.4, mat));
    counter.position.set(-6, 30.5, 0);
    c.add(counter);
    const cab = mark(box(2.2, 2, 2, M.darkSteel));
    cab.position.set(20, 28.6, 0);
    c.add(cab);
    c.position.set(x, 84, z);
    c.rotation.y = yaw;
    return c;
  };
  g.add(roofCrane(-1575, -240, 0.5, M.red));
  g.add(roofCrane(-1608, -262, 2.6, M.red));

  // Starfactory shed rows
  for (let i = 0; i < 3; i++) {
    const shed = mark(box(92, 13, 30, M.whitePaint));
    shed.position.set(-1830, 6.5, -230 - i * 38);
    g.add(shed);
    const roof = mark(box(92.6, 0.5, 30.6, M.greySteel));
    roof.position.set(-1830, 13.2, -230 - i * 38);
    g.add(roof);
  }

  // old high bay
  const hb = mark(box(44, 40, 34, M.whitePaint));
  hb.position.set(-1290, 20, -240);
  g.add(hb);
  const hbDoor = mark(box(12, 24, 0.6, M.darkSteel));
  hbDoor.position.set(-1290, 12, -222.8);
  g.add(hbDoor);

  // rocket garden: boosters upright, ships horizontal, container stacks
  const garden = new THREE.Group();
  const padG = new THREE.Mesh(new THREE.BoxGeometry(95, 0.2, 62), M.gravel);
  padG.position.y = 0.1;
  padG.receiveShadow = true;
  garden.add(padG);
  for (const x of [-30, -8]) {
    const booster = mark(cyl(4.5, 4.5, 42, 32, M.hull));
    booster.position.set(x, 21, -12);
    garden.add(booster);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(4.5, 9, 32), M.hull);
    nose.position.set(x, 46.5, -12);
    nose.castShadow = true;
    garden.add(nose);
  }
  for (const z of [8, 20]) {
    const ship = mark(cyl(4.5, 4.5, 48, 32, M.hull));
    ship.rotation.z = Math.PI / 2;
    ship.position.set(12, 5.4, z);
    garden.add(ship);
    for (const cx of [-12, 12]) {
      const cradle = mark(box(2.2, 3.2, 3, M.darkSteel));
      cradle.position.set(12 + cx, 1.6, z);
      garden.add(cradle);
    }
  }
  const contColors = [0x8a5f43, 0x3a5d8a, 0x9a978f, 0x5a6a5a, 0x8a3a3a];
  for (let i = 0; i < 16; i++) {
    const c = mark(box(6, 2.6, 2.6, new THREE.MeshStandardMaterial({ color: contColors[i % contColors.length], roughness: 0.85, metalness: 0.2 })));
    c.position.set(-44 + (i % 4) * 6.4, 1.3 + Math.floor(i / 8) * 2.6, 26 + Math.floor(i / 4) * 3);
    c.rotation.y = (rng() - 0.5) * 0.2;
    garden.add(c);
  }
  garden.position.set(-1345, 0, -300);
  g.add(garden);

  // LR11000-class crawler crane
  const crawler = new THREE.Group();
  for (const s of [-1, 1]) {
    const track = mark(box(13, 2.6, 2.4, M.darkSteel));
    track.position.set(0, 1.3, s * 4.4);
    crawler.add(track);
  }
  const bodyC = mark(box(10, 3.6, 9.5, M.yellow));
  bodyC.position.y = 4.4;
  crawler.add(bodyC);
  const boomSegs = [];
  const boomLen = 62;
  const boomDir = new THREE.Vector3(Math.cos(1.15), Math.sin(1.15), 0);
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(boomLen / 8, 1.7, 1.7), M.yellow);
    seg.position.copy(boomDir.clone().multiplyScalar(4 + (i * boomLen) / 8 + boomLen / 16));
    seg.position.add(new THREE.Vector3(0, 6, 0));
    seg.rotation.z = 1.15;
    seg.updateMatrix();
    boomSegs.push(seg.geometry.clone().applyMatrix4(seg.matrix));
  }
  crawler.add(merged(boomSegs, M.yellow, 'crawlerBoom'));
  const pendant = mark(cyl(0.06, 0.06, 50, 6, M.darkSteel));
  pendant.position.set(13, 29, 0);
  pendant.rotation.z = -0.46;
  crawler.add(pendant);
  crawler.position.set(-1395, 0, -286);
  crawler.rotation.y = 0.7;
  g.add(crawler);

  // Starhopper, retired prototype by the road (photo reference)
  const hopper = new THREE.Group();
  const hop = mark(cyl(6, 6, 17, 28, M.rust));
  hop.position.y = 9.5;
  hopper.add(hop);
  const hopTop = mark(cyl(6, 3.2, 4, 28, M.rust));
  hopTop.position.y = 20;
  hopper.add(hopTop);
  const legs = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 8), M.darkSteel);
    leg.position.set(5.2 * Math.cos(a), 2.4, 5.2 * Math.sin(a));
    leg.rotation.z = 0.28 * Math.cos(a);
    leg.rotation.x = -0.28 * Math.sin(a);
    leg.updateMatrix();
    legs.push(leg.geometry.clone().applyMatrix4(leg.matrix));
  }
  hopper.add(merged(legs, M.darkSteel, 'hopperLegs'));
  const hopScorch = new THREE.Mesh(new THREE.CircleGeometry(11, 28), M.scorch);
  hopScorch.rotation.x = -Math.PI / 2;
  hopScorch.position.y = 0.06;
  hopper.add(hopScorch);
  hopper.position.set(-1755, 0, -200);
  g.add(hopper);

  // vehicle lots: cybertrucks + teslas along the frontage
  const lot = new THREE.Mesh(new THREE.BoxGeometry(110, 0.16, 40), M.gravel);
  lot.position.set(-1530, 0.08, -196);
  lot.receiveShadow = true;
  g.add(lot);

  M.cyberSteel = new THREE.MeshStandardMaterial({ color: 0x9fa4a8, roughness: 0.35, metalness: 0.85, envMapIntensity: 1.2 });
  const truckGeo = buildCybertruck(M).geometry;
  const trucks = new THREE.InstancedMesh(truckGeo, M.cyberSteel, 10);
  trucks.name = 'Cybertrucks';
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  for (let i = 0; i < 10; i++) {
    eul.set(0, Math.PI / 2 + (rng() - 0.5) * 0.06, 0);
    q.setFromEuler(eul);
    m4.compose(new THREE.Vector3(-1572 + i * 9.4, 0.1, -186), q, new THREE.Vector3(1, 1, 1));
    trucks.setMatrixAt(i, m4);
  }
  trucks.castShadow = true;
  trucks.frustumCulled = false; // instances sit far from the base-geometry bounds
  g.add(trucks);

  const teslaParts = [];
  const tb = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.9, 1.95));
  tb.position.y = 0.85;
  tb.updateMatrix();
  teslaParts.push(tb.geometry.clone().applyMatrix4(tb.matrix));
  const tc = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.62, 1.75));
  tc.position.set(-0.2, 1.55, 0);
  tc.updateMatrix();
  teslaParts.push(tc.geometry.clone().applyMatrix4(tc.matrix));
  const teslaGeo = mergeGeometries(teslaParts);
  const teslas = new THREE.InstancedMesh(teslaGeo, M.paint, 8);
  teslas.name = 'Teslas';
  const carCols = [0xd8d8d8, 0x222226, 0x8a9096, 0x7a1f1f, 0xd8d8d8, 0x2a3444, 0xd8d8d8, 0x3a3d42];
  for (let i = 0; i < 8; i++) {
    eul.set(0, Math.PI / 2, 0);
    q.setFromEuler(eul);
    m4.compose(new THREE.Vector3(-1500 + i * 6.2, 0.1, -206), q, new THREE.Vector3(1, 1, 1));
    teslas.setMatrixAt(i, m4);
    teslas.setColorAt(i, new THREE.Color(carCols[i]));
  }
  teslas.castShadow = true;
  teslas.frustumCulled = false;
  g.add(teslas);

  // palms along the Mega Bay frontage
  const palmGeoTrunks = [];
  const palmGeoFronds = [];
  for (let i = 0; i < 12; i++) {
    const x = -1620 + i * 30;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 7, 8));
    trunk.position.set(x, 3.5, -168);
    trunk.rotation.z = (rng() - 0.5) * 0.12;
    trunk.updateMatrix();
    palmGeoTrunks.push(trunk.geometry.clone().applyMatrix4(trunk.matrix));
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * TAU + 0.3;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.42, 3.4, 4));
      frond.scale.set(1, 1, 0.22);
      frond.position.set(x + Math.cos(a) * 1.4, 7.1 - 0.35, -168 + Math.sin(a) * 1.4);
      frond.rotation.set(Math.sin(a) * 1.1, -a, Math.cos(a) * -1.1);
      frond.updateMatrix();
      palmGeoFronds.push(frond.geometry.clone().applyMatrix4(frond.matrix));
    }
  }
  g.add(merged(palmGeoTrunks, M.palmTrunk, 'palmTrunks'));
  g.add(merged(palmGeoFronds, M.palmFrond, 'palmFronds'));

  return g;
}

/* --------------------------------------------------------- entrance props */

/* "ELON aka Memelord" bronze bust (user-supplied Getty reference angles):
 * chest + shoulders + neck + sculpted head with swept hair, band-aid on the
 * right cheek, teal scarf, on a concrete pedestal with an engraved plaque. */
function buildBust(M) {
  const g = new THREE.Group();
  g.name = 'ElonBust';

  const ped = mark(box(2.3, 1.2, 1.7, M.concrete));
  ped.position.y = 0.6;
  g.add(ped);
  const slab = mark(box(2.7, 0.16, 2.1, M.concrete));
  slab.position.y = 1.28;
  g.add(slab);

  const plaqueC = cv(256, 192);
  {
    const c = plaqueC.getContext('2d');
    c.fillStyle = '#3d3327';
    c.fillRect(0, 0, 256, 192);
    c.strokeStyle = '#5a4d3a';
    c.lineWidth = 6;
    c.strokeRect(8, 8, 240, 176);
    c.fillStyle = '#d8cfbe';
    c.textAlign = 'center';
    c.font = 'bold 56px Arial';
    c.fillText('ELON', 128, 70);
    c.font = '26px Arial';
    c.fillText('aka Memelord', 128, 112);
    c.font = '18px Arial';
    c.fillText('By ElonMWA on BASE', 128, 148);
  }
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.54), new THREE.MeshStandardMaterial({ map: tex(plaqueC), roughness: 0.5, metalness: 0.6 }));
  plaque.position.set(0, 0.86, 0.86);
  g.add(plaque);

  const B = M.bronze;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), B);
  chest.scale.set(1.0, 0.78, 0.62);
  chest.position.y = 1.95;
  chest.castShadow = true;
  g.add(chest);
  for (const s of [-1, 1]) {
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), B);
    sh.position.set(s * 0.72, 2.2, 0);
    sh.castShadow = true;
    g.add(sh);
  }
  const neck = mark(cyl(0.3, 0.36, 0.55, 14, B));
  neck.position.set(0, 2.62, 0.05);
  neck.rotation.x = -0.08;
  g.add(neck);

  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 18), B);
  skull.scale.set(0.95, 1.12, 1.0);
  skull.castShadow = true;
  head.add(skull);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), B);
  jaw.scale.set(0.82, 0.72, 0.92);
  jaw.position.set(0, -0.22, 0.14);
  head.add(jaw);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), B);
  chin.position.set(0, -0.38, 0.32);
  head.add(chin);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 10), B);
  nose.rotation.x = Math.PI / 2 + 0.15;
  nose.position.set(0, -0.02, 0.52);
  head.add(nose);
  const brow = mark(box(0.38, 0.07, 0.12, B));
  brow.position.set(0, 0.18, 0.47);
  head.add(brow);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.eye);
    eye.position.set(s * 0.16, 0.1, 0.47);
    head.add(eye);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), B);
    ear.scale.set(0.5, 1, 0.8);
    ear.position.set(s * 0.46, -0.03, 0.02);
    head.add(ear);
  }
  const lipTop = mark(box(0.2, 0.05, 0.07, B));
  lipTop.position.set(0, -0.13, 0.45);
  head.add(lipTop);
  const lipBot = mark(box(0.18, 0.045, 0.06, B));
  lipBot.position.set(0, -0.19, 0.44);
  head.add(lipBot);
  // swept-back hair: skullcap + ridges
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.53, 22, 14, 0, TAU, 0, 1.65), B);
  cap.position.set(0, 0.03, -0.05);
  head.add(cap);
  for (let i = 0; i < 4; i++) {
    const ridge = mark(box(0.07, 0.06, 0.54, B));
    ridge.position.set(-0.19 + i * 0.13, 0.45 - i * 0.015, -0.11 - i * 0.05);
    ridge.rotation.x = -0.5;
    head.add(ridge);
  }
  // pink band-aid, right cheek
  const pad = mark(box(0.26, 0.085, 0.03, M.bandaid));
  pad.position.set(-0.21, 0.03, 0.44);
  pad.rotation.z = 0.55;
  head.add(pad);
  const rip = mark(box(0.14, 0.11, 0.03, M.eye));
  rip.position.set(0.13, -0.3, 0.41);
  head.add(rip);
  head.position.set(0, 3.16, 0.02);
  head.rotation.y = -0.55;
  head.rotation.x = 0.08;
  g.add(head);

  // teal scarf
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 10, 24), M.scarf);
  wrap.rotation.x = Math.PI / 2 - 0.12;
  wrap.scale.set(1, 1, 0.72);
  wrap.position.set(0, 2.6, 0.02);
  wrap.castShadow = true;
  g.add(wrap);
  const tail1 = mark(box(0.42, 0.75, 0.06, M.scarf));
  tail1.position.set(-0.3, 2.1, 0.28);
  tail1.rotation.z = 0.35;
  tail1.rotation.x = -0.15;
  g.add(tail1);
  const tail2 = mark(box(0.34, 0.55, 0.06, M.scarf));
  tail2.position.set(0.24, 2.2, 0.3);
  tail2.rotation.z = -0.3;
  g.add(tail2);

  return g;
}

function canvasMaterial(w, h, draw, opts = {}) {
  const c = cv(w, h);
  draw(c.getContext('2d'), w, h);
  return new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.7, metalness: 0.05, ...opts });
}

function buildEntranceProps(M) {
  const g = new THREE.Group();
  g.name = 'EntranceProps';

  // Elon bust at the roadside pullout, facing the highway bend
  const bust = buildBust(M);
  bust.position.set(-420, 0, -126);
  bust.rotation.y = 1.92;
  g.add(bust);
  const bustPad = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24), M.gravel);
  bustPad.rotation.x = -Math.PI / 2;
  bustPad.position.set(-420, 0.03, -126);
  g.add(bustPad);

  // Ad Astra plywood billboard across the road
  {
    const mat = canvasMaterial(512, 384, (c) => {
      c.fillStyle = '#c9b28a';
      c.fillRect(0, 0, 512, 384);
      c.strokeStyle = '#6a5232';
      c.lineWidth = 8;
      c.strokeRect(10, 10, 492, 364);
      c.fillStyle = '#4a3826';
      c.font = 'bold 54px Georgia';
      c.textAlign = 'center';
      c.fillText('Ad Astra', 256, 70);
      // hand-drawn portrait
      c.strokeStyle = '#4a3826';
      c.lineWidth = 6;
      c.beginPath();
      c.ellipse(256, 220, 78, 100, 0, 0, TAU);
      c.stroke();
      c.beginPath();
      c.moveTo(178, 200);
      c.quadraticCurveTo(200, 120, 300, 118);
      c.quadraticCurveTo(340, 130, 334, 190);
      c.stroke();
      c.beginPath();
      c.arc(228, 215, 7, 0, TAU);
      c.arc(288, 215, 7, 0, TAU);
      c.stroke();
      c.beginPath();
      c.moveTo(230, 270);
      c.quadraticCurveTo(256, 282, 284, 268);
      c.stroke();
    });
    const bb = new THREE.Group();
    for (const s of [-1, 1]) {
      const post = mark(cyl(0.12, 0.12, 2.6, 8, M.palmTrunk));
      post.position.set(s * 1.2, 1.3, 0);
      bb.add(post);
    }
    const board = mark(box(3.6, 2.7, 0.14, M.palmTrunk));
    board.position.y = 2.9;
    bb.add(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.55), mat);
    face.position.set(0, 2.9, 0.085);
    bb.add(face);
    bb.position.set(-418, 0, -176);
    bb.rotation.y = 2.7;
    g.add(bb);
  }

  // STARBASE street sign (photo reference: blue blade, white arrow)
  {
    const mat = canvasMaterial(512, 256, (c) => {
      c.fillStyle = '#1c5fb0';
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 14;
      c.strokeRect(14, 14, 484, 228);
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.font = 'bold 78px Arial';
      c.fillText('STARBASE', 256, 118);
      c.beginPath();
      c.moveTo(256, 145);
      c.lineTo(296, 195);
      c.lineTo(271, 195);
      c.lineTo(271, 228);
      c.lineTo(241, 228);
      c.lineTo(241, 195);
      c.lineTo(216, 195);
      c.closePath();
      c.fill();
    });
    const post = mark(cyl(0.07, 0.07, 3.4, 8, M.alu));
    post.position.set(-300, 1.7, -146);
    g.add(post);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 1.6), M.alu);
    blade.position.set(-300, 3.7, -146);
    g.add(blade);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), mat);
    face.position.set(-300.05, 3.7, -146);
    face.rotation.y = -Math.PI / 2; // faces west, toward eastbound traffic
    g.add(face);
  }

  // GATEWAY TO MARS ground sign
  {
    const mat = canvasMaterial(1024, 160, (c) => {
      c.fillStyle = '#101114';
      c.fillRect(0, 0, 1024, 160);
      c.fillStyle = '#e8e8e8';
      c.textAlign = 'center';
      c.font = 'bold 92px Arial';
      c.fillText('GATEWAY TO MARS', 512, 112);
    });
    const wall = mark(box(0.5, 1.8, 12, M.darkBuilding));
    wall.position.set(-252, 0.9, -138);
    g.add(wall);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 1.6), mat);
    face.position.set(-252.3, 0.95, -138);
    face.rotation.y = -Math.PI / 2; // faces west
    g.add(face);
  }

  // City of Starbase monument wall + seal
  {
    const mat = canvasMaterial(512, 512, (c) => {
      c.fillStyle = '#14151a';
      c.beginPath();
      c.arc(256, 256, 240, 0, TAU);
      c.fill();
      c.strokeStyle = '#e8e8e8';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(256, 256, 224, 0, TAU);
      c.stroke();
      c.beginPath();
      c.arc(256, 256, 190, 0, TAU);
      c.stroke();
      c.fillStyle = '#e8e8e8';
      c.textAlign = 'center';
      c.font = 'bold 44px Arial';
      c.fillText('THE CITY OF', 256, 150);
      c.fillText('STARBASE', 256, 392);
      // rocket silhouette
      c.beginPath();
      c.moveTo(256, 180);
      c.quadraticCurveTo(286, 240, 272, 320);
      c.lineTo(240, 320);
      c.quadraticCurveTo(226, 240, 256, 180);
      c.fill();
      c.beginPath();
      c.moveTo(240, 320);
      c.lineTo(272, 320);
      c.lineTo(256, 350);
      c.closePath();
      c.fill();
    });
    const wall = mark(box(14, 3.2, 0.8, M.stucco));
    wall.position.set(-482, 1.6, -152);
    g.add(wall);
    const cap = mark(box(14.6, 0.25, 1.1, M.stucco));
    cap.position.set(-482, 3.3, -152);
    g.add(cap);
    const seal = new THREE.Mesh(new THREE.CircleGeometry(1.45, 40), mat);
    seal.position.set(-482, 1.9, -152.45);
    seal.rotation.y = Math.PI; // faces the highway, north side
    g.add(seal);
  }

  return g;
}

/* ------------------------------------------------------------------ scrub */

function buildScrub(M, rng) {
  const inside = (x, z) =>
    (x > -470 && x < 190 && z > -160 && z < 110) || // compound
    (x > -1945 && x < -1165 && z > -340 && z < -158) || // production campus
    Math.abs(z + 157) < 20 || // highway
    x > 415 || // dunes + beach stay bare
    Math.hypot(x + 420, z + 126) < 8; // bust pullout

  const geo = new THREE.SphereGeometry(1, 6, 4);
  const mat = new THREE.MeshStandardMaterial({ color: 0x5c6b45, roughness: 0.95, metalness: 0 });
  const tufts = new THREE.InstancedMesh(geo, mat, 420);
  tufts.name = 'Scrub';
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  let placed = 0;
  while (placed < 420) {
    const x = -2500 + rng() * 2900;
    const z = -1000 + rng() * 1800;
    if (inside(x, z)) continue;
    const s = 1.1 + rng() * 1.6;
    eul.set(0, rng() * TAU, 0);
    q.setFromEuler(eul);
    m4.compose(new THREE.Vector3(x, s * 0.3, z), q, new THREE.Vector3(s, s * 0.5, s));
    tufts.setMatrixAt(placed, m4);
    const shade = 0.8 + rng() * 0.5;
    tufts.setColorAt(placed, new THREE.Color(shade * 0.36, shade * 0.42, shade * 0.27));
    placed++;
  }
  tufts.castShadow = true;
  tufts.frustumCulled = false;
  return tufts;
}

/* Soft contact shadow: a radial-gradient disc that grounds a structure.
 * (Real SSAO is unavailable — it breaks on the instanced hex tiles — so each
 * major structure gets one of these at its base.) */
function contactShadow(M, x, z, r, alpha = 0.34) {
  const c = cv(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, `rgba(10,10,12,${alpha})`);
  gr.addColorStop(0.55, `rgba(10,10,12,${alpha * 0.55})`);
  gr.addColorStop(1, 'rgba(10,10,12,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r, 32),
    new THREE.MeshBasicMaterial({ map: tex(c, false), transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.05, z);
  m.renderOrder = 2;
  m.receiveShadow = false;
  return m;
}

/* ------------------------------------------------------------------ world */

export function buildStarbase(MAT, rng) {
  const root = new THREE.Group();
  root.name = 'Starbase';

  const M = makeSiteMaterials(MAT, rng);

  root.add(buildTerrain(M, rng));
  root.add(buildWater(M));
  root.add(buildRoads(M));
  root.add(buildFences(M));
  root.add(buildLaunchCore(M));

  // towers face their mounts: A yawed toward the OLM, B due south of Pad B
  root.add(buildTower(M, -38, -10, 148, Math.atan2(38, 10)));
  root.add(buildTower(M, -370, -43, 146, Math.atan2(-2, 106)));
  root.add(buildPadB(M));

  root.add(buildTankFarm(M));
  root.add(buildWaterFarms(M));
  root.add(buildSupport(M));
  root.add(buildProductionSite(M, rng));
  root.add(buildEntranceProps(M));
  root.add(buildScrub(M, rng));

  // contact-shadow discs under the major structures
  root.add(contactShadow(M, 0, 0, 24, 0.4)); // OLM-A
  root.add(contactShadow(M, -38, -10, 17, 0.38)); // Tower A
  root.add(contactShadow(M, -370, -43, 16, 0.38)); // Tower B
  root.add(contactShadow(M, -372, 56, 26, 0.4)); // Pad B wedge
  for (let i = 0; i < 11; i++) root.add(contactShadow(M, -150 + i * 6.6, -101, 4.2, 0.3));
  for (let i = 0; i < 11; i++) root.add(contactShadow(M, -150 + i * 6.6, -77, 4.2, 0.3));
  for (const x of [-8, 10, 28, 46]) root.add(contactShadow(M, x, -121, 11, 0.36));
  for (const x of [1, 19]) root.add(contactShadow(M, x, -96, 11, 0.36));
  for (let c = 0; c < 3; c++) root.add(contactShadow(M, -102 + c * 8.4, -3, 11, 0.32));
  for (let c = 0; c < 3; c++) root.add(contactShadow(M, -102 + c * 8.4, 5.5, 11, 0.32));
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) root.add(contactShadow(M, -347 + c * 12.5, -76 + r * 7.6, 10, 0.3));
  root.add(contactShadow(M, -200, -40, 12, 0.34)); // sphere tank
  root.add(contactShadow(M, -425, -91, 16, 0.34)); // ASU
  root.add(contactShadow(M, 125, -135, 22, 0.32)); // power bay
  root.add(contactShadow(M, -180, -17, 15, 0.32)); // break room
  root.add(contactShadow(M, -1450, -250, 62, 0.4)); // Mega Bay 1
  root.add(contactShadow(M, -1590, -250, 64, 0.4)); // Mega Bay 2
  root.add(contactShadow(M, -1830, -245, 55, 0.32)); // Starfactory
  root.add(contactShadow(M, -1290, -240, 26, 0.34)); // high bay
  root.add(contactShadow(M, -1345, -300, 52, 0.36)); // rocket garden
  root.add(contactShadow(M, -1395, -286, 20, 0.36)); // crawler
  root.add(contactShadow(M, -1755, -200, 15, 0.36)); // Starhopper
  root.add(contactShadow(M, -1530, -196, 60, 0.32)); // vehicle lot
  root.add(contactShadow(M, -420, -126, 6, 0.34)); // bust

  return root;
}
