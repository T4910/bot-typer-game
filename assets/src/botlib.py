"""Shared helpers for Bot Typer asset build scripts (run inside headless Blender).

Conventions
- 1 Blender unit = 1 grid cell. Z is up. Models face -Y in Blender, which is +Z in glTF/three.
- Colour comes from a shared 64x64 palette atlas (8x8 swatches of 8 px). Each face's UVs are
  collapsed to the centre of its swatch. Two materials share the atlas: `Palette` (lit) and
  `Glow` (emissive).
- Rigid-part rigs: each mesh part is bone-parented to one bone, with no weights. Parts on the
  same bone are joined into one object.
- Clips are Blender actions on the armature, exported as glTF animations (one per action).
"""
import math
import os
import struct
import zlib

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
REPO = os.path.dirname(ASSETS)
MODELS_OUT = os.path.join(REPO, "apps", "client", "public", "models")
PALETTE_PNG = os.path.join(ASSETS, "palette", "palette.png")

# (name, sRGB hex, glow?) in swatch order, left->right, top->bottom. Append only; never reorder.
SWATCHES = [
    ("ink", "1d1f26", False),
    ("gunmetal", "3a3f4b", False),
    ("steel", "5d6675", False),
    ("slate", "4f6d8f", False),
    ("slate_light", "84a2c2", False),
    ("cream", "e9e0cc", False),
    ("white", "f5f2ea", False),
    ("screen_dark", "0c2a33", False),
    ("cyan", "35f2ff", True),
    ("cyan_white", "c8fbff", True),
    ("red", "ff3b2e", True),
    ("red_dark", "4a0f10", False),
    ("orange", "ff8a2a", True),
    ("amber", "f2b33d", False),
    ("purple", "b04dff", True),
    ("purple_dark", "3a1f5c", False),
    ("sand", "e8c99a", False),
    ("sand_dark", "c9a46e", False),
    ("terracotta", "c8643c", False),
    ("terracotta_dark", "8e3f26", False),
    ("concrete", "b9ada0", False),
    ("concrete_dark", "8a7f75", False),
    ("window_lit", "ffd38a", True),
    ("window_dark", "3d4a5a", False),
    ("rust", "a2522b", False),
    ("olive", "7a7b4a", False),
    ("green", "5f8f5a", False),
    ("asphalt", "4a4645", False),
    ("hazard", "f2c230", False),
    ("black", "0b0b0d", False),
    ("cyan_dim", "1b8a99", True),
    ("red_dim", "8a1a14", True),
    ("pavement", "bcbab2", False),
    ("pavement_dark", "9d9b95", False),
    ("road", "616467", False),
    ("road_line", "e8e6de", False),
    ("grass", "8ba176", False),
    ("grass_light", "9eb388", False),
    ("leaf", "587f57", False),
    ("stone", "d8d6ce", False),
    ("glass", "526976", False),
    ("cobalt", "3b86ff", False),
    ("beam_blue", "2670ff", True),
    ("crimson", "a02c34", False),
]
GRID = 8
SW = 8  # px per swatch
SIZE = GRID * SW
IDX = {n: i for i, (n, _, _) in enumerate(SWATCHES)}
GLOW = {n for n, _, g in SWATCHES if g}


