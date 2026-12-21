"""Summarise a .blend: objects, poly/tri counts, dimensions, armatures, actions, materials, images.
Usage: blender -b <file.blend> --python assets/src/inspect_blend.py [-- --max N]"""
import bpy, sys
from collections import Counter
argv = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
MAX = int(argv[argv.index("--max")+1]) if "--max" in argv else 60
dg = bpy.context.evaluated_depsgraph_get()
def tris(o):
    try:
        m = o.evaluated_get(dg).to_mesh()
        t = sum(len(p.vertices)-2 for p in m.polygons); f = len(m.polygons)
        o.evaluated_get(dg).to_mesh_clear(); return f, t
    except Exception: return 0, 0
print("=== FILE", bpy.data.filepath)
print("scenes:", [s.name for s in bpy.data.scenes], "unit scale:", bpy.context.scene.unit_settings.scale_length)
types = Counter(o.type for o in bpy.data.objects); print("object types:", dict(types))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
rows = []; TT = 0
for o in meshes:
    f, t = tris(o); TT += t
    rows.append((t, f, o.name, tuple(round(d,2) for d in o.dimensions), o.parent.name if o.parent else None, o.parent_type, o.parent_bone, [m.type for m in o.modifiers], len(o.vertex_groups), [s.material.name for s in o.material_slots if s.material][:3], o.users_collection[0].name if o.users_collection else None))
print("total mesh objects:", len(meshes), "total tris (evaluated):", TT)
for r in sorted(rows, reverse=True)[:MAX]:
    print(f"  tris={r[0]:6d} faces={r[1]:6d} {r[2]!r:40} dims={r[3]} parent={r[4]}/{r[5]}/{r[6]} mods={r[7]} vgroups={r[8]} mats={r[9]} coll={r[10]}")
for a in [o for o in bpy.data.objects if o.type=='ARMATURE']:
    print("ARMATURE", a.name, "bones:", len(a.data.bones))
    for b in a.data.bones:
        print(f"   bone {b.name!r} parent={b.parent.name if b.parent else None} len={b.length:.2f} head={tuple(round(x,2) for x in b.head_local)}")
    kids = [o.name for o in bpy.data.objects if o.parent == a]; print("   children:", kids[:40])
print("actions:", [(ac.name, tuple(int(x) for x in ac.frame_range)) for ac in bpy.data.actions])
print("collections:", [(c.name, len(c.objects)) for c in bpy.data.collections][:40])
print("materials:", len(bpy.data.materials), [ (m.name, tuple(round(x,2) for x in m.diffuse_color[:3])) for m in bpy.data.materials][:40])
print("images:", [(i.name, tuple(i.size)) for i in bpy.data.images][:30])
print("=== END")
