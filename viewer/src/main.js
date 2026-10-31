/* Starship full-stack viewer.
 *
 * URL contract:  ?shot=1&ui=0&az=0&el=2&dist=560&look=72&fov=17&camY=&sun=118&bloom=1
 * Walk mode:     ?walk=1[&wx=&wz=&wyaw=&wpitch=&walkfly=1&walkfov=]  (V toggles)
 * Automation:    window.BRAIN.{ready, error, setCam, setSun, option, stats,
 *                walk, walkTo, walkState}
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { mulberry32, makeMaterials } from '../materials.js';
import { makeSkyTexture, makeSkyDome, SUN } from '../sky.js';
import { buildWorld, STACK_TOP, SHIP_BASE, OLM_TOP, BOOSTER_H, SHIP_H } from '../model.js';
import { createLaunchAnim } from '../anim.js';

const P = new URLSearchParams(location.search);
const SHOT = P.get('shot') === '1';
const SHOW_UI = P.get('ui') !== '0' && !SHOT;
const num = (k, d) => (P.has(k) ? parseFloat(P.get(k)) : d);
if (SHOT) document.body.classList.add('shot');

/* ------------------------------------------------------------------ boot */

window.BRAIN = {
  ready: false,
  error: null,
  frames: 0,
  setCam: () => {},
  setSun: () => {},
  option: () => {},
  stats: () => ({}),
};

let renderer;
let scene;
let camera;
let composer;
let sunLight;
let fillLight;
let sunTex = null;
let dirty = true;
let exposure = 1.0;
let bloomOn = P.get('bloom') !== '0';
let WORLD = null;
let TILE_GEO = [];
let TILE_SHELL = null;
let ANIM = null; // launch-cycle animation (?anim=1)
const view = {
  az: num('az', 0),
  el: num('el', 2),
  dist: num('dist', 560),
  look: num('look', 72),
  fov: num('fov', 17),
  tx: num('tx', 0), // look-at target x/z, so site shots can frame anywhere
  tz: num('tz', 0),
  camY: P.has('camY') ? parseFloat(P.get('camY')) : null,
};

// Must be declared before init() runs: init -> wireUI reads it, and `const` is
// in its temporal dead zone until this line is evaluated. It used to sit lower
// in the file, which only broke the interactive page (no ?shot=1), never the
// capture path — the capture harness returns from wireUI before touching it.
const VIEWS = [
  ['Front · heat shield', { az: 0, el: 2, dist: 560, look: 72, fov: 17 }],
  ['Front three-quarter', { az: 32, el: 3, dist: 540, look: 72, fov: 17 }],
  ['Profile · 90°', { az: 90, el: 2, dist: 560, look: 72, fov: 17 }],
  ['Rear three-quarter', { az: 148, el: 3, dist: 540, look: 72, fov: 17 }],
  ['Rear · leeward', { az: 180, el: 2, dist: 560, look: 72, fov: 17 }],
  ['Profile · 270°', { az: 270, el: 2, dist: 560, look: 72, fov: 17 }],
  ['Booster portrait', { az: 44, el: 4, dist: 235, look: 52, fov: 17 }],
  ['Ship portrait', { az: 12, el: 3, dist: 165, look: 113, fov: 18 }],
  ['Engine bay', { az: 18, el: -8, dist: 62, look: 15, fov: 30 }],
  ['Grid fins', { az: 45, el: 6, dist: 48, look: 82, fov: 22 }],
  ['Aft flaps', { az: 66, el: 2, dist: 44, look: 96, fov: 24 }],
  ['Nose + forward flaps', { az: 10, el: 4, dist: 44, look: 128, fov: 24 }],
  ['Wide · launch site', { az: 52, el: 2, dist: 900, look: 76, fov: 32 }],
];

/* -------------------------------------------------------------- walk mode */

/* Collision-less first-person walkthrough — the phase-1 preview of the UE5
 * experience.  WASD ground walk with terrain clamping, F toggles free fly,
 * V enters/exits, drag (or arrow keys) to look, Shift sprints.  Ground
 * height is bilinearly sampled from the rendered Terrain mesh's own
 * heightfield, so the feet always match what is visible, whatever site.js
 * does to the ground.  Must sit above init(): `const walk` is read from
 * listener closures and the ?walk=1 boot. */

