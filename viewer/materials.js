/* Procedural material library: brushed stainless, ablative tiles, concrete.
 *
 * Everything is generated into canvases at load time — no external image files,
 * so the viewer stays a single portable artifact.
 */
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(canvas, srgb = false, aniso = 8) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ steel */

function steelCanvases(rng) {
  const W = 1024;
  const H = 1024;
  const map = cv(W, H);
  const rgh = cv(W, H);
  const bmp = cv(W, H);
  const M = map.getContext('2d');
  const Rg = rgh.getContext('2d');
  const B = bmp.getContext('2d');

  // albedo: near-white so the material colour supplies the steel tint
  M.fillStyle = '#eceef0';
  M.fillRect(0, 0, W, H);

  // roughness: mid grey ≈ 0.27, seams get rougher
  Rg.fillStyle = '#4b4b4b';
  Rg.fillRect(0, 0, W, H);

  // bump: flat plate
  B.fillStyle = '#808080';
  B.fillRect(0, 0, W, H);

  // ---- brushed vertical grain
  for (let i = 0; i < 1600; i++) {
    const x = rng() * W;
    const w = 0.6 + rng() * 2.6;
    const dark = rng() < 0.5;
    const a = 0.012 + rng() * 0.045;
    M.fillStyle = dark ? `rgba(90,96,104,${a})` : `rgba(255,255,255,${a * 1.6})`;
    M.fillRect(x, 0, w, H);
    Rg.fillStyle = dark ? `rgba(0,0,0,${a * 1.1})` : `rgba(255,255,255,${a * 0.9})`;
    Rg.fillRect(x, 0, w, H);
  }

  // ---- broad mill-sheet mottle: soft vertical bands of slightly different polish
  for (let i = 0; i < 44; i++) {
    const x = rng() * W;
    const w = 20 + rng() * 150;
    const g = M.createLinearGradient(x, 0, x + w, 0);
    const a = 0.02 + rng() * 0.05;
    g.addColorStop(0, 'rgba(120,126,134,0)');
    g.addColorStop(0.5, `rgba(120,126,134,${a})`);
    g.addColorStop(1, 'rgba(120,126,134,0)');
    M.fillStyle = g;
    M.fillRect(x, 0, w, H);
    Rg.fillStyle = g;
    Rg.fillRect(x, 0, w, H);
  }

  // ---- horizontal barrel weld ring (one per texture tile)
  const seamH = 7;
  const drawSeamH = (y) => {
    const g = M.createLinearGradient(0, y - seamH, 0, y + seamH);
    g.addColorStop(0, 'rgba(90,94,100,0.00)');
    g.addColorStop(0.42, 'rgba(80,84,90,0.30)');
    g.addColorStop(0.5, 'rgba(58,62,68,0.55)');
    g.addColorStop(0.58, 'rgba(80,84,90,0.30)');
    g.addColorStop(1, 'rgba(90,94,100,0.00)');
    M.fillStyle = g;
    M.fillRect(0, y - seamH, W, seamH * 2);
    const g2 = Rg.createLinearGradient(0, y - 6, 0, y + 6);
    g2.addColorStop(0, 'rgba(255,255,255,0)');
    g2.addColorStop(0.5, 'rgba(190,190,190,0.75)');
    g2.addColorStop(1, 'rgba(255,255,255,0)');
    Rg.fillStyle = g2;
    Rg.fillRect(0, y - 6, W, 12);
    const g3 = B.createLinearGradient(0, y - 5, 0, y + 5);
    g3.addColorStop(0, 'rgba(128,128,128,0)');
    g3.addColorStop(0.45, 'rgba(40,40,40,0.9)');
    g3.addColorStop(0.55, 'rgba(215,215,215,0.55)');
    g3.addColorStop(1, 'rgba(128,128,128,0)');
    B.fillStyle = g3;
    B.fillRect(0, y - 5, W, 10);
  };
  drawSeamH(3);
  drawSeamH(H - 3);

  // ---- vertical panel seams (4 panels around one barrel)
  for (let p = 0; p < 4; p++) {
    const x = (p / 4) * W + 0.5;
    M.fillStyle = 'rgba(70,74,80,0.30)';
    M.fillRect(x - 1.4, 0, 2.8, H);
    M.fillStyle = 'rgba(255,255,255,0.22)';
    M.fillRect(x + 1.4, 0, 1.2, H);
    Rg.fillStyle = 'rgba(150,150,150,0.5)';
    Rg.fillRect(x - 1.6, 0, 3.2, H);
    B.fillStyle = 'rgba(48,48,48,0.85)';
    B.fillRect(x - 1.2, 0, 2.4, H);
  }

  // ---- weld beads: tiny tac-weld dots along the horizontal seams
  for (let i = 0; i < 220; i++) {
    const x = rng() * W;
    const y = rng() < 0.5 ? 3 : H - 3;
    const r = 1.2 + rng() * 1.8;
    M.fillStyle = `rgba(60,64,70,${0.10 + rng() * 0.18})`;
    M.beginPath();
    M.arc(x, y, r, 0, Math.PI * 2);
    M.fill();
    B.fillStyle = 'rgba(190,190,190,0.5)';
    B.beginPath();
    B.arc(x, y, r, 0, Math.PI * 2);
    B.fill();
  }

  // ---- faint heat discolouration blooms (engine-end of a barrel)
  for (let i = 0; i < 12; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const rr = 40 + rng() * 190;
    const g = M.createRadialGradient(x, y, 0, x, y, rr);
    const warm = rng() < 0.5;
    g.addColorStop(0, warm ? 'rgba(210,180,150,0.10)' : 'rgba(150,170,205,0.09)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    M.fillStyle = g;
    M.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }

  return {
    map: tex(map, true),
    roughnessMap: tex(rgh, false),
    bumpMap: tex(bmp, false),
  };
}

/* ------------------------------------------------------------- ablative tile */

/* Seamless pointy-top hex grid used for the distance-LOD shell. One hex is
 * ~0.29 m on the vehicle; the patch is 22 x 26 hexes so it repeats with no join.
 * HEX_PATCH is the physical size the patch covers, so the shell can scale UVs
 * to keep tile size constant. */
/* Painted-steel panel texture: horizontal seam lines, faint vertical panel
 * joints, grime that concentrates toward the bottom edge of each tile. */
function panelSeamCanvas(rng) {
  const S = 512;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#b8bcc0';
  g.fillRect(0, 0, S, S);
  // per-tile mottle
  for (let i = 0; i < 900; i++) {
    const v = 168 + Math.floor(rng() * 36);
    g.fillStyle = `rgba(${v},${v + 2},${v + 6},0.10)`;
    g.fillRect(rng() * S, rng() * S, 3 + rng() * 7, 3 + rng() * 7);
  }
  // horizontal seams (stacked panels)
  for (let y = 0; y < S; y += 43) {
    g.fillStyle = 'rgba(60,62,66,0.35)';
    g.fillRect(0, y, S, 1.4);
    g.fillStyle = 'rgba(255,255,255,0.20)';
    g.fillRect(0, y + 1.4, S, 1);
  }
  // vertical panel joints, staggered
  for (let row = 0; row < 12; row++) {
    const off = row % 2 ? 90 : 0;
    for (let x = off; x < S; x += 180) {
      g.fillStyle = 'rgba(60,62,66,0.30)';
      g.fillRect(x, row * 43, 1.2, 43);
    }
  }
  // base grime band
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, 'rgba(120,100,70,0)');
  gr.addColorStop(0.8, 'rgba(120,100,70,0.08)');
  gr.addColorStop(1, 'rgba(90,72,48,0.20)');
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  return c;
}

