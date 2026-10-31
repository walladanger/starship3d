/* Procedural equirectangular sky used both as the visible background and as the
 * IBL environment for the steel. Drawn in the same equirect convention three.js
 * samples with, so the painted sun lines up with the directional light. */
import * as THREE from 'three';

export const SUN = { az: 95, el: 23 };

function px(W, H, azDeg, elDeg) {
  const az = (azDeg * Math.PI) / 180;
  const el = (elDeg * Math.PI) / 180;
  // three's equirectUv(): u = atan2(z,x)/2pi + 0.5, v = asin(y)/pi + 0.5
  const u = (Math.PI / 2 - az) / (2 * Math.PI) + 0.5;
  const v = el / Math.PI + 0.5;
  return [u * W, (1 - v) * H];
}

export function makeSkyTexture(rng, sun = SUN) {  const W = 4096;
  const H = 2048;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // ---------------- sky dome
  // The image's lower edge is the horizon, so only the bottom ~10 % of the sky
  // half is ever visible at ground level: keep the haze band very thin or every
  // low camera angle sees a featureless white sky.
  const sky = g.createLinearGradient(0, 0, 0, H * 0.5);
  sky.addColorStop(0.0, '#082a5e');
  sky.addColorStop(0.22, '#154a83');
  sky.addColorStop(0.33, '#26629f');
  sky.addColorStop(0.4, '#3d7cb8');
  sky.addColorStop(0.43, '#5b95c8');
  sky.addColorStop(0.455, '#86b2d5');
  sky.addColorStop(0.478, '#b8cfe0');
  sky.addColorStop(0.492, '#dbe4e5');
  sky.addColorStop(0.5, '#eeeade');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H * 0.5 + 2);

  // ---------------- sun position
  const [sx, sy] = px(W, H, sun.az, sun.el);

  // wide warm scattering around the sun
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, W * 0.075);
  glow.addColorStop(0, 'rgba(255,246,226,0.72)');
  glow.addColorStop(0.1, 'rgba(255,240,212,0.34)');
  glow.addColorStop(0.45, 'rgba(255,236,205,0.10)');
  glow.addColorStop(1, 'rgba(255,236,205,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H * 0.5);

  // horizon haze: a thin band, only the last ~4 degrees
  const haze = g.createLinearGradient(0, H * 0.478, 0, H * 0.5 + 4);
  haze.addColorStop(0, 'rgba(226,228,222,0)');
  haze.addColorStop(1, 'rgba(238,233,220,0.92)');
  g.fillStyle = haze;
  g.fillRect(0, H * 0.478, W, H * 0.022 + 4);

  // high thin cloud bands
  g.save();
  g.filter = 'blur(26px)';
  for (let i = 0; i < 26; i++) {
    const cy = H * (0.08 + rng() * 0.34);
    const cx = rng() * W;
    const rw = 90 + rng() * 520;
    const rh = 6 + rng() * 26;
    g.fillStyle = `rgba(255,255,255,${0.035 + rng() * 0.075})`;
    g.beginPath();
    g.ellipse(cx, cy, rw, rh, (rng() - 0.5) * 0.12, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // sun disc + tight bloom
  const disc = g.createRadialGradient(sx, sy, 0, sx, sy, W * 0.012);
  disc.addColorStop(0, 'rgba(255,255,255,1)');
  disc.addColorStop(0.35, 'rgba(255,252,242,0.98)');
  disc.addColorStop(0.72, 'rgba(255,246,225,0.42)');
  disc.addColorStop(1, 'rgba(255,246,225,0)');
  g.fillStyle = disc;
  g.fillRect(sx - W * 0.02, sy - W * 0.02, W * 0.04, W * 0.04);

  // ---------------- ground half
  // Almost entirely hidden by the 3D ground plane, but it is what the steel
  // reflects in its lower half — a dark desert floor is what stops the vehicle
  // reading as white plastic.
  const gnd = g.createLinearGradient(0, H * 0.5, 0, H);
  gnd.addColorStop(0, '#cfc6ae');
  gnd.addColorStop(0.03, '#8a8067');
  gnd.addColorStop(0.3, '#59523f');
  gnd.addColorStop(1, '#332f26');
  g.fillStyle = gnd;
  g.fillRect(0, H * 0.5, W, H * 0.5);

  // blotchy scrub texture on the ground half
  g.save();
  g.filter = 'blur(9px)';
  for (let i = 0; i < 220; i++) {
    const x = rng() * W;
    const y = H * 0.5 + rng() * H * 0.5;
    const r = 20 + rng() * 190;
    const dark = rng() < 0.55;
    g.fillStyle = dark
      ? `rgba(58,54,40,${0.05 + rng() * 0.14})`
      : `rgba(146,140,104,${0.04 + rng() * 0.12})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.25 + rng() * 0.5), 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* Explicit gradient sky dome.
 *
 * A textured background gave a washed-out horizon and no control over where the
 * blue sat, so the visible sky is a shader dome; the equirect above is kept for
 * the IBL reflections only. Colours are linear — the pipeline tone-maps them.
 */
export function makeSkyDome(THREE, sun = SUN) {
  const el = (sun.el * Math.PI) / 180;
  const az = (sun.az * Math.PI) / 180;
  const sunDir = new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    Math.cos(el) * Math.cos(az)
  );

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    transparent: true,
    uniforms: {
      uOpacity: { value: 1.0 }, // faded out during the Earth handoff (anim.js)
      sunDir: { value: sunDir },
      zenith: { value: new THREE.Color('#0a2c63') },
      mid: { value: new THREE.Color('#2f6ba8') },
      horizon: { value: new THREE.Color('#c6d9e6') },
      haze: { value: new THREE.Color('#efe9d8') },
      ground: { value: new THREE.Color('#5b5442') },
      sunCol: { value: new THREE.Color('#fff4dd') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir, zenith, mid, horizon, haze, ground, sunCol;
      uniform float uOpacity;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float t = clamp(h, 0.0, 1.0);

        vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.24, t));
        sky = mix(sky, zenith, smoothstep(0.16, 0.85, t));

        float hz = 1.0 - smoothstep(0.0, 0.028, h);
        sky = mix(sky, haze, hz * 0.85);

        sky = mix(ground, sky, smoothstep(-0.03, 0.002, h));

        float ca = max(dot(d, sunDir), 0.0);
        sky += sunCol * pow(ca, 9500.0) * 30.0;
        sky += sunCol * pow(ca, 42.0) * 0.20;
        sky += sunCol * pow(ca, 4.0) * 0.02 * smoothstep(-0.1, 0.3, h);

        gl_FragColor = vec4(sky, uOpacity);
      }
    `,
  });

  // radius must clear the launch-animation chase cams (~75 km altitude)
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(140000, 64, 40), mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}