const D2R = Math.PI / 180;
const WALK_EYE = 1.75;
const WALK_FOV = num('walkfov', 55);
const TILE_ANCHOR = new THREE.Vector3(0, 70, 0); // stack centre, for the tile LOD rule
const walk = {
  on: false,
  fly: P.get('walkfly') === '1',
  pos: new THREE.Vector3(num('wx', 62), WALK_EYE, num('wz', 54)),
  yaw: num('wyaw', 49), // deg; 0 looks toward -Z (north), +90 toward +X (east)
  pitch: num('wpitch', 8),
  keys: new Set(),
  saved: null,
};
let walkHint = null;
let walkBtn = null;
let walkGround = null; // { x0, z0, dx, dz, nx, nz, h } — sampled from the Terrain mesh
let walkBoxes = []; // world-space AABBs of solid structures, for walk collision

function captureWalkGround(root) {
  const t = root.getObjectByName('Terrain');
  const p = t && t.geometry && t.geometry.attributes.position;
  if (!p) return;
  // site.js builds the ground as a PlaneGeometry(W, D, SX, SZ) rotated flat
  // and translated, so vertices are a row-major grid: x increases along a
  // row, z increases down the rows.  Verify that shape before trusting it.
  if (!(p.getX(1) > p.getX(0)) || p.getZ(1) !== p.getZ(0)) return;
  let rowLen = 1;
  while (rowLen < p.count && p.getX(rowLen) > p.getX(rowLen - 1)) rowLen++;
  if (rowLen < 2 || p.count % rowLen !== 0) return;
  const g = {
    x0: p.getX(0),
    z0: p.getZ(0),
    dx: p.getX(1) - p.getX(0),
    dz: p.getZ(p.count - rowLen) - p.getZ(0),
    nx: rowLen,
    nz: p.count / rowLen,
    h: new Float32Array(p.count),
  };
  if (!(g.dx > 0) || !(g.dz > 0)) return;
  for (let i = 0; i < p.count; i++) g.h[i] = p.getY(i);
  walkGround = g;
}

