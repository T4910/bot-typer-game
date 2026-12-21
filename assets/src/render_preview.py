"""Render quick review stills of an exported .glb (orthographic isometric + front + side),
optionally posed at a clip frame.

Run: blender -b --python assets/src/render_preview.py -- <model.glb> <out_dir> [clip:frame ...]
"""
import math
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
glb, out = args[0], args[1]
VIEW_FILTER = os.environ.get("VIEWS", "iso,front,side,top").split(",")
poses = args[2:] or ["idle:1"]
os.makedirs(out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30  # match export so imported key times land on the same frames
bpy.ops.import_scene.gltf(filepath=glb)
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = sc.render.resolution_y = 640
sc.render.film_transparent = False
sc.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.95, 0.78, 0.6, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.6

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3.5
sun.data.color = (1.0, 0.85, 0.65)
sun.rotation_euler = (math.radians(55), 0, math.radians(-35))
sc.collection.objects.link(sun)

bpy.ops.mesh.primitive_plane_add(size=3)
g = bpy.context.object
gm = bpy.data.materials.new("ground")
gm.diffuse_color = (0.8, 0.6, 0.38, 1)
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.6, 0.38, 1)
g.data.materials.append(gm)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 1.6
sc.collection.objects.link(cam)
sc.camera = cam

# Rigid rigs have no skin, so bones import as empties; each clip is one action with a slot per node.
animated = [o for o in sc.objects if o.animation_data]
target = Vector((0, 0, 0.5))
# Imported glTF faces -Y in Blender (glTF +Z). Iso camera sits in front-right, 35 deg pitch.
VIEWS = {"iso": (35, -45), "front": (8, -90), "side": (8, 0), "top": (55, -60)}


def look(pitch, yaw, dist=6):
    p, y = math.radians(pitch), math.radians(yaw)
    cam.location = target + Vector((math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), math.sin(p))) * dist
    d = target - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


for pose in poses:
    clip, frame = pose.split(":")
    act = bpy.data.actions.get(clip)
    for o in animated:
        ad = o.animation_data
        for t in ad.nla_tracks:
            t.mute = True
        slot = act and next((sl for sl in act.slots if sl.identifier == "OB" + o.name), None)
        ad.action = act if slot else None
        if slot:
            ad.action_slot = slot
    sc.frame_set(int(frame) - 1)  # exported clips slide to t=0, so build frame 1 imports as frame 0
    for name, (pitch, yaw) in VIEWS.items():
        look(pitch, yaw)
        sc.render.filepath = os.path.join(out, f"{clip}{frame}_{name}.png")
        if name in VIEW_FILTER:
            bpy.ops.render.render(write_still=True)
print("[preview] done ->", out)