def _hex(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def write_palette_png(path=PALETTE_PNG):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    rows = []
    for y in range(SIZE):
        row = bytearray([0])
        for x in range(SIZE):
            i = (y // SW) * GRID + (x // SW)
            row += bytes(_hex(SWATCHES[i][1]) if i < len(SWATCHES) else (255, 0, 255))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)
    return path


def swatch_uv(name):
    i = IDX[name]
    col, row = i % GRID, i // GRID
    # PNG row 0 is the top; Blender UV v=0 is the bottom.
    return ((col + 0.5) / GRID, 1.0 - (row + 0.5) / GRID)


_mats = {}


def materials():
    if _mats:
        return _mats
    img = bpy.data.images.load(write_palette_png(), check_existing=True)
    img.colorspace_settings.name = "sRGB"
    for name, glow in (("Palette", False), ("Glow", True)):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.interpolation = "Closest"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        m.use_backface_culling = True
        bsdf.inputs["Roughness"].default_value = 0.7
        bsdf.inputs["Metallic"].default_value = 0.0
        if glow:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 3.0
        _mats[name] = m
    return _mats


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    s = bpy.context.scene
    s.render.fps = 30
    s.unit_settings.scale_length = 1.0


def W(x, y, z):
    """World-space offset -> pose-bone local offset, for bones that point +Z with roll 0
    (bone X = world X, bone Y = world Z, bone Z = world -Y)."""
    return (x, z, -y)


def _bm_box(bm, size):
    verts = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    bmesh.ops.scale(bm, vec=Vector(size), verts=verts)


class Builder:
    """Collects parts per (bone, color) so each finished object is one mesh per bone."""

    def __init__(self):
        self.parts = {}  # bone -> list[(bmesh, color)]

    def _add(self, bone, bm, color):
        self.parts.setdefault(bone, []).append((bm, color))

    def box(self, bone, color, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0):
        bm = bmesh.new()
        _bm_box(bm, size)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges), offset=bevel, segments=1,
                            affect="EDGES", profile=0.5)
        self._place(bm, loc, rot)
        self._add(bone, bm, color)
        return bm

    def segment(self, bone, color, p0, p1, width, thick, taper=(1, 1), bevel=0.0):
        """Box from p0 to p1 with its width kept horizontal; `taper` scales the p1 end."""
        a, b = Vector(p0), Vector(p1)
        z = (b - a).normalized()
        side = Vector((0, 0, 1)).cross(z)
        x = side.normalized() if side.length > 1e-6 else Vector((1, 0, 0))
        y = z.cross(x)
        bm = bmesh.new()
        _bm_box(bm, (width, thick, (b - a).length))
        for v in bm.verts:
            if v.co.z > 0:
                v.co.x *= taper[0]
                v.co.y *= taper[1]
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges), offset=bevel, segments=1,
                            affect="EDGES", profile=0.5)
        basis = Matrix((x, y, z)).transposed().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ basis, verts=bm.verts)
        self._add(bone, bm, color)
        return bm

    def cyl(self, bone, color, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), segments=8, radius2=None):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius,
                              radius2=radius if radius2 is None else radius2, depth=depth)
        self._place(bm, loc, rot)
        self._add(bone, bm, color)
        return bm

    def dome(self, bone, color, radius, height, loc=(0, 0, 0), segments=8, rings=3):
        """Faceted half-sphere with a flat base, built vertex by vertex so face order is stable."""
        bm = bmesh.new()
        grid = []
        for k in range(rings):
            phi = math.pi / 2 * k / rings
            grid.append([bm.verts.new((radius * math.cos(phi) * math.cos(t), radius * math.cos(phi) * math.sin(t),
                                       height * math.sin(phi)))
                         for t in (2 * math.pi * i / segments for i in range(segments))])
        apex = bm.verts.new((0, 0, height))
        for k in range(rings):
            for i in range(segments):
                n = (i + 1) % segments
                if k + 1 < rings:
                    bm.faces.new((grid[k][i], grid[k][n], grid[k + 1][n], grid[k + 1][i]))
                else:
                    bm.faces.new((grid[k][i], grid[k][n], apex))
        bm.faces.new(list(reversed(grid[0])))
        self._place(bm, loc, (0, 0, 0))
        self._add(bone, bm, color)
        return bm

    def ico(self, bone, color, radius, loc=(0, 0, 0), subdiv=1):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
        self._place(bm, loc, (0, 0, 0))
        self._add(bone, bm, color)
        return bm

    def panel(self, bone, color, face, center, w, h):
        """One flat quad facing S (-Y, the model's front), N, E (+X), W or T (up)."""
        u, v = {"S": ((1, 0, 0), (0, 0, 1)), "N": ((-1, 0, 0), (0, 0, 1)), "E": ((0, 1, 0), (0, 0, 1)),
                "W": ((0, -1, 0), (0, 0, 1)), "T": ((1, 0, 0), (0, 1, 0))}[face]
        c, u, v = Vector(center), Vector(u) * w / 2, Vector(v) * h / 2
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(p) for p in (c - u - v, c + u - v, c + u + v, c - u + v)])
        self._add(bone, bm, color)
        return bm

    @staticmethod
    def _place(bm, loc, rot):
        m = Matrix.Translation(Vector(loc)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)

    def build(self, name_prefix):
        """Create one object per bone: faces coloured by UV-collapsing onto swatches."""
        mats = materials()
        objs = {}
        for bone, items in self.parts.items():
            me = bpy.data.meshes.new(f"{name_prefix}{bone}")
            bm = bmesh.new()
            uv = bm.loops.layers.uv.new("UVMap")
            for src, color in items:
                tmp = bpy.data.meshes.new("tmp")
                src.to_mesh(tmp)
                off = len(bm.faces)
                bm.from_mesh(tmp)
                bpy.data.meshes.remove(tmp)
                bm.faces.ensure_lookup_table()
                u = swatch_uv(color)
                glow = color in GLOW
                for f in bm.faces[off:]:
                    f.material_index = 1 if glow else 0
                    f.smooth = False
                    for lp in f.loops:
                        lp[uv].uv = u
            bm.to_mesh(me)
            bm.free()
            me.materials.append(mats["Palette"])
            me.materials.append(mats["Glow"])
            ob = bpy.data.objects.new(me.name, me)
            bpy.context.scene.collection.objects.link(ob)
            objs[bone] = ob
        return objs


