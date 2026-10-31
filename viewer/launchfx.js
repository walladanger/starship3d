/* Launch-event FX: flame plumes, pad steam, re-entry plasma.
 *
 * Flame length is cross-referenced from the launch photo set: the bright core
 * at sea level measures ≈1.2× the booster (≈90 m, Bell 2297569039), stretching
 * to ≈1.8× with a diffuse tail past 3× at altitude (Bell 2297569087, Schemidt
 * 2297022862) as the plume underexpands. setPlume(altM, throttle) rescales the
 * cones along that curve and fades them as throttle drops.
 *
 * The flame is parented to the vehicle group (engines at local y=0) so it
 * pitches and travels with it; pad smoke is world-fixed at the mount.
 * Emissive materials ride through GLB as KHR_materials_emissive_strength, so
 * Cycles lights the smoke for real.
 */
import * as THREE from 'three';

function mark(m, cast = false, recv = false) {
  m.castShadow = cast;
  m.receiveShadow = recv;
  return m;
}

/* Soft billow: dense icosahedron displaced by a smooth low-frequency field.
 * Per-vertex random jitter is high-frequency crinkle — puff silhouettes need
 * broad lobes, so displacement comes from a few incommensurate sinusoids. */
function puffGeo(rng) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const a1 = rng() * 6, a2 = rng() * 6, a3 = rng() * 6;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d =
      0.16 * Math.sin(2.6 * v.x + a1) * Math.sin(2.2 * v.y - a2) +
      0.11 * Math.sin(4.3 * v.y + a3) * Math.sin(3.7 * v.z - a1) +
      0.07 * Math.sin(6.1 * v.z + a2) * Math.sin(5.3 * v.x + a3);
    v.multiplyScalar(1 + d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/* One vehicle plume: core / mid / glow cones hanging from the engine plane at
 * local y=0, plus an engine-bay glow disc. setPlume(altM, throttle) rescales
 * along the photo-measured curve. */
export function buildPlume(MAT, rng, scale = 1) {
  const g = new THREE.Group();
  g.name = 'Plume';

  const mk = (rt, rb, len, color, strength, opacity) => {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(rt * scale, rb * scale, len * scale, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: new THREE.Color(color),
        emissiveIntensity: strength,
        transparent: opacity < 1,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    m.position.y = (-len * scale) / 2;
    m.userData.len = len * scale;
    g.add(mark(m));
    return m;
  };

  const core = mk(3.4, 6.2, 95, 0xfff3d8, 30, 1);
  const mid = mk(4.8, 9.2, 118, 0xff9a3c, 7, 0.85);
  const glow = mk(6.0, 12.2, 142, 0xff6a9c, 2, 0.45);

  const bay = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2 * scale, 4.2 * scale, 1.2 * scale, 32, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: new THREE.Color(0xffc27a),
      emissiveIntensity: 12,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  bay.position.y = -0.6 * scale;
  g.add(mark(bay));

  const parts = [
    { mesh: core, base: core.userData.len, rTop: 3.4, rBot: 6.2 },
    { mesh: mid, base: mid.userData.len, rTop: 4.8, rBot: 9.2 },
    { mesh: glow, base: glow.userData.len, rTop: 6.0, rBot: 12.2 },
  ];

  function setPlume(altM, throttle, opts = {}) {
    const on = throttle > 0.02;
    g.visible = on;
    if (!on) return;
    const ex = Math.min(altM / 45000, 1); // expansion factor 0..1
    // ignition sequence: the plume starts as a narrow jet and blooms to full
    // width as the engine cluster lights over ~2 s (webcast look)
    const start = 1 - Math.pow(1 - Math.min(Math.max(opts.start ?? 1, 0), 1), 2);
    const flick = opts.flick ?? 0;
    const shim = 1 + 0.05 * Math.sin(flick * 37) + 0.035 * Math.sin(flick * 53 + 1.7) + 0.02 * Math.sin(flick * 89 + 4.2);
    const lenF = (1 + 1.9 * ex) * throttle * shim;
    const widF = (0.32 + 0.68 * start) * (1 + 1.4 * ex) * shim;
    const dim = 1 - 0.45 * ex;
    for (const p of parts) {
      p.mesh.scale.set(widF, lenF, widF);
      p.mesh.position.y = (-p.base * lenF) / 2;
      const m = p.mesh.material;
      m.opacity = Math.min(1, p.mesh === core ? 1 : (p.base / 118) * 1.15) * (p.mesh === glow ? 0.45 : 0.85) * dim;
      m.emissiveIntensity = (p.mesh === core ? 30 : p.mesh === mid ? 7 : 2) * (0.55 + 0.45 * throttle) * (0.7 + 0.3 * start) * shim;
    }
    bay.material.emissiveIntensity = 12 * throttle;
  }
  setPlume(0, 0);

  return { group: g, setPlume };
}

/* World-fixed pad smoke + deluge vapor at the mount. fade01 lets the anim
 * engine dissolve the cloud after the vehicle clears the pad. */
export function buildPadSmoke(MAT, rng) {
  const g = new THREE.Group();
  g.name = 'PadSmoke';

  const geos = [puffGeo(rng), puffGeo(rng), puffGeo(rng)];
  const smokeMats = [
    new THREE.MeshStandardMaterial({ color: 0xf2f1ee, roughness: 1, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false }),
    new THREE.MeshStandardMaterial({ color: 0xd9d8d6, roughness: 1, metalness: 0, transparent: true, opacity: 0.45, depthWrite: false }),
    new THREE.MeshStandardMaterial({ color: 0xbdbcb9, roughness: 1, metalness: 0, transparent: true, opacity: 0.4, depthWrite: false }),
  ];
  const baseOpacity = smokeMats.map((m) => m.opacity);

  const puff = (x, y, z, s, mat, sy = 0.62) => {
    const m = new THREE.Mesh(geos[(rng() * 3) | 0], mat);
    m.position.set(x, y, z);
    m.scale.set(s, s * sy, s * (0.8 + rng() * 0.4));
    m.rotation.y = rng() * Math.PI * 2;
    mark(m);
    return m;
  };

  const outflow = [
    [-95, 9, -18, 32], [-60, 12, 62, 30], [22, 11, 92, 33], [88, 10, 38, 30],
    [108, 9, -36, 28], [30, 10, -88, 27], [-52, 9, -70, 26], [-118, 12, 22, 27],
    [0, 8, 118, 29], [-24, 14, -112, 25], [-80, 7, 40, 28], [66, 8, 70, 27],
    [120, 8, 4, 25], [-20, 8, 84, 27], [64, 7, -60, 25], [-90, 8, -52, 25],
    [8, 7, 62, 26], [-44, 7, 20, 24], [40, 9, 6, 26], [-30, 8, 46, 25],
    [76, 9, 12, 24], [-12, 9, -46, 25], [104, 10, 66, 24], [-66, 10, 84, 25],
    [-140, 10, -6, 24], [46, 8, 116, 24], [-104, 9, 58, 24], [12, 10, -118, 24],
  ];
  for (const [x, y, z, s] of outflow) g.add(puff(x, y, z, s, smokeMats[(rng() * 3) | 0]));

  // boiling core just around the mount — lit hardest by the flame
  for (const [x, y, z, s] of [
    [-28, 16, 12, 22], [26, 18, -14, 21], [4, 22, 34, 20], [-8, 26, -30, 19],
    [34, 14, 26, 20], [-40, 13, -24, 20], [10, 12, -8, 23], [18, 24, 18, 18],
    [-16, 20, 30, 18], [30, 22, -4, 18], [-24, 24, -12, 18], [0, 16, 16, 22],
  ]) {
    g.add(puff(x, y, z, s, smokeMats[1], 0.7));
  }

  // deluge vapor at the mount rim + the clinging ascent column (Bell 2297569039)
  const vaporMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, transparent: true, opacity: 0.42, depthWrite: false,
  });
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2;
    const r = 12 + rng() * 9;
    const m = new THREE.Mesh(geos[(rng() * 3) | 0], vaporMat);
    m.position.set(r * Math.cos(a), 15 + rng() * 12, r * Math.sin(a));
    const s = 2.5 + rng() * 4;
    m.scale.set(s, s * 1.8, s);
    mark(m);
    g.add(m);
  }
  // clinging column: the vehicle rises through this for the first ~20 s
  for (let i = 0; i < 10; i++) {
    const a = rng() * Math.PI * 2;
    const r = 4 + rng() * 10;
    const m = new THREE.Mesh(geos[(rng() * 3) | 0], vaporMat);
    m.position.set(r * Math.cos(a), 40 + i * 14 + rng() * 6, r * Math.sin(a));
    const s = 5 + rng() * 5;
    m.scale.set(s, s * 2.2, s);
    mark(m);
    g.add(m);
  }

  function setFade(f01) {
    g.visible = f01 > 0.01;
    smokeMats.forEach((m, i) => (m.opacity = baseOpacity[i] * f01));
    vaporMat.opacity = 0.42 * f01;
  }
  setFade(1);

  return { group: g, setFade };
}

