"""Render the exported Starship GLB with Cycles.

Invoked by Blender with the project paths passed after `--`:
  --glb PATH   --shots PATH   --out DIR
  --only a,b   --samples N    --scale F     (F multiplies the plan resolution)
  --test                       (single low-res frame of shot 01)

The three.js plan is spherical around the vehicle: az 0 looks at the heat shield
(+Z there), el is degrees above the horizon, dist in metres. glTF +Y-up becomes
Blender +Z-up, and glTF +Z becomes Blender -Y, so (x,y,z) -> (x,-z,y).
"""
import bpy
import json
import math
import os
import sys
from mathutils import Vector

# ---------------------------------------------------------------- arguments
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    if name in argv:
        i = argv.index(name)
        if i + 1 < len(argv):
            return argv[i + 1]
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

GLB = arg("--glb", os.path.join(ROOT, "renders", "starship.glb"))
SHOTS = arg("--shots", os.path.join(ROOT, "viewer", "shots.json"))
OUT = arg("--out", os.path.join(ROOT, "renders", "cycles"))
SAMPLES = int(arg("--samples", "96"))
SCALE = float(arg("--scale", "1"))
ONLY = [s for s in (arg("--only", "") or "").split(",") if s]
TEST = "--test" in argv
NIGHT = "--night" in argv  # dark sky, no sun — flame emission carries the frame

os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)

# glTF materials are single-sided by default, which makes the big ground discs
# invisible from above and leaves the world's black lower hemisphere showing.
for m in bpy.data.materials:
    try:
        m.use_backface_culling = False
    except Exception:
        pass

# The exported 3 km scrub disc reads as a banded, over-bright sheet at grazing
# angles; hide it and let a noise-shaded desert plane carry the far field.
# The displaced Starbase Terrain is the real ground now — never hide it.
for o in bpy.data.objects:
    if o.name == "Terrain":
        continue
    if o.type == "MESH" and o.data.vertices:
        co = [o.matrix_world @ v.co for v in o.data.vertices]
        dx = max(c.x for c in co) - min(c.x for c in co)
        dy = max(c.y for c in co) - min(c.y for c in co)
        if dx > 4000 and dy > 4000:
            o.hide_render = True
            print(f"[ground] hiding {o.name} ({dx:.0f} m)")

# horizon backstop: desert plane far beyond the exported ground
bpy.ops.mesh.primitive_circle_add(vertices=200, radius=45000, fill_type="NGON", location=(0, 0, -0.6))
backstop = bpy.context.active_object
backstop.name = "HorizonBackstop"
bmat = bpy.data.materials.new("Desert")
bmat.use_nodes = True
bnt = bmat.node_tree
bnt.nodes.clear()
bout = bnt.nodes.new("ShaderNodeOutputMaterial")
bbsdf = bnt.nodes.new("ShaderNodeBsdfPrincipled")
bbsdf.inputs["Roughness"].default_value = 1.0
bbsdf.inputs["Specular IOR Level"].default_value = 0.15

ntc = bnt.nodes.new("ShaderNodeTexCoord")
noise = bnt.nodes.new("ShaderNodeTexNoise")
bnt.links.new(ntc.outputs["Object"], noise.inputs["Vector"])
noise.inputs["Scale"].default_value = 0.0022  # ~450 m features
noise.inputs["Detail"].default_value = 6.0
ramp = bnt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.38
ramp.color_ramp.elements[0].color = (0.115, 0.092, 0.062, 1.0)
ramp.color_ramp.elements[1].position = 0.66
ramp.color_ramp.elements[1].color = (0.215, 0.180, 0.120, 1.0)
bnt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

# aerial perspective: fade to horizon haze with camera-ray distance
lpath = bnt.nodes.new("ShaderNodeLightPath")
div = bnt.nodes.new("ShaderNodeMath")
div.operation = "DIVIDE"
div.inputs[1].default_value = 26000.0
clamp = bnt.nodes.new("ShaderNodeMath")
clamp.operation = "MINIMUM"
clamp.inputs[1].default_value = 1.0
bnt.links.new(lpath.outputs["Ray Length"], div.inputs[0])
bnt.links.new(div.outputs["Value"], clamp.inputs[0])

haze = bnt.nodes.new("ShaderNodeMixRGB")
haze.blend_type = "MIX"
haze.inputs["Color2"].default_value = (0.52, 0.56, 0.55, 1.0)
bnt.links.new(ramp.outputs["Color"], haze.inputs["Color1"])
bnt.links.new(clamp.outputs["Value"], haze.inputs["Fac"])

bnt.links.new(haze.outputs["Color"], bbsdf.inputs["Base Color"])
bnt.links.new(bbsdf.outputs["BSDF"], bout.inputs["Surface"])
backstop.data.materials.append(bmat)


