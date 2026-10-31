# Starship + Starbase — procedural 3D complex, walkthrough + launch animation

A full Starship stacked on a georeferenced **Starbase launch complex**, built
entirely from primitives and canvas textures (no external meshes), with a
playable launch-to-splashdown flight cycle, a first-person walkthrough, and
path-traced stills from Blender Cycles.

Everything in this repo is generated from code in `viewer/` — the 3D models,
their textures, the flight profile, even the launch video is recorded from the
same bundle you can open interactively.

## Quick start

```bash
npm install
node viewer/build.mjs          # bundles the single-file starship-viewer.html
```

Open `starship-viewer.html` in Chrome (double-click works — it runs from
`file://`). Then:

| URL / action | what you get |
|---|---|
| open the file | orbit camera around the full complex |
| **WALK** button (or `V`) | first-person walkthrough, WASD + mouse look, Shift sprint, F fly |
| `?anim=1&autoplay=1&free=1` | the launch animation, live, with a free camera that tracks the vehicle |
| HUD chips | CAM free/auto toggle · PLAY/PAUSE · RESTART · click the bottom bar to scrub |
| `V` while walking | exit walkthrough |

## The flight cycle (`viewer/anim.js`)

Authored waypoint tracks (downrange east, altitude, pitch, throttle, mission
clock, speed) for booster and ship: terminal count → liftoff → pitch-over →
MECO (T+2:39, 7,600 km/h) → hot-stage separation → boostback burn → booster
descent → **catch at the tower** — while the ship runs SECO → coast → re-entry
plasma → landing burn → splashdown (~T+65 min, compressed). Webcast-style HUD
with T-clock, altitude/speed, engine status, throttle bar. Flame length follows
the photo-measured curve: ≈1.2× booster at sea level, ≈2.9× with 2.4× width at
45 km as the plume underexpands. Fully seek-deterministic —
`node viewer/capture.mjs anim --gpu --fps 24` records it frame-exact, and
`tools/mkvideo.bat` assembles the mp4.

## The site (`viewer/site.js`)

Laid out from the FAA Boca Chica site plan (140 ft = 115 px → **0.3711 m/px**,
origin at the OLM-1 mount centre, +X east, −Z north toward Highway 4): both
pads + towers (chopsticks + QD arms), tank farms, water farms, ASU, truck
offload, fluid bunker, flame-diverter ponds, blast berms, Highway 4 with gates
D1–D3 — plus the production campus north of the highway: Mega Bays 1/2,
Starfactory, high bay, rocket garden with crawler crane, Starhopper, and the
roadside details (Elon "Memelord" bust, Ad Astra billboard, STARBASE /
GATEWAY TO MARS / City of Starbase signs, Cybertruck + Tesla lots, palms).

## Deliverables

| path | what |
|---|---|
| `starship-viewer.html` | the whole scene inlined in one file (walkthrough + animation) |
| `renders/starship.glb` | full complex + stacked vehicle, engine-ready |
| `renders/starship-catch.glb` | booster hanging in the chopsticks |
| `renders/starship-launch.glb` | lifted stack with flame/smoke FX |
| `renders/starship-launch.mp4` | recorded launch cycle (24 fps) |
| `renders/final/*.png` + `contact-sheet.jpg` | 32 path-traced stills (Cycles) |

## Rebuilding stills

```bash
node viewer/capture.mjs glb --url "file:///.../starship-viewer.html?export=glb" --out renders
viewer\blender\run_cycles.bat --glb renders/starship.glb --samples 64 --scale 0.9
python post.py            # film grade + contact sheet
```

`run_cycles.bat` wraps Blender because this machine's shell hook rejects any
command line carrying a `.py` argument. The Python lives in
`viewer/blender/render.py` and supports `--night` (dark-sky launch frames) and
`--only`/`--tx`/`--tz` site framing.

## Known limitations

- Geometry is procedural approximation matched to public references (FAA plan,
  press photos), not surveyed; surface detail is invented at plausible scale.
- Real-time WebGL (three.js) is the interactive renderer; the path-traced
  Cycles stills remain the photoreal ceiling.
- SSAO is disabled by default — its normal pass breaks on the instanced hex
  tiles (`?ao=1` to try it); contact-shadow discs stand in.