/* White tank paint: horizontal weld rings every few metres plus rust drips. */
function tankPaintCanvas(rng) {
  const S = 512;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#e6e4df';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) {
    const v = 222 + Math.floor(rng() * 22);
    g.fillStyle = `rgba(${v},${v},${v - 4},0.10)`;
    g.fillRect(rng() * S, rng() * S, 3 + rng() * 6, 3 + rng() * 6);
  }
  for (let y = 0; y < S; y += 64) {
    g.fillStyle = 'rgba(110,108,102,0.30)';
    g.fillRect(0, y, S, 1.6);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, y + 1.6, S, 1);
  }
  // rust drips from the weld rings
  for (let i = 0; i < 14; i++) {
    const x = rng() * S;
    const y = 64 + Math.floor(rng() * 7) * 64;
    g.strokeStyle = `rgba(140,88,48,${0.10 + rng() * 0.12})`;
    g.lineWidth = 1.5 + rng() * 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rng() - 0.5) * 6, y + 14 + rng() * 26);
    g.stroke();
  }
  return c;
}

/* Large concrete slab: expansion joints, aggregate, oil stains, tire scuffs. */
function slabCanvas(rng) {
  const S = 1024;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#b6b2a7';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = 172 + Math.floor(rng() * 30);
    g.fillStyle = `rgba(${v},${v - 3},${v - 8},0.12)`;
    g.fillRect(rng() * S, rng() * S, 2 + rng() * 4, 2 + rng() * 4);
  }
  // 8x8 m slab grid with saw-cut joints
  for (let i = 0; i <= 8; i++) {
    g.fillStyle = 'rgba(70,66,60,0.5)';
    g.fillRect(i * 128 - 1, 0, 2, S);
    g.fillRect(0, i * 128 - 1, S, 2);
    g.fillStyle = 'rgba(230,226,214,0.25)';
    g.fillRect(i * 128 + 1, 0, 1.5, S);
    g.fillRect(0, i * 128 + 1, S, 1.5);
  }
  // oil stains near the joints
  for (let i = 0; i < 10; i++) {
    const x = 20 + rng() * (S - 40);
    const y = 20 + rng() * (S - 40);
    const r = 12 + rng() * 30;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(40,38,34,0.22)');
    gr.addColorStop(1, 'rgba(40,38,34,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // tire scuffs
  for (let i = 0; i < 8; i++) {
    g.strokeStyle = 'rgba(50,48,44,0.10)';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(rng() * S, rng() * S);
    g.quadraticCurveTo(rng() * S, rng() * S, rng() * S, rng() * S);
    g.stroke();
  }
  return c;
}

/* Corrugated metal siding for the production sheds. */
function corrugCanvas(rng) {
  const S = 256;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#23262b';
  g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 16) {
    const gr = g.createLinearGradient(x, 0, x + 16, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    gr.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = gr;
    g.fillRect(x, 0, 16, S);
  }
  for (let i = 0; i < 400; i++) {
    const v = 30 + Math.floor(rng() * 20);
    g.fillStyle = `rgba(${v},${v + 1},${v + 3},0.15)`;
    g.fillRect(rng() * S, rng() * S, 2 + rng() * 4, 2 + rng() * 4);
  }
  return c;
}

/* Regenerative-cooling channels on the engine bell exterior: thin dark
 * vertical seams running up the bell, welded every few degrees. */
function nozzleChannelCanvas(rng) {
  const S = 256;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * S + (rng() - 0.5) * 2;
    g.fillStyle = `rgba(30,32,36,${0.32 + rng() * 0.25})`;
    g.fillRect(x, 0, 1.6, S);
  }
  // circumferential weld seams
  for (const y of [0.18, 0.55, 0.92]) {
    g.fillStyle = 'rgba(30,32,36,0.35)';
    g.fillRect(0, y * S, S, 1.2);
  }
  return c;
}