def fix_ground_normals():
    """Cycle ground discs are flat and huge; if their winding came out inverted
    they receive no sun and render black against the sky's dark lower half."""
    import bmesh

    for o in list(bpy.data.objects):
        if o.type != "MESH" or not o.data.polygons:
            continue
        me = o.data
        co = [o.matrix_world @ v.co for v in me.vertices]
        dx = max(c.x for c in co) - min(c.x for c in co)
        dy = max(c.y for c in co) - min(c.y for c in co)
        dz = max(c.z for c in co) - min(c.z for c in co)
        if dz > 2.0 or dx < 400 or dy < 400:
            continue
        nm = o.matrix_world.to_3x3().inverted().transposed()
        nz = sum((nm @ p.normal).normalized().z * p.area for p in me.polygons)
        print(f"[ground] {o.name:20s} {dx:.0f}x{dy:.0f} nz={nz:,.0f}")
        if nz < 0:
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
            me.update()
            print("[ground]   -> flipped")


fix_ground_normals()

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
scene.cycles.use_denoising = True
try:
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
except Exception:
    pass
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 4
scene.cycles.transparent_max_bounces = 4
scene.cycles.sample_clamp_indirect = 4.0
scene.render.use_persistent_data = True
scene.view_settings.exposure = -0.15

scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 20
scene.render.film_transparent = False
scene.render.use_compositing = False
scene.render.use_sequencer = False

for vt in ("Khronos PBR Neutral", "AgX", "Standard"):
    try:
        scene.view_settings.view_transform = vt
        print("[view]", vt)
        break
    except Exception:
        continue
for look in ("AgX - Medium High Contrast", "AgX - Punchy", "Medium High Contrast"):
    try:
        scene.view_settings.look = look
        break
    except Exception:
        continue

# ---------------------------------------------------------------- sun / sky
SUN_AZ = 62.0  # three-quarter key light for the front views
SUN_EL = 28.0
# Blender's Nishita sun_rotation is measured from -Y, counter-clockwise; this
# offset is calibrated against the sun lamp so shadows and sky agree.
SUN_ROT_OFFSET = 0.0

world = bpy.data.worlds.new("Sky")
scene.world = world
world.use_nodes = True
nt = world.node_tree
nt.nodes.clear()

bg = nt.nodes.new("ShaderNodeBackground")
bg.inputs["Strength"].default_value = 0.95

# Explicit gradient sky. The Nishita model renders a dark navy band at the
# horizon which reads wrong over a sunlit desert, and its node naming shifts
# between releases — a ramp on the view direction is predictable and also acts
# as the scene's ambient light.
geo = nt.nodes.new("ShaderNodeNewGeometry")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
nt.links.new(geo.outputs["Incoming"], sep.inputs["Vector"])

# Cycles' world Incoming points away from the camera, so z has to be negated or
# the whole gradient renders upside down (dark zenith, pale ground).
neg = nt.nodes.new("ShaderNodeMath")
neg.operation = "MULTIPLY"
neg.inputs[1].default_value = -1.0
nt.links.new(sep.outputs["Z"], neg.inputs[0])

mr = nt.nodes.new("ShaderNodeMapRange")
mr.inputs["From Min"].default_value = -0.02
mr.inputs["From Max"].default_value = 1.0
mr.inputs["To Min"].default_value = 0.0
mr.inputs["To Max"].default_value = 1.0
nt.links.new(neg.outputs["Value"], mr.inputs["Value"])

ramp = nt.nodes.new("ShaderNodeValToRGB")
cr = ramp.color_ramp
cr.elements[0].position = 0.0
cr.elements[0].color = (0.72, 0.70, 0.62, 1.0)  # horizon haze
cr.elements[1].position = 0.16
cr.elements[1].color = (0.36, 0.53, 0.72, 1.0)
for pos, col in (
    (0.45, (0.16, 0.33, 0.62, 1.0)),
    (1.0, (0.045, 0.14, 0.38, 1.0)),
):
    e = cr.elements.new(pos)
    e.color = col
nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])

wout = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(bg.outputs["Background"], wout.inputs["Surface"])

# directional sun lamp for crisp shadows (the sky disc alone is too soft)
sun_data = bpy.data.lights.new("Sun", type="SUN")
sun_data.energy = 5.2
sun_data.angle = math.radians(0.53)  # real solar angular diameter
sun_data.color = (1.0, 0.945, 0.87)
sun = bpy.data.objects.new("Sun", sun_data)
scene.collection.objects.link(sun)

el = math.radians(SUN_EL)
az = math.radians(SUN_AZ)
# direction from origin toward the sun, in Blender axes
sun_vec = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
sun.location = sun_vec * 800.0
sun.rotation_euler = (-sun_vec).to_track_quat("-Z", "Y").to_euler()