def strip_unused_materials(ob):
    used = {p.material_index for p in ob.data.polygons}
    if used == {0}:
        ob.data.materials.pop(index=1)
    elif used == {1}:
        for p in ob.data.polygons:
            p.material_index = 0
        ob.data.materials.pop(index=0)


def bone(name, pivot, parent, axis=None, length=0.06):
    """Bone pointing +Z from `pivot` (so its rest axes match the model's), optionally rolled to `axis`."""
    b = (name, pivot, (pivot[0], pivot[1], pivot[2] + length), parent)
    return b + (axis,) if axis else b


def leg_dir(deg_from_front, side):
    """Outward leg direction, `deg_from_front` around from the front; side +1 = left (+X), -1 = right."""
    a = math.radians(deg_from_front)
    return (side * math.sin(a), -math.cos(a))


class Spider:
    """Leg layout helpers. Leg bones are rolled so local Z points out along the leg:
    rot X < 0 lifts the leg, rot Y swings it about the hip, and on the tibia rot X > 0 tucks."""

    def __init__(self, dirs):
        self.dirs = dirs

    def P(self, leg, r, z, t=0.0):
        """Point r out along a leg at height z, offset t along its tangent (up x out)."""
        dx, dy = self.dirs[leg]
        return (dx * r - dy * t, dy * r + dx * t, z)

    def bones(self, joints):
        """joints: [(name, parent, r, z)]; parent is a bone name or a sibling joint name."""
        names = {j[0] for j in joints}
        out = []
        for leg, (dx, dy) in self.dirs.items():
            for name, parent, r, z in joints:
                par = f"{parent}.{leg}" if parent in names else parent
                out.append(bone(f"{name}.{leg}", self.P(leg, r, z), par, (dx, dy, 0)))
        return out

    def fwd(self, leg, deg):
        """Hip yaw that swings `leg` toward the front."""
        return deg if self.dirs[leg][0] < 0 else -deg

    def keys(self, leg, poses):
        """poses: [(frame, swing_fwd, lift, tuck)] -> keys for the leg's hip and tibia."""
        return {
            f"hip.{leg}": [(f, {"rot": (lift, self.fwd(leg, sw), 0)}) for f, sw, lift, _ in poses],
            f"tibia.{leg}": [(f, {"rot": (tuck, 0, 0)}) for f, _, _, tuck in poses],
        }


def keys(*dicts):
    out = {}
    for d in dicts:
        out.update(d)
    return out


def armature(name, bones):
    """bones: list of (name, head, tail, parent or None[, axis]). With `axis`, the bone's local Z
    is aligned to it (e.g. a leg's outward direction), so local X is the leg's lift axis."""
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, h, t, p, *axis in bones:
        eb = arm.edit_bones.new(n)
        eb.head, eb.tail = Vector(h), Vector(t)
        eb.roll = 0
        if axis:
            eb.align_roll(Vector(axis[0]))
        if p:
            eb.parent = arm.edit_bones[p]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in ob.pose.bones:
        pb.rotation_mode = "XYZ"
    return ob


def parent_parts(arm, objs):
    for bone, ob in objs.items():
        mw = ob.matrix_world.copy()
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = bone
        ob.matrix_world = mw
        strip_unused_materials(ob)