export const HEX_PATCH = { w: 5.91, h: 6.55 };

function hexTileCanvas(rng) {
  const R = 26;
  const px = Math.sqrt(3) * R;
  const py = 1.5 * R;
  const cols = 22;
  const rows = 26;
  const W = Math.round(px * cols);
  const H = Math.round(py * rows);
  const c = cv(W, H);
  const g = c.getContext('2d');

  g.fillStyle = '#0c0d0f';
  g.fillRect(0, 0, W, H);

  // flight reference (Houston Chronicle nose close-up): glossy black ceramics
  // with slight per-tile value drift, occasional grey replacements and coppery
  // re-entry staining
  const pal = ['#17181b', '#141519', '#1c1d21', '#101114', '#212226'];
  for (let j = -1; j <= rows; j++) {
    const par = ((j % 2) + 2) % 2;
    for (let i = -1; i <= cols; i++) {
      const cx = i * px + (par ? px / 2 : 0);
      const cy = j * py;
      const roll = rng();
      let fill = pal[(rng() * pal.length) | 0];
      if (roll < 0.007) fill = '#3f4045';
      else if (roll > 0.975) fill = '#4a3527';

      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 2 + (k * Math.PI) / 3;
        const x = cx + R * 0.945 * Math.cos(a);
        const y = cy + R * 0.945 * Math.sin(a);
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.strokeStyle = 'rgba(190,190,195,0.14)';
      g.lineWidth = 1.1;
      g.stroke();
    }
  }

  // broad soot / discolouration blooms so the field is not perfectly uniform
  for (let i = 0; i < 5; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const rr = 30 + rng() * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, `rgba(140,118,96,${0.03 + rng() * 0.05})`);
    gr.addColorStop(1, 'rgba(140,118,96,0)');
    g.fillStyle = gr;
    g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }

  return c;
}