/* Cryo boiloff: white wisps venting along the stack during the countdown. */
export function buildBoiloff(MAT, rng) {
  const g = new THREE.Group();
  g.name = 'Boiloff';
  const geo = puffGeo(rng);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false,
  });
  const parts = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(
      (rng() - 0.5) * 9,
      18 + rng() * 52,
      (rng() - 0.5) * 9 + 4.7
    );
    const s = 1.2 + rng() * 2.2;
    m.scale.set(s, s * 1.6, s);
    mark(m);
    parts.push(m);
    g.add(m);
  }
  function setBoiloff(f01) {
    g.visible = f01 > 0.01;
    mat.opacity = 0.35 * f01;
    parts.forEach((m, i) => {
      const drift = f01 * (0.4 + 0.3 * Math.sin(i * 2.1));
      m.position.y += 0; // drift applied by caller via fade only; keep simple
      m.scale.setScalar((1.2 + (i % 5) * 0.45) * (0.8 + 0.4 * f01));
    });
  }
  setBoiloff(0);
  return { group: g, setBoiloff };
}

/* Re-entry plasma: belly glow shell + trailing shock cone on the ship. */
export function buildPlasma(MAT) {
  const g = new THREE.Group();
  g.name = 'ReentryPlasma';

  const mat = (color, strength, opacity) =>
    new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: new THREE.Color(color),
      emissiveIntensity: strength,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  // belly sheath — the shock layer ahead of the windward face (+Z local)
  const sheath = new THREE.Mesh(new THREE.SphereGeometry(5.4, 24, 16), mat(0xff7a4a, 9, 0.34));
  sheath.scale.set(0.82, 3.6, 0.95);
  sheath.position.set(0, 24, 0.9);
  g.add(mark(sheath));

  // trailing wake cone back along -Z? ship belly flies forward, wake trails
  const wake = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 9.5, 60, 20, 1, true), mat(0xffb37a, 3.4, 0.24));
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 26, -38);
  g.add(mark(wake));

  const caps = [sheath.material, wake.material];

  function setPlasma(f01) {
    g.visible = f01 > 0.01;
    caps.forEach((m, i) => {
      m.emissiveIntensity = (i === 0 ? 9 : 3.4) * f01;
      m.opacity = (i === 0 ? 0.34 : 0.24) * Math.min(1, f01 * 1.2);
    });
  }
  setPlasma(0);

  return { group: g, setPlasma };
}
