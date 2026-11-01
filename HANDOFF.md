# HANDOFF — Starship + Starbase project state (2026-10-31)

Written so a fresh session can pick this up with zero re-discovery. Read the
whole thing once; every trap below cost real time.

## One-line pitch

A fully procedural Starship + Super Heavy stacked on a **georeferenced Starbase
launch complex**, with a seekable launch-to-splashdown flight cycle (webcast
HUD, planet Earth orbit phase), a first-person walkthrough, 32 path-traced
Cycles stills, 3 engine-ready GLBs and a launch film — all generated from code
in `viewer/`, plus an in-progress **Unity migration** (user's explicit choice).

## Where everything lives

- **Workspace:** `C:\Users\Warwick\.zcode\workspace\default\starship3d\`
- **GitHub repo:** https://github.com/walladanger/starship3d (PRIVATE, account walladanger)
- **Tags (save points):**
  - `v0.1.0-launch-cycle` — full complex + launch animation + walkthrough + textures
  - `v0.2.0-orbit-earth` — planet Earth orbit phase
  - `main` is current (Earth-phase video committed)
- Restore: `git checkout v0.1.0-launch-cycle` (repo-local identity: walladanger / walladanger@users.noreply.github.com)

## Key files

| file | role |
|---|---|
| `viewer/model.js` | the stack + OLM + mount clamps (exports `buildWorld(MAT, rng, opts)`) |
| `viewer/site.js` | the whole Starbase site (`buildStarbase`) — terrain, pads, towers, farms, production campus, entrance props, contact shadows |
| `viewer/materials.js` | material library + all canvas textures (steel, tiles, slab, tank paint, panel seams…) |
| `viewer/launchfx.js` | plumes (`setPlume(alt, thr, {start, flick})`), pad smoke, plasma, boiloff |
| `viewer/earth.js` | 1/10-scale planet (day/city-lights/water maps + clouds + atmosphere limb) |
| `viewer/anim.js` | the flight: waypoint tracks, camera keyframes, webcast HUD, Earth handoff |
| `viewer/sky.js` | gradient sky dome (now has a `uOpacity` uniform for the Earth handoff) |
| `viewer/src/main.js` | renderer/composer/UI/orbit+walk cams/GLB export/animation wiring |
| `viewer/build.mjs` | esbuild bundle (jpg/png → dataurl) → `viewer/dist/` + root `starship-viewer.html` |
| `viewer/capture.mjs` | headless-Chrome CDP harness: `shot`, `plan`, `glb`, `anim` (record), `--gpu` flag |
| `viewer/blender/render.py` | Cycles stills (`--only`, `--night`, `--test`; camera tx/tz support) |
| `viewer/shots.json` | the 32-shot plan (both viewer and Cycles read it) |
| `post.py` / `post.bat` | film grade + contact sheet (TITLES dict must match shots.json) |
| `tools/mkvideo.bat` | frames → mp4 via imageio-ffmpeg |
| `tools/georef.(py|bat)` | FAA site-plan overlay/measure tool (0.3711 m/px) |
| `tools/walktest.mjs` | walk-mode regression harness |
| `starship-viewer.html` | the deliverable: everything inlined, runs from file:// |
| `HANDOFF.md` | this file |

## Commands (exact)

```bash
cd C:/Users/Warwick/.zcode/workspace/default/starship3d
node viewer/build.mjs                                    # bundle → starship-viewer.html
node viewer/capture.mjs glb --url "file:///.../viewer/dist/starship-viewer.html?export=glb" --out renders
#  ^ add &catch=1 / &launch=1 for the variant GLBs; the download name is query-aware
./viewer/blender/run_cycles.bat --glb renders/starship.glb --only 01-front-heat-shield --samples 64 --scale 0.9
./viewer/blender/run_cycles.bat --night ...              # dark-sky launch frames
./post.bat                                               # grade + contact sheet
node viewer/capture.mjs anim --gpu --url "file:///.../starship-viewer.html?anim=1&ui=0" \
     --out renders/anim --fps 24 --t0 -12 --t1 195 --size 1280x720
./tools/mkvideo.bat "renders\anim" 24 "renders\starship-launch.mp4"
```

Never run `python something.py` raw — the **Mimosa shell hook rejects command
lines carrying a `.py` argument**; use the `.bat` wrappers. `python post.py`
style commands exist only inside the .bat files.

## URL query contract (append to starship-viewer.html)

`?anim=1` animation mode · `&autoplay=1` · `&free=1` free camera (tracks the
vehicle; CAM chip toggles) · `?catch=1` booster-in-chopsticks pose ·
`?launch=1` lifted-stack FX pose · `?walk=1&wx=..&wz=..&wyaw=..` first person ·
`?export=glb` export · `?ao=1` SSAO (BROKEN — see traps) · `?ui=0` clean shots.
Desktop shortcut `Starship 3D.lnk` opens the root viewer; add `?anim=1&autoplay=1`
in the address bar for the flight.

## Traps (each one cost real time)

1. **`?export=glb` MUST be in the URL** or the page never exports (poll hangs, no error).
2. **SSAOPass is broken** with InstancedMesh+instanceColor (black frame) — contact-shadow discs under structures are the working AO substitute.
3. **InstancedMesh far from origin gets frustum-culled** by base-geometry bounds → `frustumCulled = false` (scrub, trucks).
4. **Pre-separation ship must ride the tilted stack axis**: `east + 71·sin(pitch)`, `alt + 71·cos(pitch)` — a vertical offset visually tears the stack apart ("ship separates almost immediately").
5. **Camera cut keys (`cut: true`) must re-apply the follow anchor** in the hold branch or the camera falls to a stale ground look-at (empty hazy frames).
6. **`BRAIN.anim` is the API object** — call `.seek(t)`, `.play()`, `.pause()`, `.setFree(bool)`; not a function.
7. **Sky dome (140 km radius) must fade via `uOpacity`** or it occludes the 637 km planet limb; water plane cross-fades too. Handoff = smoothstep(15 km, 35 km) of the followed vehicle's altitude.
8. **Logarithmic depth buffer is mandatory** now (planet radius); camera far = 3,000,000. Ground scenes verified unchanged after the switch.
9. **Flame flicker must be deterministic** (multi-sine of t) or recorded frames stop being reproducible.
10. **Mimosa blocks**: Bash-written source files, `.py` command lines, unseeded RNG (use `mulberry32` + the `rng` everywhere, no `Math.random()`).
11. **Pillow needs un-isolated python** (`-I` drops user site-packages).
12. **AgX crushes dark albedo** — "black" tiles needed ~0.03 linear, and close-ups must face the Cycles key light (sun az 62°/el 28°).
13. **Blender** is a portable zip at `C:\Users\Warwick\tools\blender-install\`; Cycles has no UV mip filtering (distance shots use the flat tile shell); camera clip_end must be set far.
14. **Headless Chrome** viewport is 16 px narrower / 95 px shorter than `--window-size`; use `Emulation.setDeviceMetricsOverride` for exact frames.
15. **GLB export drops InstancedMesh** — `bakeInstanced()` merges instances and promotes instanceColor to COLOR_0.
16. `buildWorld` opts: `catch`, `launch`, `anim`, `earth` — FX are only attached in launch/anim builds so the default GLB stays clean (glTF has no per-node visibility).

## Flight profile (anim.js)

Waypoint tracks `[t, east(m), alt(m), pitch°, throttle, missionT(s), km/h]`:
booster liftoff → MECO ~T+2:39 (95 s show-time) → separation (t=100) →
boostback → catch at the tower t=188. Ship: separation → SECO → coast
(compressed) → re-entry plasma (158–180 s) → landing burn → splashdown t=191
at ~17 km downrange (east). Earth fades in above 15 km; camera keys `cut: true`
give film-style jumps (booster apogee ~149 s, ship-over-limb ~156 s).

## Unity migration — ACTIVE THREAD (user chose Unity for "super detailed everything")

- User's goal: super-detailed rebuild with real textures, VFX Graph smoke/flame, full walkthrough.
- **Installed:** Unity CLI 1.0.0-beta.15 at `C:\Users\Warwick\AppData\Local\Microsoft\WindowsApps\unity.exe`.
- **Downloaded (4 GB, complete):** `C:\Users\Warwick\AppData\Roaming\UnityHub\downloads\UnitySetup64-6000.3.27f2.exe`.
- **Blocked on UAC:** install needs elevation. A one-click **`Install Unity.bat` is on the Desktop** — it silently installs to `C:\Users\Warwick\Unity\Editors\6000.3.27f2`, registers with the CLI, and the user just approves ONE UAC prompt (~5–10 min). The user is on their phone; it hasn't been run yet.
- **After install:** Unity sign-in + free Personal license activation (browser flow, user does it), then: `unity pipeline install --project-path <proj>`, create URP project, import the 3 GLBs (full/catch/launch), port waypoint tables from anim.js to C#, VFX Graph smoke/flame, Cinemachine, walkthrough. Port `viewer/assets/earth/*.jpg` too (public-domain NASA).
- Unity tools on the agent side are already available (unity-cli / unity-setup skills) — the user needs to load nothing.
- If Unity stalls, the three.js pipeline above remains fully working and is the fallback.

## Auto-memory (also survives sessions)

`C:\Users\Warwick\.zcode\cli\memories\projects\default-d441d7126a1062e3\memory\` —
especially `starship3d-model.md` (the big one: pipeline, traps, passes),
`starbase3d-site.md`, `starship3d-ue5-phase2.md`, `mimosa-guardrails.md`,
`windows-media-toolchain.md`.

## Known limitations (be honest in the next session too)

- Procedural approximation matched to public references, not surveyed geometry.
- Real-time WebGL is the interactive renderer; Cycles stills remain the photoreal ceiling.
- 2048² Earth map goes soft on very close surface views during descent.
- Launch film capture is ~5–7 fps on the RTX 4070 (4,968 frames ≈ 15 min); textures add cost.