function tileCanvas(rng) {
  const S = 256;
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#191a1d';
  g.fillRect(0, 0, S, S);
  // fine ceramic speckle
  for (let i = 0; i < 1600; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const a = rng() * 0.05;
    g.fillStyle = rng() < 0.5 ? `rgba(200,200,210,${a})` : `rgba(0,0,0,${a})`;
    g.fillRect(x, y, 1.2, 1.2);
  }
  // chipped / scuffed patches — on black these read as grey scuffs
  for (let i = 0; i < 9; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 2 + rng() * 11;
    g.fillStyle = `rgba(120,118,112,${0.05 + rng() * 0.1})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.5 + rng()), rng() * 3.14, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/* ---------------------------------------------------------------- concrete */

function concreteCanvas(rng, S = 1024, joints = true) {
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#a8a49a';
  g.fillRect(0, 0, S, S);
  // large-scale mottling
  for (let i = 0; i < 60; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 40 + rng() * 260;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = rng() < 0.55;
    gr.addColorStop(0, dark ? 'rgba(96,93,86,0.16)' : 'rgba(196,192,182,0.14)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fine aggregate speckle
  for (let i = 0; i < 14000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const a = 0.04 + rng() * 0.12;
    g.fillStyle = rng() < 0.5 ? `rgba(70,68,64,${a})` : `rgba(225,222,214,${a})`;
    g.fillRect(x, y, 1 + rng() * 1.6, 1 + rng() * 1.6);
  }
  // pour joints
  if (joints) {
    for (let i = 0; i <= 4; i++) {
      const p = (i / 4) * S;
      g.fillStyle = 'rgba(52,50,46,0.72)';
      g.fillRect(p - 2, 0, 4, S);
      g.fillRect(0, p - 2, S, 4);
      g.fillStyle = 'rgba(210,206,196,0.16)';
      g.fillRect(p + 2, 0, 2, S);
      g.fillRect(0, p + 2, S, 2);
    }
  }
  // stains
  for (let i = 0; i < 16; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 20 + rng() * 90;
    const gr = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    gr.addColorStop(0, `rgba(66,62,56,${0.05 + rng() * 0.10})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return c;
}

function scrubCanvas(rng, S = 1024) {
  const c = cv(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#8a7f62';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 30 + rng() * 200;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const pick = rng();
    const col = pick < 0.45 ? '94,102,66' : pick < 0.8 ? '122,110,84' : '70,66,52';
    gr.addColorStop(0, `rgba(${col},${0.10 + rng() * 0.16})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 14000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const a = 0.05 + rng() * 0.14;
    g.fillStyle = rng() < 0.5 ? `rgba(52,50,40,${a})` : `rgba(170,166,140,${a})`;
    g.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 2);
  }
  return c;
}

/* ------------------------------------------------------------------ library */

export function makeMaterials(rng) {
  const steel = steelCanvases(rng);
  const tileMap = tex(tileCanvas(rng), true, 4);
  const hexMap = tex(hexTileCanvas(rng), true, 8);
  const concrete = tex(concreteCanvas(rng, 1024, true), true, 8);
  const blast = tex(concreteCanvas(rng, 1024, false), true, 8);
  const scrub = tex(scrubCanvas(rng), true, 8);

  const MAT = {};

  // stainless steel skin — roughness comes entirely from the map
  MAT.hull = new THREE.MeshPhysicalMaterial({
    color: 0xb9bfc6,
    metalness: 1.0,
    roughness: 1.0,
    map: steel.map,
    roughnessMap: steel.roughnessMap,
    bumpMap: steel.bumpMap,
    bumpScale: 0.55,
    envMapIntensity: 1.35,
  });

  // same skin, a touch darker/duller for structural steel (mount, tower)
  MAT.structure = new THREE.MeshPhysicalMaterial({
    color: 0x9aa0a6,
    metalness: 0.9,
    roughness: 0.52,
    map: steel.map,
    roughnessMap: steel.roughnessMap,
    envMapIntensity: 1.0,
  });

  // galvanised tower steel: mostly diffuse, so it does not go black in shade
  MAT.tower = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.35,
    roughness: 0.62,
    envMapIntensity: 0.7,
    map: tex(panelSeamCanvas(rng), true, 1, 30), // panel seams every ~5 m up the column
    bumpMap: tex(panelSeamCanvas(rng), false, 1, 30),
    bumpScale: 0.04,
  });

  MAT.darkSteel = new THREE.MeshStandardMaterial({
    color: 0x3a3d42,
    metalness: 0.85,
    roughness: 0.5,
  });

  MAT.greySteel = new THREE.MeshStandardMaterial({
    color: 0x6b7076,
    metalness: 0.9,
    roughness: 0.45,
  });

  MAT.tile = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tileMap,
    roughness: 0.3, // flight tiles are glossy black ceramics (photo ref)
    metalness: 0.05,
    envMapIntensity: 1.2,
  });

  // Distance shell: no high-frequency detail on purpose. A 0.29 m hex grid is
  // far below a pixel at 500 m, and Cycles has no mip filtering for UV
  // textures, so any pattern here renders as speckle. Flat ceramic is both
  // correct at that scale and quiet.
  MAT.tileFar = new THREE.MeshStandardMaterial({
    color: 0x24262a,
    roughness: 0.42,
    metalness: 0.04,
    envMapIntensity: 0.9,
  });

  MAT.tileBacking = new THREE.MeshStandardMaterial({
    // dull steel: shows through the scattered missing tiles, while the thin
    // inter-tile gaps still read dark at scene distances
    color: 0x8a8a88,
    roughness: 0.5,
    metalness: 0.55,
    side: THREE.DoubleSide,
  });

  MAT.blanket = new THREE.MeshStandardMaterial({
    color: 0x141619,
    roughness: 0.72,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });

  MAT.nozzle = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 1.0,
    roughness: 0.22,
    vertexColors: true,
    envMapIntensity: 1.5,
    side: THREE.FrontSide,
    map: tex(nozzleChannelCanvas(rng), true, 4),
  });

  // bell interior: dark but not a mirror, or it reads as a black hole when the
  // pad lighting is the only thing reaching up inside the engine bay
  MAT.nozzleInner = new THREE.MeshStandardMaterial({
    color: 0x5b5d63,
    metalness: 0.42,
    roughness: 0.55,
    side: THREE.BackSide,
  });

  MAT.engine = new THREE.MeshStandardMaterial({
    color: 0x4a4d52,
    metalness: 0.92,
    roughness: 0.42,
  });

  MAT.engineDark = new THREE.MeshStandardMaterial({
    color: 0x2a2c30,
    metalness: 0.8,
    roughness: 0.55,
  });

  MAT.copper = new THREE.MeshStandardMaterial({
    color: 0x9c6a45,
    metalness: 1.0,
    roughness: 0.38,
  });

  MAT.concrete = new THREE.MeshStandardMaterial({
    map: concrete,
    bumpMap: concrete,
    bumpScale: 0.08,
    roughness: 0.94,
    metalness: 0.0,
    color: 0xe0dacb,
    envMapIntensity: 0.45,
  });

  MAT.blast = new THREE.MeshStandardMaterial({
    map: blast,
    roughness: 0.96,
    metalness: 0.0,
    color: 0xcfc7b6,
    envMapIntensity: 0.4,
  });

  MAT.scrub = new THREE.MeshStandardMaterial({
    map: scrub,
    roughness: 1.0,
    metalness: 0.0,
    color: 0xd9cfb4,
    envMapIntensity: 0.5,
  });

  MAT.paint = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.08,
    map: tex(tankPaintCanvas(rng), true, 2, 8), // weld rings + rust drips
    bumpMap: tex(tankPaintCanvas(rng), false, 2, 8),
    bumpScale: 0.02,
  });

  MAT.slab = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex(slabCanvas(rng), true, 6, 6),
    bumpMap: tex(slabCanvas(rng), false, 6, 6),
    bumpScale: 0.05,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });

  MAT.blackPanel = new THREE.MeshStandardMaterial({
    color: 0x111214,
    roughness: 0.55,
    metalness: 0.5,
  });

  MAT.light = new THREE.MeshBasicMaterial({ color: 0xfff0d0 });

  return MAT;
}
