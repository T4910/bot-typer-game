"""Runner candidate "chomper": a hopping ball that is mostly mouth, on two big grasshopper legs.

Run: blender -b --python assets/src/build_enemy_runner_chomper.py
Out: apps/client/public/models/review/enemy_runner_chomper.glb

Clips: idle, walk, attack, hit, death. `attack` bites at t = 0.133 s. Faces +Z in three.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

FRONT, BACK = ("FL", "FR"), ("BL", "BR")
sp = B.Spider({
    "FL": B.leg_dir(42, 1),
    "FR": B.leg_dir(42, -1),
    "BL": B.leg_dir(118, 1),
    "BR": B.leg_dir(118, -1),
})
P = sp.P
MOUTH_Z = 0.215
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.16), "root"),
    B.bone("head", (0, 0.13, MOUTH_Z), "body"),
]
for pair, joints in ((FRONT, (0.08, 0.13, 0.15, 0.15)), (BACK, (0.11, 0.17, 0.24, 0.33))):
    legs = B.Spider({leg: sp.dirs[leg] for leg in pair})
    bones += legs.bones([("hip", "root", *joints[:2]), ("tibia", "hip", *joints[2:])])

b = B.Builder()
b.cyl("body", "gunmetal", 0.085, 0.09, (0, 0, 0.155), segments=8, radius2=0.155)
b.cyl("body", "red_dim", 0.13, 0.012, (0, 0, 0.203), segments=8)
b.dome("head", "rust", 0.165, 0.16, (0, 0, MOUTH_Z + 0.01))
b.cyl("head", "ink", 0.168, 0.022, (0, 0, MOUTH_Z + 0.012), segments=8)
b.cyl("head", "ink", 0.08, 0.05, (0, -0.115, 0.31), rot=(58, 0, 0), segments=8)
b.cyl("head", "red", 0.058, 0.05, (0, -0.128, 0.318), rot=(58, 0, 0), segments=8)
for i in range(5):
    a = math.radians(-60 + 30 * i)
    x, y = 0.145 * math.sin(a), -0.145 * math.cos(a)
    b.cyl("head", "cream", 0.022, 0.055, (x, y, MOUTH_Z - 0.02), rot=(180, 0, 0), segments=4, radius2=0.0)
for s in (1, -1):
    b.segment("head", "ink", (s * 0.07, 0.05, 0.34), (s * 0.12, 0.2, 0.43), 0.02, 0.05, taper=(1, 0.3))

for leg in FRONT:
    b.segment(f"hip.{leg}", "gunmetal", P(leg, 0.06, 0.13), P(leg, 0.155, 0.15), 0.035, 0.035)
    b.segment(f"tibia.{leg}", "steel", P(leg, 0.15, 0.165), P(leg, 0.19, 0.0), 0.04, 0.035, taper=(0.4, 0.4))
for leg in BACK:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "rust", P(leg, 0.09, 0.15), P(leg, 0.25, 0.345), 0.075, 0.07, taper=(0.7, 0.7), bevel=0.01)
    b.segment(tibia, "ink", P(leg, 0.24, 0.33, -0.035), P(leg, 0.24, 0.33, 0.035), 0.05, 0.05)
    b.segment(tibia, "steel", P(leg, 0.24, 0.34), P(leg, 0.27, 0.02), 0.045, 0.04, taper=(0.7, 0.7))
    b.box(tibia, "gunmetal", (0.06, 0.12, 0.025), (*P(leg, 0.27, 0)[:2], 0.0125))

objs = b.build("P_")
arm = B.armature("enemy_runner_chomper", bones)
B.parent_parts(arm, objs)

B.clip(arm, "idle", 25, B.keys(
    {
        "body": B.cycle(25, [W(0, 0, 0), W(0, 0, -0.015), W(0, 0, 0), W(0, 0, -0.015)], "loc"),
        "head": [(1, {}), (4, {"rot": (-16, 0, 0)}), (6, {}), (8, {"rot": (-16, 0, 0)}), (10, {}), (25, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (13, 0, 0, 3 if i % 2 else -3), (25, 0, 0, 0)]) for i, leg in enumerate(sp.dirs)),
), loop=True)

# One hop every 10 frames (0.33 s): a kick, a long glide with the legs tucked, and a landing squash.
B.clip(arm, "walk", 11, B.keys(
    {
        "root": [(1, {}), (3, {"loc": W(0, 0, 0.08)}), (5, {"loc": W(0, 0, 0.14)}), (8, {"loc": W(0, 0, 0.07)}), (10, {}), (11, {})],
        "body": [(1, {"loc": W(0, 0, -0.02), "rot": (-4, 0, 0)}), (3, {"rot": (-14, 0, 0)}), (6, {"rot": (2, 0, 0)}), (9, {"rot": (10, 0, 0)}), (11, {"loc": W(0, 0, -0.02), "rot": (-4, 0, 0)})],
        "head": [(1, {}), (5, {"rot": (-26, 0, 0)}), (9, {"rot": (-8, 0, 0)}), (11, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 20, -20, 0), (6, 30, -30, 10), (9, 10, 0, 0), (11, 0, 0, 0)]) for leg in FRONT),
    *(sp.keys(leg, [(1, 0, 0, 0), (3, -38, 0, -10), (6, -12, -16, 24), (9, 26, -8, 0), (11, 0, 0, 0)]) for leg in BACK),
), loop=True)

B.clip(arm, "attack", 10, B.keys(
    {
        "root": [(1, {}), (3, {"loc": W(0, 0.04, 0)}), (5, {"loc": W(0, -0.18, 0.08)}), (7, {"loc": W(0, -0.15, 0.03)}), (10, {})],
        "body": [(1, {}), (3, {"rot": (-14, 0, 0)}), (5, {"rot": (12, 0, 0)}), (10, {})],
        "head": [(1, {}), (3, {"rot": (-62, 0, 0)}), (4, {"rot": (-58, 0, 0)}), (5, {}), (10, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 10, -24, 0), (5, 34, -30, 0), (10, 0, 0, 0)]) for leg in FRONT),
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 8, 0, 0), (5, -40, 0, 0), (10, 0, 0, 0)]) for leg in BACK),
))

B.clip(arm, "hit", 8, B.keys({
    "root": [(1, {}), (3, {"loc": W(0, 0.08, 0.06)}), (8, {})],
    "body": [(1, {}), (3, {"rot": (-16, 14, -14)}), (8, {})],
    "head": [(1, {}), (3, {"rot": (-34, 0, 0)}), (8, {})],
}))

# Flipped onto its back, mouth hanging open and legs curled in.
B.clip(arm, "death", 14, B.keys(
    {
        "root": [(1, {}), (5, {"loc": W(0, 0.08, 0.5), "rot": (0, 0, 80)}), (9, {"loc": W(0, 0.12, 0.49), "rot": (0, 0, 180)}), (14, {"loc": W(0, 0.12, 0.44), "rot": (0, 0, 180)})],
        "head": [(1, {}), (5, {"rot": (-40, 0, 0)}), (14, {"rot": (-6, 0, 0)})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (9, 0, -20, 0), (14, 0, -20, 50)]) for leg in sp.dirs),
))

B.check_floor(arm)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_runner_chomper.glb"))
print(f"[botlib] tris={B.tri_count()}")
