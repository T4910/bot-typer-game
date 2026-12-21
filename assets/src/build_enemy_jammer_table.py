"""Jammer candidate: a wide, low hologram table that shows a small runner turning above its lens.

Run: blender -b --python assets/src/build_enemy_jammer_table.py
Out: apps/client/public/models/review/enemy_jammer_table.glb

Client node (never keyed): `lens`, where the hologram beams start. `head` is the label anchor.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

sp = B.Spider({
    "FL": B.leg_dir(45, 1),
    "FR": B.leg_dir(45, -1),
    "BL": B.leg_dir(135, 1),
    "BR": B.leg_dir(135, -1),
})
P = sp.P
SHOW_Z = 0.86
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.35), "root"),
    B.bone("head", (0, 0, 0.5), "body"),
    B.bone("lens", (0, 0, 0.56), "head"),
    B.bone("show", (0, 0, SHOW_Z), "head"),
] + sp.bones([("hip", "root", 0.2, 0.34), ("tibia", "hip", 0.44, 0.46)])

b = B.Builder()
b.cyl("body", "gunmetal", 0.17, 0.16, (0, 0, 0.32), segments=8, radius2=0.3)
b.cyl("body", "beam_blue", 0.305, 0.02, (0, 0, 0.405), segments=8)
b.cyl("head", "cobalt", 0.31, 0.09, (0, 0, 0.46), segments=8, radius2=0.38)
b.cyl("head", "ink", 0.33, 0.02, (0, 0, 0.51), segments=8)
b.cyl("head", "steel", 0.21, 0.04, (0, 0, 0.525), segments=8, radius2=0.18)
b.cyl("head", "beam_blue", 0.155, 0.02, (0, 0, 0.55), segments=8)
b.cyl("head", "cyan_white", 0.07, 0.02, (0, 0, 0.557), segments=8)
for deg in (0, 120, 240):
    a = math.radians(deg)
    x, y = math.sin(a), math.cos(a)
    b.segment("head", "cobalt", (0.32 * x, 0.32 * y, 0.48), (0.45 * x, 0.45 * y, 0.66), 0.1, 0.05, taper=(0.8, 1), bevel=0.01)
    b.segment("head", "ink", (0.45 * x, 0.45 * y, 0.64), (0.37 * x, 0.37 * y, 0.8), 0.07, 0.045, taper=(0.5, 0.6))
b.box("head", "ink", (0.24, 0.07, 0.1), (0, -0.335, 0.46), rot=(-20, 0, 0), bevel=0.015)
for x, r in ((0, 0.036), (-0.075, 0.02), (0.075, 0.02)):
    b.cyl("head", "red", r, 0.03, (x, -0.37, 0.475), rot=(70, 0, 0), segments=8)

b.dome("show", "beam_blue", 0.12, 0.115, (0, 0, SHOW_Z + 0.03))
b.cyl("show", "beam_blue", 0.06, 0.05, (0, 0, SHOW_Z - 0.03), segments=8, radius2=0.11)
b.cyl("show", "ink", 0.035, 0.03, (0, -0.095, SHOW_Z + 0.09), rot=(58, 0, 0), segments=6)
for s in (1, -1):
    b.segment("show", "beam_blue", (s * 0.08, 0.02, SHOW_Z - 0.02), (s * 0.17, 0.08, SHOW_Z + 0.08), 0.035, 0.035)
    b.segment("show", "beam_blue", (s * 0.17, 0.08, SHOW_Z + 0.09), (s * 0.18, 0.05, SHOW_Z - 0.12), 0.03, 0.03)

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.17, 0.33), P(leg, 0.45, 0.46), 0.08, 0.07, bevel=0.01)
    b.segment(tibia, "cobalt", P(leg, 0.42, 0.5), P(leg, 0.54, 0.06), 0.13, 0.075, taper=(0.7, 0.7), bevel=0.012)
    b.box(tibia, "ink", (0.1, 0.1, 0.04), P(leg, 0.54, 0.02), bevel=0.01)

objs = b.build("P_")
arm = B.armature("enemy_jammer", bones)
B.parent_parts(arm, objs)

B.clip(arm, "idle", 91, {
    "body": B.cycle(91, [W(0, 0, 0), W(0, 0, -0.012)], "loc"),
    "show": [(f, {"rot": (0, 4 * (f - 1), 0), "loc": W(0, 0, 0.015 * math.sin(math.radians(8 * (f - 1))))}) for f in range(1, 92)],
}, loop=True, skip=("lens",))

B.check_floor(arm)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_jammer_table.glb"), ("lens",))
print(f"[botlib] tris={B.tri_count()}")
