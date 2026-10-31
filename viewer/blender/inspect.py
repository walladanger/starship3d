"""Import the exported GLB into a fresh Blender scene and report what arrived.

Verifies axis conversion (three.js Y-up -> Blender Z-up), overall scale and the
material set before any rendering is attempted.
"""
import bpy
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
glb = argv[0] if argv else "renders/starship.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
tris = 0
for o in meshes:
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)

lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector((min(lo[i], w[i]) for i in range(3)))
        hi = Vector((max(hi[i], w[i]) for i in range(3)))

print("OBJECTS", len(bpy.data.objects), "MESHES", len(meshes), "TRIS", tris)
print("BBOX min", tuple(round(v, 2) for v in lo))
print("BBOX max", tuple(round(v, 2) for v in hi))
print("SIZE", tuple(round(hi[i] - lo[i], 2) for i in range(3)))
print("MATERIALS", sorted(m.name for m in bpy.data.materials))
print("IMAGES", [(i.name, i.size[0], i.size[1]) for i in bpy.data.images if i.size[0]])
for o in sorted(meshes, key=lambda x: -len(x.data.polygons))[:8]:
    print(f"  {o.name[:40]:42s} polys {len(o.data.polygons):7d}  mats {[m.name for m in o.data.materials][:3]}")
