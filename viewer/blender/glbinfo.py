"""Read a GLB's JSON chunk and list meshes, materials and images.

Used to verify what the three.js exporter actually wrote before blaming the
renderer for missing geometry.
"""
import json
import struct
import sys
from pathlib import Path

# resolve and contain the input path inside this script's project directory
BASE = Path(__file__).resolve().parents[2]
raw = sys.argv[1] if len(sys.argv) > 1 else "renders/starship.glb"
target = (BASE / raw).resolve()
if target != BASE and BASE not in target.parents:
    raise SystemExit(f"refusing to read outside the project: {target}")

data = target.read_bytes()

magic, version, length = struct.unpack_from("<III", data, 0)
assert magic == 0x46546C67, "not a GLB"
off = 12
gltf = None
while off < length:
    clen, ctype = struct.unpack_from("<II", data, off)
    chunk = data[off + 8: off + 8 + clen]
    if ctype == 0x4E4F534A:  # JSON
        gltf = json.loads(chunk.decode("utf-8"))
        break
    off += 8 + clen + ((4 - clen % 4) % 4)

print("file:", target.name, f"{len(data)/1e6:.1f} MB")
print("generator:", gltf.get("asset", {}).get("generator"))
print("meshes:", len(gltf.get("meshes", [])), " nodes:", len(gltf.get("nodes", [])))
print("materials:", len(gltf.get("materials", [])), " images:", len(gltf.get("images", [])))
print()

for i, m in enumerate(gltf.get("materials", [])):
    pbr = m.get("pbrMetallicRoughness", {})
    bc = pbr.get("baseColorFactor", [1, 1, 1, 1])
    print(
        f"MAT {i:2d} {m.get('name', '?')[:28]:30s} "
        f"base=({bc[0]:.2f},{bc[1]:.2f},{bc[2]:.2f}) "
        f"metal={pbr.get('metallicFactor', 1):.2f} rough={pbr.get('roughnessFactor', 1):.2f} "
        f"tex={'Y' if 'baseColorTexture' in pbr else '-'} ds={m.get('doubleSided', False)}"
    )

print()
for i, n in enumerate(gltf.get("nodes", [])):
    name = (n.get("name") or "")[:34]
    mesh = gltf["meshes"][n["mesh"]] if "mesh" in n else None
    if mesh:
        prim = mesh["primitives"][0]
        acc = gltf["accessors"][prim["attributes"]["POSITION"]]
        print(
            f"NODE {i:3d} {name:36s} verts={acc['count']:6d} "
            f"min={[round(v, 1) for v in acc.get('min', [])]} "
            f"mat={prim.get('material')}"
        )