function walkGroundY(x, z) {
  const g = walkGround;
  if (!g) return 0;
  const fx = Math.min(Math.max((x - g.x0) / g.dx, 0), g.nx - 1);
  const fz = Math.min(Math.max((z - g.z0) / g.dz, 0), g.nz - 1);
  const ix = Math.min(Math.floor(fx), g.nx - 2);
  const iz = Math.min(Math.floor(fz), g.nz - 2);
  const tx = fx - ix;
  const tz = fz - iz;
  const i = iz * g.nx + ix;
  const h00 = g.h[i];
  const h10 = g.h[i + 1];
  const h01 = g.h[i + g.nx];
  const h11 = g.h[i + g.nx + 1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

function groundEye() {
  if (walk.fly) return walk.pos.y;
  return Math.max(walkGroundY(walk.pos.x, walk.pos.z), -0.8) + WALK_EYE;
}

function updateWalkCam() {
  camera.position.copy(walk.pos);
  camera.rotation.set(walk.pitch * D2R, walk.yaw * D2R, 0, 'YXZ');
  camera.fov = WALK_FOV;
  camera.updateProjectionMatrix();
  // real hexagons pay off close up, same rule as the orbit camera
  applyTileLOD(camera.position.distanceTo(TILE_ANCHOR) < 260 ? 'geo' : 'far');
  dirty = true;
}

function setWalk(on) {
  if (on === walk.on) return;
  walk.on = on;
  if (on) {
    walk.saved = { ...view };
    walk.pos.y = groundEye();
    camera.near = 0.12;
    updateWalkCam();
  } else {
    camera.near = 1.0;
    if (walk.saved) Object.assign(view, walk.saved);
    applyCam();
  }
  if (walkHint) walkHint.style.display = on && !SHOT ? '' : 'none';
  if (walkBtn) walkBtn.textContent = on ? 'EXIT WALK' : 'WALK';
  dirty = true;
}

function stepWalk(dt) {
  if (!walk.on || dt <= 0) return;
  const k = walk.keys;
  const sp = (walk.fly ? 34 : 7.2) * (k.has('shift') ? 4.2 : 1);
  const yawR = walk.yaw * D2R;
  const pitchR = walk.pitch * D2R;
  const f = walk.fly
    ? new THREE.Vector3(
        -Math.sin(yawR) * Math.cos(pitchR),
        Math.sin(pitchR),
        -Math.cos(yawR) * Math.cos(pitchR)
      )
    : new THREE.Vector3(-Math.sin(yawR), 0, -Math.cos(yawR));
  const r = new THREE.Vector3(Math.cos(yawR), 0, -Math.sin(yawR));
  const mv = new THREE.Vector3();
  if (k.has('w')) mv.add(f);
  if (k.has('s')) mv.sub(f);
  if (k.has('d')) mv.add(r);
  if (k.has('a')) mv.sub(r);
  if (walk.fly) {
    if (k.has('e') || k.has(' ')) mv.y += 1;
    if (k.has('q') || k.has('c')) mv.y -= 1;
  }
  if (!mv.lengthSq()) return;
  mv.normalize().multiplyScalar(sp * dt);
  walk.pos.add(mv);
  walk.pos.x = Math.max(-2580, Math.min(1380, walk.pos.x));
  walk.pos.z = Math.max(-1080, Math.min(880, walk.pos.z));
  if (!walk.fly) {
    walk.pos.y = groundEye();
    resolveWalkCollisions();
  }
  updateWalkCam();
}

/* Push the walker out of any solid structure AABB (cylinder-radius test in
 * XZ). Boxes are collected from the built scene; transparent fences, the
 * terrain/water/roads and tiny parts are excluded. */
function resolveWalkCollisions() {
  const R = 0.45;
  for (const b of walkBoxes) {
    const gy = walkGroundY(walk.pos.x, walk.pos.z);
    if (b.max.y < gy + 0.4) continue; // buried or a floor slab
    if (walk.pos.y < b.min.y - 0.3 || walk.pos.y > b.max.y + 1.9) continue;
    const cx = Math.max(b.min.x, Math.min(walk.pos.x, b.max.x));
    const cz = Math.max(b.min.z, Math.min(walk.pos.z, b.max.z));
    const dx = walk.pos.x - cx;
    const dz = walk.pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 < 1e-9) {
      // dead centre: push out along the smallest box dimension
      const ex = (b.max.x - b.min.x) / 2;
      const ez = (b.max.z - b.min.z) / 2;
      if (ex < ez) walk.pos.x = b.max.x + R;
      else walk.pos.z = b.max.z + R;
      continue;
    }
    const d = Math.sqrt(d2);
    const push = (R - d) / d;
    walk.pos.x += dx * push;
    walk.pos.z += dz * push;
  }
}

function buildWalkColliders(root) {
  walkBoxes = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.material && o.material.transparent) return;
    let p = o.parent;
    let skip = false;
    while (p) {
      const n = p.name || '';
      if (n === 'Terrain' || n === 'Water' || n === 'Roads' || n === 'Scrub' || n === 'Boiloff' || n === 'PadSmoke') {
        skip = true;
        break;
      }
      p = p.parent;
    }
    if (skip) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    const dx = bb.max.x - bb.min.x;
    const dy = bb.max.y - bb.min.y;
    const dz = bb.max.z - bb.min.z;
    if (dy < 1.1 || dy > 260 || dx < 0.25 || dz < 0.25) return;
    if (bb.min.y > 40) return; // overhead trusses don't block a walk
    walkBoxes.push(bb);
  });
}