def clip(arm, name, frames, keys, loop=False, skip=()):
    """keys: {bone: [(frame, {'rot': (x,y,z deg), 'loc': (x,y,z)}), ...]}.
    Bones without keys get rest-pose keys at frame 1 and `frames`, so every clip fully
    defines the pose (clips must not leak into each other in three's mixer)."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
    for pb in arm.pose.bones:
        if pb.name in skip:
            continue
        ks = keys.get(pb.name) or [(1, {}), (frames, {})]
        for f, k in ks:
            pb.rotation_euler = [math.radians(a) for a in k.get("rot", (0, 0, 0))]
            pb.location = k.get("loc", (0, 0, 0))
            pb.keyframe_insert("rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
    if loop:
        act.use_cyclic = True
    act.frame_range = (1, frames)
    act.use_frame_range = True
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, act)
    track.mute = True
    arm.animation_data.action = None
    return act


def check_floor(arm, tol=0.01, steps=4):
    """Fail the build if any mesh dips below the floor (z < -tol) in any clip, sampled `steps`
    times per frame."""
    ad = arm.animation_data
    scene = bpy.context.scene
    meshes = [o for o in scene.objects if o.type == "MESH"]
    for act in bpy.data.actions:
        ad.action = act
        ad.action_slot = act.slots[0]
        start, end = (int(f) for f in act.frame_range)
        for i in range((end - start) * steps + 1):
            frame, sub = divmod(i, steps)
            scene.frame_set(start + frame, subframe=sub / steps)
            low = min(min((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
            if low < -tol:
                raise RuntimeError(f"{act.name}@{start + frame + sub / steps:.2f}: mesh reaches z={low:.3f}, below the floor")
    ad.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
    scene.frame_set(1)


def cycle(frames, values, bone_key="rot"):
    """Evenly spaced keys over a looping clip; the first value is repeated on the last frame."""
    n = len(values)
    out = [(1 + round(i * (frames - 1) / n), {bone_key: v}) for i, v in enumerate(values)]
    out.append((frames, {bone_key: values[0]}))
    return out


def merge(*key_lists):
    """Merge per-frame dicts of several key lists (e.g. rot + loc on the same bone)."""
    d = {}
    for kl in key_lists:
        for f, k in kl:
            d.setdefault(f, {}).update(k)
    return sorted(d.items())


def tri_count():
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for ob in bpy.context.scene.objects:
        if ob.type == "MESH":
            me = ob.evaluated_get(dg).to_mesh()
            total += sum(len(p.vertices) - 2 for p in me.polygons)
            ob.evaluated_get(dg).to_mesh_clear()
    return total


def _strip_channels(glb_path, drop_nodes, layers):
    """Remove animation channels that clips must not drive: any channel targeting a node in
    `drop_nodes` (client-driven, e.g. `aim`) and every `scale` channel (rigid rigs never scale). Each clip in
    `layers` keeps only its own nodes and no other clip touches them, so it can play over any other."""
    import json

    data = open(glb_path, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    j = json.loads(data[20:20 + jlen])
    rest = data[20 + jlen:]
    names = [n.get("name") for n in j["nodes"]]
    layered = {n for nodes in layers.values() for n in nodes}
    for a in j.get("animations", []):
        own = layers.get(a["name"])
        keep = [c for c in a["channels"]
                if c["target"]["path"] != "scale" and names[c["target"]["node"]] not in drop_nodes
                and (names[c["target"]["node"]] in own if own else names[c["target"]["node"]] not in layered)]
        used = sorted({c["sampler"] for c in keep})
        remap = {old: i for i, old in enumerate(used)}
        a["samplers"] = [a["samplers"][i] for i in used]
        for c in keep:
            c["sampler"] = remap[c["sampler"]]
        a["channels"] = keep
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest))
    out += struct.pack("<I", len(js)) + b"JSON" + js + rest
    open(glb_path, "wb").write(out)


def export_glb(glb, client_nodes=(), layers={}):
    os.makedirs(os.path.dirname(glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=glb,
        export_format="GLB",
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_anim_slide_to_zero=True,
        export_frame_step=1,
        export_def_bones=False,
        export_skins=False,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_lights=False,
        export_cameras=False,
    )
    _strip_channels(glb, set(client_nodes), layers)


def save_blend(name):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ASSETS, f"{name}.blend"), compress=True)


def save_and_export(name, client_nodes=()):
    """Save the .blend and export the .glb. `client_nodes` are never animated by clips."""
    glb = os.path.join(MODELS_OUT, f"{name}.glb")
    save_blend(name)
    export_glb(glb, client_nodes)
    print(f"[botlib] {name}: tris={tri_count()} -> {glb}")
    return glb


def drop_floor_faces(ob, z=0.001):
    """Delete downward faces lying on or below the floor: static scenery is never seen from below."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    hidden = [f for f in bm.faces if f.normal.z < -0.99 and max(v.co.z for v in f.verts) <= z]
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
