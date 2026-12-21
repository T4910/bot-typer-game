"""Jammer candidate: an old film projector walking on its tripod, with two turning reels.

Run: blender -b --python assets/src/build_enemy_jammer_reels.py
Out: apps/client/public/models/review/enemy_jammer_reels.glb

Client node (never keyed): `lens`, where the hologram beams start. `head` is the label anchor.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

sp = B.Spider({"FL": B.leg_dir(55, 1), "FR": B.leg_dir(55, -1), "B": B.leg_dir(180, 1)})
P = sp.P
HEAD_Z = 0.8
REELS = {"reel.F": (-0.1, 1.13, 0.17), "reel.B": (0.2, 1.17, 0.21)}  # y, z, radius
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.56), "root"),
    B.bone("head", (0, 0, 0.64), "body"),
    B.bone("lens", (0, -0.45, HEAD_Z), "head"),
    *(B.bone(name, (0, y, z), "head") for name, (y, z, _) in REELS.items()),
] + sp.bones([("hip", "root", 0.08, 0.54), ("tibia", "hip", 0.27, 0.32)])

b = B.Builder()
b.cyl("body", "gunmetal", 0.13, 0.08, (0, 0, 0.55), segments=8)
b.cyl("body", "ink", 0.07, 0.1, (0, 0, 0.62), segments=8)

b.box("head", "cobalt", (0.32, 0.5, 0.3), (0, 0.04, HEAD_Z), bevel=0.03)
b.box("head", "ink", (0.34, 0.52, 0.045), (0, 0.04, HEAD_Z - 0.11), bevel=0.008)
for s in (1, -1):
    for i in range(3):
        b.box("head", "ink", (0.02, 0.035, 0.12), (s * 0.158, 0.1 + 0.07 * i, HEAD_Z + 0.03))
b.cyl("head", "gunmetal", 0.12, 0.1, (0, -0.25, HEAD_Z), rot=(90, 0, 0), segments=10)
b.cyl("head", "ink", 0.1, 0.16, (0, -0.36, HEAD_Z), rot=(90, 0, 0), segments=10, radius2=0.145)
b.cyl("head", "beam_blue", 0.115, 0.02, (0, -0.438, HEAD_Z), rot=(90, 0, 0), segments=10)
b.cyl("head", "cyan_white", 0.05, 0.02, (0, -0.446, HEAD_Z), rot=(90, 0, 0), segments=8)
b.box("head", "ink", (0.09, 0.05, 0.07), (0.1, -0.21, HEAD_Z + 0.16), bevel=0.01)
b.cyl("head", "red", 0.027, 0.03, (0.1, -0.235, HEAD_Z + 0.16), rot=(90, 0, 0), segments=8)
b.segment("head", "gunmetal", (0, -0.02, 0.93), (0, REELS["reel.F"][0], REELS["reel.F"][1]), 0.05, 0.07)
b.segment("head", "gunmetal", (0, 0.12, 0.93), (0, REELS["reel.B"][0], REELS["reel.B"][1]), 0.05, 0.07)

for name, (y, z, r) in REELS.items():
    b.cyl(name, "ink", r - 0.025, 0.07, (0, y, z), rot=(0, 90, 0), segments=12)
    for s in (1, -1):
        b.cyl(name, "steel", r, 0.018, (s * 0.044, y, z), rot=(0, 90, 0), segments=12)
        b.cyl(name, "cobalt", r * 0.24, 0.03, (s * 0.052, y, z), rot=(0, 90, 0), segments=6)
        for i in range(4):
            a = math.pi / 2 * i
            at = (s * 0.051, y + r * 0.62 * math.cos(a), z + r * 0.62 * math.sin(a))
            b.cyl(name, "ink", r * 0.24, 0.008, at, rot=(0, 90, 0), segments=6)

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "cobalt", P(leg, 0.07, 0.56), P(leg, 0.28, 0.31), 0.1, 0.075, bevel=0.012)
    b.box(hip, "ink", (0.085, 0.085, 0.06), P(leg, 0.275, 0.315), bevel=0.01)
    b.segment(tibia, "steel", P(leg, 0.25, 0.345), P(leg, 0.45, 0.02), 0.05, 0.04)
    b.cyl(tibia, "gunmetal", 0.07, 0.035, P(leg, 0.455, 0.0175), segments=6)

objs = b.build("P_")
arm = B.armature("enemy_jammer", bones)
B.parent_parts(arm, objs)

SPIN = [(f, {"rot": (-6 * (f - 1), 0, 0)}) for f in range(1, 62)]
B.clip(arm, "idle", 61, {
    "body": B.cycle(61, [W(0, 0, 0), W(0, 0, -0.01)], "loc"),
    "head": B.cycle(61, [(0, 0, 0), (0, 9, 0), (0, 0, 0), (0, -9, 0)]),
    "reel.F": SPIN,
    "reel.B": SPIN,
}, loop=True, skip=("lens",))

B.check_floor(arm)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_jammer_reels.glb"), ("lens",))
print(f"[botlib] tris={B.tri_count()}")