function installWalk() {
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 'v') {
      setWalk(!walk.on);
      return;
    }
    if (k === 'escape' && walk.on) {
      setWalk(false);
      return;
    }
    if (!walk.on) return;
    if (k === 'f') {
      walk.fly = !walk.fly;
      if (!walk.fly) walk.pos.y = groundEye();
      updateWalkCam();
      return;
    }
    if (k === 'arrowleft') { walk.yaw = (walk.yaw + 4) % 360; updateWalkCam(); return; }
    if (k === 'arrowright') { walk.yaw = (walk.yaw - 4 + 360) % 360; updateWalkCam(); return; }
    if (k === 'arrowup') { walk.pitch = Math.min(85, walk.pitch + 3); updateWalkCam(); return; }
    if (k === 'arrowdown') { walk.pitch = Math.max(-85, walk.pitch - 3); updateWalkCam(); return; }
    walk.keys.add(k);
    if (k === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => walk.keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => walk.keys.clear());
}

try {
  init();
} catch (err) {
  window.BRAIN.error = String(err && err.stack ? err.stack : err);
  console.error(err);
  throw err;
}

function init() {
  const canvas = document.getElementById('c');

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
    logarithmicDepthBuffer: true, // the planet is 637 km in radius — linear depth dies at that range
  });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();

  const rng = mulberry32(20261030);
  const MAT = makeMaterials(rng);

  // ---------------- sky + IBL
  sunTex = makeSkyTexture(rng, SUN);
  const dome = makeSkyDome(THREE, SUN);
  scene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(sunTex);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();

  scene.fog = new THREE.Fog(0xd3d8dc, 950, 3600);

  // ---------------- lights
  const sunDir = new THREE.Vector3(
    Math.cos((SUN.el * Math.PI) / 180) * Math.sin((SUN.az * Math.PI) / 180),
    Math.sin((SUN.el * Math.PI) / 180),
    Math.cos((SUN.el * Math.PI) / 180) * Math.cos((SUN.az * Math.PI) / 180)
  );

  sunLight = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sunLight.position.copy(sunDir).multiplyScalar(420);
  sunLight.target.position.set(0, 60, 0);
  sunLight.castShadow = true;
  const sc = sunLight.shadow;
  sc.mapSize.set(4096, 4096);
  sc.camera.left = -235;
  sc.camera.right = 235;
  sc.camera.top = 275;
  sc.camera.bottom = -150;
  sc.camera.near = 1;
  sc.camera.far = 1300;
  sc.bias = -0.0006;
  sc.normalBias = 0.22;
  scene.add(sunLight);
  scene.add(sunLight.target);

  fillLight = new THREE.DirectionalLight(0xbcd2e8, 0.38);
  fillLight.position.set(-sunDir.x * 300, 120, -sunDir.z * 300);
  scene.add(fillLight);

  const hemi = new THREE.HemisphereLight(0xa7c6e4, 0x6b6350, 0.32);
  scene.add(hemi);

  // warm bounce off the concrete pad — keeps shadowed steel from going blue-black
  const bounce = new THREE.DirectionalLight(0xc79c6b, 0.3);
  bounce.position.set(20, -120, 30);
  scene.add(bounce);

  // ---------------- world
  const world = buildWorld(MAT, rng, {
    catch: P.get('catch') === '1',
    launch: P.get('launch') === '1',
    anim: P.get('anim') === '1',
  });
  scene.add(world.root);
  window.__tiles = world.tiles;

  // launch-cycle animation: deterministic seek(t), webcast HUD, auto camera
  if (P.get('anim') === '1') {
    // camera shake: pad-view rumble at liftoff and at the catch — pure
    // deterministic sines of t, so recorded frames stay reproducible
    const shakeFn = (t) => {
      let amp = 0;
      if (t >= 0 && t <= 12) amp = 2.4 * Math.exp(-t * 0.28); // liftoff rumble
      else if (t >= 182 && t <= 191) amp = 1.3; // catch
      else if (t >= 168 && t <= 176) amp = 0.5; // re-entry buffet
      if (amp > 0.001) {
        camera.position.x += amp * 0.5 * Math.sin(t * 61);
        camera.position.y += amp * 0.35 * Math.sin(t * 73 + 1.1);
        camera.position.z += amp * 0.5 * Math.sin(t * 47 + 2.6);
      }
    };
    ANIM = createLaunchAnim({
      booster: world.booster,
      ship: world.ship,
      plumeB: world.plumeB,
      plumeS: world.plumeS,
      plasma: world.plasma,
      smoke: world.smoke,
      boiloff: world.boiloff,
      earth: world.earth,
      dome,
      water: world.root.getObjectByName('Water'),
      applyCam,
      view,
      free: P.get('free') === '1', // user-driven orbit; target tracks the vehicle
      autoplay: P.get('autoplay') === '1',
      shakeFn,
      dirtyFn: () => {
        dirty = true;
      },
    });
    window.BRAIN.anim = ANIM.api;
    window.BRAIN.animState = () => ({ ...ANIM.state });
  }
  TILE_GEO = world.tileMeshes;
  TILE_SHELL = world.tileShell;
  const tileMeshes = TILE_GEO;
  const tileShell = TILE_SHELL;
  WORLD = world;
  captureWalkGround(world.root); // heightfield for walk-mode ground clamping
  buildWalkColliders(world.root); // solid AABBs so walk mode can't pass through structures

  // ?export=glb  ->  bake the scene into a single GLB for an external renderer
  if (P.get('export') === 'glb') {
    // the export uses the geometric tiles, never the distance shell
    tileMeshes.forEach((m) => {
      m.visible = true;
    });
    tileShell.visible = false;
    setTimeout(() => {
      exportGLB(world.root)
        .then(() => {
          window.BRAIN.exported = true;
        })
        .catch((e) => {
          window.BRAIN.error = 'export failed: ' + e;
          console.error(e);
        });
    }, 400);
  }

  // ---------------- camera
  camera = new THREE.PerspectiveCamera(18, window.innerWidth / window.innerHeight, 1.0, 3000000);
  applyCam();

  // ---------------- post
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(window.innerWidth, window.innerHeight);
  // SSAOPass renders the scene itself (OUTPUT.Default), so it replaces the
  // RenderPass in the chain. Disabled by default: its internal normal pass
  // breaks on the instanced hex tiles (instanceColor), leaving a black frame.
  const aoOn = P.get('ao') === '1';
  if (aoOn) {
    const ssao = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
    ssao.kernelRadius = 14;
    ssao.minDistance = 0.4;
    ssao.maxDistance = 260;
    composer.addPass(ssao);
  } else {
    composer.addPass(new RenderPass(scene, camera));
  }
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.20,
    0.55,
    1.15
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', onResize);
  onResize();
  wireUI();
  installOrbit();
  installWalk();
  if (!SHOT) {
    walkHint = document.createElement('div');
    walkHint.id = 'walkHint';
    walkHint.textContent =
      'WALK · WASD move · drag look · Shift fast · F fly (Space/E up, Q/C down) · V exit';
    walkHint.style.cssText =
      'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 14px;' +
      'border-radius:14px;background:rgba(10,12,16,.62);color:#dfe5ea;' +
      'font:12px/1.4 system-ui,sans-serif;letter-spacing:.04em;pointer-events:none;display:none;z-index:9;';
    document.body.appendChild(walkHint);
  }
  if (P.get('walk') === '1') setWalk(true);

  // first frame
  render();
  window.BRAIN.frames = 1;
  window.BRAIN.ready = true;

  // ---------------- automation API
  window.BRAIN.setCam = (o = {}) => {
    setWalk(false); // scripted cameras always take over from the walkthrough
    const hadCamY = Object.prototype.hasOwnProperty.call(o, 'camY');
    Object.assign(view, o);
    if (!hadCamY && o.el !== undefined) view.camY = null;
    applyCam();
    dirty = true;
  };
  window.BRAIN.setSun = (azDeg, elDeg = SUN.el) => {
    const a = (azDeg * Math.PI) / 180;
    const e = (elDeg * Math.PI) / 180;
    sunLight.position.set(
      Math.cos(e) * Math.sin(a) * 420,
      Math.sin(e) * 420,
      Math.cos(e) * Math.cos(a) * 420
    );
    fillLight.position.set(-Math.cos(e) * Math.sin(a) * 300, 120, -Math.cos(e) * Math.cos(a) * 300);
    dirty = true;
  };
  window.BRAIN.option = (k, v) => {
    if (k === 'bloom') {
      bloomOn = !!v;
      bloom.enabled = bloomOn;
      // UnrealBloomPass stays in the chain; disabling it is a no-op pass
    }
    if (k === 'exposure') {
      exposure = v;
      renderer.toneMappingExposure = v;
    }
    if (k === 'tiles') {
      applyTileLOD(v === 'geo' ? 'geo' : 'far');
    }
    dirty = true;
  };
  window.BRAIN.stats = () => ({
    tiles: window.__tiles,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    size: [window.innerWidth, window.innerHeight],
  });
  window.BRAIN.walk = (on) => setWalk(!!on);
  window.BRAIN.walkTo = (o = {}) => {
    if (!walk.on) setWalk(true);
    if (o.x !== undefined) walk.pos.x = o.x;
    if (o.z !== undefined) walk.pos.z = o.z;
    if (o.y !== undefined) walk.pos.y = o.y;
    else if (!walk.fly || o.fly === false) walk.pos.y = groundEye();
    if (o.yaw !== undefined) walk.yaw = o.yaw;
    if (o.pitch !== undefined) walk.pitch = o.pitch;
    if (o.fly !== undefined) walk.fly = !!o.fly;
    updateWalkCam();
  };
  window.BRAIN.walkState = () => ({
    on: walk.on,
    fly: walk.fly,
    x: +walk.pos.x.toFixed(2),
    y: +walk.pos.y.toFixed(2),
    z: +walk.pos.z.toFixed(2),
    yaw: walk.yaw,
    pitch: walk.pitch,
  });

  // which heat-shield LOD is actually drawing (geo tiles vs the flat shell)
  window.BRAIN.sceneInfo = () => {
    const out = { geo: 0, shell: 0, geoVisible: 0, shellVisible: 0, tileFarColor: null };
    scene.traverse((o) => {
      if (o.name === 'tileGeo') {
        out.geo++;
        if (o.visible) out.geoVisible++;
      }
      if (o.name === 'tileShell') {
        out.shell++;
        if (o.visible) out.shellVisible++;
      }
      if (o.isMesh && o.material && o.material.name === '') {
        // no-op; keeps the traversal shape stable
      }
    });
    return out;
  };

  requestAnimationFrame(loop);
}

