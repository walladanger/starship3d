/* Planet Earth for the orbit phase of the launch animation.
 *
 * 1/10 scale (radius 637.1 km, the classic Kerbal trick): the flight keeps
 * its show-time altitudes, and at 100 km up the curvature is three times
 * stronger than reality — the "world falling away" read the user asked for.
 * The sphere is anchored so the Boca Chica site sits exactly on its surface
 * at the north pole of our world (centre at y = -R), with the texture rotated
 * so the pad maps to the real Gulf-coast position.
 *
 * Layers: Blue Marble day map, NASA Black Marble city lights as an emissive
 * overlay (visible day and night — artistic licence, it reads beautifully),
 * a procedural cloud shell, and an additive fresnel atmosphere limb.
 *
 * All materials set fog:false — scene fog is tuned for the 4 km site plane
 * and would swallow a planet. Fade is driven by the anim engine with a
 * smoothstep on camera altitude; the sky dome fades out in the same pass.
 */
import * as THREE from 'three';
import dayUrl from './assets/earth/earth_day.jpg';
import lightsUrl from './assets/earth/earth_lights.jpg';
import waterUrl from './assets/earth/earth_water.jpg';

const R = 637100; // metres, 1/10 real scale
const loader = new THREE.TextureLoader();

function load(url) {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* Procedural cloud shell: soft blobs weighted to mid-latitudes, drawn twice
 * (offset by a full wrap) so the seam at the texture edge is clean. */
function cloudCanvas(rng) {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const band = (lat) => 0.5 + 0.5 * Math.cos(((lat - 12) * Math.PI) / 38); // ITCZ-ish bands
  for (let i = 0; i < 260; i++) {
    const u = rng();
    const lat = -75 + 150 * (rng() < 0.5 ? rng() : band(rng() * 360));
    const x = Math.floor((i / 260) * W) + (rng() - 0.5) * 120;
    const y = Math.floor(((90 - lat) / 180) * H);
    const w = 60 + rng() * 190;
    const h = w * (0.22 + rng() * 0.3);
    for (const ox of [0, -W, W]) {
      const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, w);
      gr.addColorStop(0, `rgba(255,255,255,${0.5 + rng() * 0.35})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.save();
      g.translate(x + ox, y);
      g.scale(1, h / w);
      g.beginPath();
      g.arc(0, 0, w, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  return c;
}

export function buildEarth(rng) {
  const g = new THREE.Group();
  g.name = 'Earth';

  const day = load(dayUrl);
  const lights = load(lightsUrl);
  const water = load(waterUrl);
  water.colorSpace = THREE.NoColorSpace;

  // surface: day colour, city lights as emissive, oceans slightly shinier
  const surface = new THREE.MeshStandardMaterial({
    map: day,
    emissiveMap: lights,
    emissive: new THREE.Color(0xffd9a0),
    emissiveIntensity: 0.85,
    roughnessMap: water,
    roughness: 0.9,
    metalness: 0.0,
    fog: false,
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(R, 192, 128), surface);
  globe.name = 'EarthSurface';
  g.add(globe);

  // clouds: transparent shell a few km up, slow deterministic drift
  const cloudTex = new THREE.CanvasTexture(cloudCanvas(rng));
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  cloudTex.anisotropy = 4;
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.0035, 128, 96),
    new THREE.MeshStandardMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      roughness: 1,
      fog: false,
    })
  );
  clouds.name = 'EarthClouds';
  g.add(clouds);

  // atmosphere limb: additive fresnel shell, brighter at grazing angles
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.016, 128, 96),
    new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          float rim = pow(1.0 - abs(dot(vNormal, vView)), 3.2);
          vec3 col = mix(vec3(0.35, 0.62, 1.0), vec3(0.75, 0.88, 1.0), rim);
          gl_FragColor = vec4(col, rim * 0.85);
        }
      `,
    })
  );
  atmo.name = 'EarthAtmo';
  g.add(atmo);

  // place the site on the sphere surface: centre directly below the pad, and
  // rotate the globe so the texture position of Boca Chica (26°N, -97°W)
  // lands at our world's top (the pad). Longitude about Y, latitude about Z.
  g.position.set(0, -R, 0);
  const lat = 25.99;
  const lon = -97.15;
  const lonR = ((-lon - 90) * Math.PI) / 180; // align texture meridian
  const latR = ((90 - lat) * Math.PI) / 180;
  const spin = new THREE.Group();
  spin.rotation.y = lonR;
  spin.add(globe, clouds, atmo);
  g.add(spin);
  globe.rotation.z = latR;
  clouds.rotation.z = latR;
  atmo.rotation.z = latR;

  function setFade(f01, tShow = 0) {
    const on = f01 > 0.01;
    g.visible = on;
    if (!on) return;
    surface.emissiveIntensity = 0.85 * f01;
    clouds.material.opacity = 0.65 * f01;
    clouds.rotation.y = tShow * 0.00018; // deterministic drift
    atmo.visible = f01 > 0.35; // the limb only reads once the dome is mostly gone
  }
  setFade(0);

  return { group: g, setFade, radius: R };
}