if NIGHT:
    # launch-night look (Brandon Bell reference frames): near-black sky, no
    # sun — the emissive flame and its glow on the smoke carry the image
    cr.elements[0].color = (0.010, 0.011, 0.016, 1.0)  # horizon airglow
    cr.elements[1].color = (0.005, 0.007, 0.013, 1.0)
    for e in cr.elements:
        if e.position >= 0.45:
            e.color = (0.0016, 0.0022, 0.005, 1.0)
    bg.inputs["Strength"].default_value = 1.0
    sun_data.energy = 0.0
    print("[night] sky darkened, sun off")

# ---------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("Cam")
cam_data.sensor_fit = "VERTICAL"
cam_data.clip_start = 0.3
cam_data.clip_end = 120000.0  # default 1000 m chops the ground before the horizon
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam


def place_camera(c):
    dist = c["dist"]
    look = c["look"]
    el_d = c.get("el", 0.0)
    a = math.radians(c.get("az", 0.0))
    e = math.radians(el_d)
    # tx/tz shift the orbit centre to frame site shots anywhere in the complex;
    # three.js +Z (south) maps to Blender -Y, matching the glTF axis swap
    tx = c.get("tx", 0.0)
    tz = c.get("tz", 0.0)
    cam_y = c["camY"] if c.get("camY") is not None else look + dist * math.tan(e)
    pos = Vector((tx + dist * math.cos(e) * math.sin(a), -tz - dist * math.cos(e) * math.cos(a), cam_y))
    cam.location = pos
    target = Vector((tx, -tz, look))
    d = target - pos
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    cam_data.angle = math.radians(c["fov"])  # vertical fov (sensor_fit=VERTICAL)


# ---------------------------------------------------------------- render
plan = json.load(open(SHOTS, encoding="utf-8"))
if TEST:
    plan = plan[:1]
    SCALE = 0.4
    scene.cycles.samples = 40

# The tower and outbuildings sit on the -X side of the pad. They earn their
# place in the wide site shot and are a distraction in every vehicle shot, so
# toggle them per frame instead of baking the decision into the model.
SET_DRESS = []
for o in bpy.data.objects:
    if o.type != "MESH" or not o.data.vertices:
        continue
    co = [o.matrix_world @ v.co for v in o.data.vertices]
    cx = sum(c.x for c in co) / len(co)
    top = max(c.z for c in co)
    cy = sum(c.y for c in co) / len(co)
    dist_axis = (cx * cx + cy * cy) ** 0.5
    if (cx < -30 and top > 4) or (dist_axis > 90 and top > 2):
        SET_DRESS.append(o)
print(f"[set] {len(SET_DRESS)} set-dressing objects")

# Minified UV textures alias badly in Cycles at the default filtering
for img in bpy.data.images:
    try:
        img.use_mipmap = True
    except Exception:
        pass
for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE":
            try:
                n.interpolation = "Smart"
            except Exception:
                pass

# Two tile representations are exported: real instanced hexagons (crisp up
# close, aliases into noise when a tile drops below ~4 px) and a hex-textured
# shell for distance. Pick per shot by camera distance.
TILE_GEO = [o for o in bpy.data.objects if o.name.startswith("tileGeo")]
TILE_SHELL = [o for o in bpy.data.objects if o.name.startswith("tileShell")]
print(f"[tiles] geo={len(TILE_GEO)} shell={len(TILE_SHELL)}")

# one fill light, only used by the engine-bay frame (the mount shades it)
fill = bpy.data.lights.new("Fill", type="POINT")
fill.energy = 0.0
fill.shadow_soft_size = 2.0
fill.color = (0.85, 0.9, 1.0)
fill_obj = bpy.data.objects.new("Fill", fill)
scene.collection.objects.link(fill_obj)

for s in plan:
    name = s["name"]
    if ONLY and name not in ONLY:
        continue
    wide = name.startswith("18")
    # site shots (tx/tz set) keep the whole complex; vehicle shots stay clean
    site = bool(s["cam"].get("tx", 0)) or bool(s["cam"].get("tz", 0))
    for o in SET_DRESS:
        o.hide_render = not (wide or site)
    far = s["cam"].get("dist", 0) > 200
    for o in TILE_GEO:
        o.hide_render = far
    for o in TILE_SHELL:
        o.hide_render = not far
    place_camera(s["cam"])
    fill.energy = 5200.0 if s.get("fill") else 0.0
    fill_obj.location = cam.location
    scene.render.resolution_x = max(2, int(round(s["w"] * SCALE)))
    scene.render.resolution_y = max(2, int(round(s["h"] * SCALE)))
    scene.render.resolution_percentage = 100
    path = os.path.join(OUT, name + ".png")
    scene.render.filepath = path
    print(
        f"[render] {name}  {scene.render.resolution_x}x{scene.render.resolution_y}  "
        f"{scene.cycles.samples}spp",
        flush=True,
    )
    bpy.ops.render.render(write_still=True)
    print("[done]", path, flush=True)

print("[all done]", flush=True)