function applyCam() {
  const az = (view.az * Math.PI) / 180;
  const el = (view.el * Math.PI) / 180;
  const camY = view.camY != null ? view.camY : view.look + view.dist * Math.tan(el);
  camera.position.set(
    view.tx + view.dist * Math.cos(el) * Math.sin(az),
    camY,
    view.tz + view.dist * Math.cos(el) * Math.cos(az)
  );
  camera.fov = view.fov;
  camera.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.lookAt(view.tx, view.look, view.tz);
  // real hexagons only pay off up close; past ~200 m they alias into noise, so
  // the flat shell takes over exactly like it does in the Cycles frames
  if (TILE_GEO.length) applyTileLOD(view.dist < 200 ? 'geo' : 'far');
  dirty = true;
}

function applyTileLOD(mode) {
  const geo = mode === 'geo';
  TILE_GEO.forEach((m) => {
    m.visible = geo;
  });
  if (TILE_SHELL) TILE_SHELL.visible = !geo;
  dirty = true;
}

/* -------------------------------------------------------------- GLB export */

/* GLTFExporter does not serialise InstancedMesh, so each instance is baked into
 * a merged geometry with its per-instance colour promoted to COLOR_0. Blender
 * then gets one 100k-tri tile object instead of 8k nodes. */
function bakeInstanced(im) {
  const base = im.geometry;
  const parts = [];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (let i = 0; i < im.count; i++) {
    const g = base.clone();
    im.getMatrixAt(i, m);
    g.applyMatrix4(m);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    if (im.instanceColor) {
      c.fromBufferAttribute(im.instanceColor, i);
      for (let k = 0; k < n; k++) {
        colors[k * 3] = c.r;
        colors[k * 3 + 1] = c.g;
        colors[k * 3 + 2] = c.b;
      }
    } else {
      colors.fill(1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  const mesh = new THREE.Mesh(merged, im.material);
  mesh.name = im.name + "_baked";
  mesh.castShadow = im.castShadow;
  mesh.receiveShadow = im.receiveShadow;
  im.parent.add(mesh);
  im.parent.remove(im);
  return parts.length;
}

async function exportGLB(root) {
  const instances = [];
  root.traverse((o) => {
    if (o.isInstancedMesh) instances.push(o);
  });
  let baked = 0;
  for (const im of instances) baked += bakeInstanced(im);

  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(root, { binary: true, onlyVisible: false });
  const blob = new Blob([glb], { type: 'model/gltf-binary' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = P.get('catch') === '1' ? 'starship-catch.glb' : P.get('launch') === '1' ? 'starship-launch.glb' : 'starship.glb';
  document.body.appendChild(a);
  a.click();
  a.remove();
  console.log(`glb: ${(glb.byteLength / 1e6).toFixed(1)} MB, baked ${baked} instances`);
}

function render() {
  composer.render();
  window.BRAIN.frames++;
  dirty = false;
}

let lastT = performance.now();
function loop() {
  const now = performance.now();
  const dt = (now - lastT) / 1000;
  lastT = now;
  if (ANIM) ANIM.tick(dt);
  if (!SHOT || dirty) render();
  requestAnimationFrame(loop);
}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  composer.setSize(w, h);
  dirty = true;
}

/* --------------------------------------------------------------- interact */

function installOrbit() {
  const el = renderer.domElement;
  let down = false;
  let px = 0;
  let py = 0;
  el.addEventListener('pointerdown', (e) => {
    down = true;
    px = e.clientX;
    py = e.clientY;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointerup', (e) => {
    down = false;
    try {
      el.releasePointerCapture(e.pointerId);
    } catch {}
  });
  el.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    px = e.clientX;
    py = e.clientY;
    if (walk.on) {
      walk.yaw = (walk.yaw - dx * 0.16 + 360) % 360;
      walk.pitch = Math.max(-85, Math.min(85, walk.pitch - dy * 0.12));
      updateWalkCam();
      return;
    }
    view.az = (view.az - dx * 0.28 + 360) % 360;
    const elDeg = Math.atan2(view.camY - view.look, view.dist);
    view.el = Math.max(-24, Math.min(80, (elDeg * 180) / Math.PI + dy * 0.18));
    view.camY = null;
    applyCam();
  });
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      view.dist = Math.max(28, Math.min(1400, view.dist * (1 + Math.sign(e.deltaY) * 0.08)));
      applyCam();
    },
    { passive: false }
  );
}

