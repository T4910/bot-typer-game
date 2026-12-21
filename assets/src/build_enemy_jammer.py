"""Jammer enemy: a wide, low hologram table with a rod and glowing sphere, like a satellite dish.

Run: blender -b --python assets/src/build_enemy_jammer.py
Out: apps/client/public/models/review/enemy_jammer.glb

Client node (never keyed): `lens`, the sphere, where the hologram beams start. `head` is the label
anchor. Clips: idle, walk, hit, death. It has no attack. Faces +Z in three.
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
BALL_Z = 0.92
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.35), "root"),
    B.bone("head", (0, 0, 0.5), "body"),
    B.bone("rod", (0, 0, 0.55), "head"),
    B.bone("lens", (0, 0, BALL_Z), "rod"),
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

b.cyl("rod", "ink", 0.045, 0.05, (0, 0, 0.58), segments=8)
b.cyl("rod", "steel", 0.024, BALL_Z - 0.56, (0, 0, (BALL_Z + 0.56) / 2), segments=6)
b.cyl("rod", "ink", 0.045, 0.03, (0, 0, BALL_Z - 0.075), segments=8, radius2=0.06)
b.ico("rod", "beam_blue", 0.085, (0, 0, BALL_Z), subdiv=2)

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.17, 0.33), P(leg, 0.45, 0.46), 0.08, 0.07, bevel=0.01)
    b.segment(tibia, "cobalt", P(leg, 0.42, 0.5), P(leg, 0.54, 0.06), 0.13, 0.075, taper=(0.7, 0.7), bevel=0.012)
    b.box(tibia, "ink", (0.1, 0.1, 0.04), P(leg, 0.54, 0.02), bevel=0.01)

objs = b.build("P_")
arm = B.armature("enemy_jammer", bones)
B.parent_parts(arm, objs)

SKIP = ("lens",)
B.clip(arm, "idle", 181, B.keys(
    {
        "body": B.cycle(181, [W(0, 0, 0), W(0, 0, -0.012)] * 3, "loc"),
        "head": [(f, {"rot": (0, 2 * (f - 1), 0)}) for f in range(1, 182, 5)],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (91, 0, 0, 2 if i % 2 else -2), (181, 0, 0, 0)]) for i, leg in enumerate(sp.dirs)),
), loop=True, skip=SKIP)

# Diagonal trot over 24 frames (0.8 s).
A = [(1, 14, 0, 0), (7, 0, 0, 0), (13, -14, 0, 0), (19, 0, -14, 10), (25, 14, 0, 0)]
Bp = [(1, -14, 0, 0), (7, 0, -14, 10), (13, 14, 0, 0), (19, 0, 0, 0), (25, -14, 0, 0)]
B.clip(arm, "walk", 25, B.keys(
    {
        "body": B.merge(
            B.cycle(25, [W(0, 0, 0), W(0, 0, 0.02), W(0, 0, 0), W(0, 0, 0.02)], "loc"),
            B.cycle(25, [(3, 0, 3), (3, 0, 0), (3, 0, -3), (3, 0, 0)]),
        ),
        "rod": B.cycle(25, [(-4, 0, -4), (0, 0, 0), (-4, 0, 4), (0, 0, 0)]),
    },
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True, skip=SKIP)

B.clip(arm, "hit", 11, B.keys(
    {
        "body": [(1, {}), (3, {"loc": W(0, 0.05, -0.01), "rot": (-10, 0, -7)}), (7, {"rot": (3, 0, 2)}), (11, {})],
        "rod": [(1, {}), (3, {"rot": (-18, 0, -12)}), (6, {"rot": (12, 0, 8)}), (9, {"rot": (-5, 0, -3)}), (11, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 0, 0, -6), (11, 0, 0, 0)]) for leg in sp.dirs),
), skip=SKIP)

# The legs splay flat, the table drops onto its belly and the rod keels over.
B.clip(arm, "death", 18, B.keys(
    {
        "root": [(1, {}), (4, {"loc": W(0, 0, 0.03)}), (12, {"loc": W(0, 0, -0.2)}), (18, {"loc": W(0, 0, -0.2)})],
        "body": [(1, {}), (12, {"rot": (7, 0, 5)}), (18, {"rot": (7, 0, 5)})],
        "rod": [(1, {}), (5, {"rot": (-10, 0, 0)}), (12, {"rot": (34, 0, 20)}), (15, {"rot": (28, 0, 17)}), (18, {"rot": (32, 0, 19)})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (4, 0, -4, -12), (12, 0, 21, -95), (18, 0, 21, -95)]) for leg in sp.dirs),
), skip=SKIP)

B.check_floor(arm)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_jammer.glb"), SKIP)
print(f"[botlib] tris={B.tri_count()}")