/* ------------------------------------------------------------------- UI */

function wireUI() {
  const panel = document.getElementById('ui');
  const strip = document.getElementById('views');
  if (!SHOW_UI) {
    panel.style.display = 'none';
    return;
  }
  VIEWS.forEach(([label, v], i) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      Object.assign(view, v);
      view.camY = null;
      applyCam();
      [...strip.children].forEach((c) => c.classList.remove('on'));
      b.classList.add('on');
    };
    if (i === 0) b.classList.add('on');
    strip.appendChild(b);
  });

  // walkthrough toggle — the complex is meant to be explored on foot
  walkBtn = document.createElement('button');
  walkBtn.textContent = walk.on ? 'EXIT WALK' : 'WALK';
  walkBtn.id = 'walkBtn';
  walkBtn.onclick = () => setWalk(!walk.on);
  strip.appendChild(walkBtn);

  document.getElementById('hide').onclick = () => toggleUI(false);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'h' || e.key === 'H') toggleUI(panel.style.display === 'none');
  });
  const pill = document.getElementById('pill');
  pill.onclick = () => toggleUI(true);

  const sun = document.getElementById('sun');
  sun.oninput = () => window.BRAIN.setSun(parseFloat(sun.value), SUN.el);
  const exp = document.getElementById('exp');
  exp.oninput = () => window.BRAIN.option('exposure', parseFloat(exp.value));
}

function toggleUI(on) {
  document.getElementById('ui').style.display = on ? '' : 'none';
  document.getElementById('pill').style.display = on ? 'none' : '';
  if (walkHint) walkHint.style.display = on && walk.on && !SHOT ? '' : 'none';
}
