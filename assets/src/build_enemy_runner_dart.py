"""Runner candidate "dart": a low arrowhead on four swept blades that gallops nose-first.

Run: blender -b --python assets/src/build_enemy_runner_dart.py
Out: apps/client/public/models/review/enemy_runner_dart.glb

Clips: idle, walk, attack, hit, death. `attack` bites at t = 0.133 s. Faces +Z in three.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

FRONT, BACK = ("FL", "FR"), ("BL", "BR")
sp = B.Spider({
    "FL": B.leg_dir(62, 1),
    "FR": B.leg_dir(62, -1),
    "BL": B.leg_dir(138, 1),
    "BR": B.leg_dir(138, -1),
})
P = sp.P
JAWS = {"jaw.L": 1, "jaw.R": -1}
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.14), "root"),
    B.bone("head", (0, -0.04, 0.16), "body"),
] + [B.bone(j, (s * 0.045, -0.17, 0.125), "head") for j, s in JAWS.items()]
bones += sp.bones([("hip", "root", 0.06, 0.14), ("tibia", "hip", 0.17, 0.22)])

b = B.Builder()
b.box("body", "ink", (0.13, 0.24, 0.05), (0, 0.02, 0.12), bevel=0.012)
b.segment("body", "terracotta", (0, -0.03, 0.165), (0, 0.17, 0.21), 0.22, 0.08, taper=(0.6, 0.6), bevel=0.014)
b.box("body", "red", (0.075, 0.02, 0.03), (0, 0.18, 0.205))
for s in (1, -1):
    b.segment("body", "gunmetal", (s * 0.07, 0.07, 0.2), (s * 0.12, 0.25, 0.32), 0.025, 0.08, taper=(1, 0.35))

b.segment("head", "terracotta", (0, -0.02, 0.17), (0, -0.21, 0.115), 0.23, 0.085, taper=(0.42, 0.5), bevel=0.014)
b.segment("head", "ink", (0, -0.05, 0.205), (0, -0.19, 0.15), 0.12, 0.02, taper=(0.5, 1))
b.segment("head", "red", (0, -0.085, 0.207), (0, -0.165, 0.175), 0.075, 0.02, taper=(0.5, 1))
for jaw, s in JAWS.items():
    b.segment(jaw, "steel", (s * 0.04, -0.16, 0.115), (s * 0.075, -0.24, 0.1), 0.04, 0.035)
    b.segment(jaw, "steel", (s * 0.075, -0.235, 0.1), (s * 0.02, -0.31, 0.085), 0.04, 0.035, taper=(0.3, 0.5))

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.05, 0.14), P(leg, 0.18, 0.225), 0.045, 0.04)
    b.segment(tibia, "terracotta", P(leg, 0.16, 0.24), P(leg, 0.235, 0.09), 0.075, 0.05, taper=(0.75, 0.8), bevel=0.008)
    b.segment(tibia, "steel", P(leg, 0.23, 0.1), P(leg, 0.26, 0.0), 0.045, 0.035, taper=(0.3, 0.3))

objs = b.build("P_")
arm = B.armature("enemy_runner_dart", bones)
B.parent_parts(arm, objs)


def jaws(*frames_angles):
    return {j: [(f, {"rot": (0, s * a, 0)}) for f, a in frames_angles] for j, s in JAWS.items()}


B.clip(arm, "idle", 25, B.keys(
    {
        "body": B.cycle(25, [W(0, 0, 0), W(0, 0, -0.012), W(0, 0, 0), W(0, 0, -0.012)], "loc"),
        "head": [(1, {}), (5, {"rot": (0, 22, 0)}), (11, {"rot": (0, 22, 0)}), (14, {"rot": (0, -20, 0)}), (21, {"rot": (0, -20, 0)}), (25, {})],
    },
    jaws((1, 0), (7, 18), (9, 0), (17, 18), (19, 0), (25, 0)),
    *(sp.keys(leg, [(1, 0, 0, 0), (13, 0, 0, 4 if i % 2 else -4), (25, 0, 0, 0)]) for i, leg in enumerate(sp.dirs)),
), loop=True)

# Bounding gallop over 8 frames (0.27 s): hind legs drive, front legs catch, body see-saws between.
REACH = [(1, 30, -14, -14), (3, 6, 0, 0), (5, -30, 0, 0), (7, -4, -30, 30), (9, 30, -14, -14)]
DRIVE = [(1, -34, 0, -6), (3, -10, -28, 30), (5, 30, -12, 6), (7, 0, 0, 0), (9, -34, 0, -6)]
B.clip(arm, "walk", 9, B.keys(
    {
        "root": B.cycle(9, [W(0, 0, 0.045), W(0, 0, 0), W(0, 0, 0.02), W(0, 0, 0)], "loc"),
        "body": B.cycle(9, [(-5, 0, 0), (7, 0, 0), (9, 0, 0), (-3, 0, 0)]),
        "head": B.cycle(9, [(4, 0, 0), (-4, 0, 0), (-6, 0, 0), (3, 0, 0)]),
    },
    jaws((1, 14), (5, 4), (9, 14)),
    *(sp.keys(leg, REACH) for leg in FRONT),
    *(sp.keys(leg, DRIVE) for leg in BACK),
), loop=True)

B.clip(arm, "attack", 10, B.keys(
    {
        "root": [(1, {}), (3, {"loc": W(0, 0.05, 0)}), (5, {"loc": W(0, -0.16, 0.07)}), (7, {"loc": W(0, -0.14, 0.03)}), (10, {})],
        "body": [(1, {}), (3, {"rot": (-16, 0, 0)}), (5, {"rot": (10, 0, 0)}), (10, {})],
        "head": [(1, {}), (3, {"rot": (-10, 0, 0)}), (5, {"rot": (8, 0, 0)}), (7, {"rot": (4, 0, 14)}), (10, {})],
    },
    jaws((1, 0), (3, 55), (4, 55), (5, -8), (10, 0)),
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 10, -24, 0), (5, 34, -20, 0), (10, 0, 0, 0)]) for leg in FRONT),
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 14, 0, 0), (5, -34, 0, 0), (10, 0, 0, 0)]) for leg in BACK),
))

B.clip(arm, "hit", 8, B.keys(
    {
        "root": [(1, {}), (3, {"loc": W(0, 0.08, 0.05)}), (8, {})],
        "body": [(1, {}), (3, {"rot": (-14, 12, -14)}), (8, {})],
        "head": [(1, {}), (3, {"rot": (-12, -18, 0)}), (8, {})],
    },
    jaws((1, 0), (3, 40), (8, 0)),
))

# Flipped onto its back with its legs curled in.
B.clip(arm, "death", 14, B.keys(
    {
        "root": [(1, {}), (5, {"loc": W(0, 0.08, 0.38), "rot": (0, 0, 80)}), (9, {"loc": W(0, 0.12, 0.34), "rot": (0, 0, 180)}), (14, {"loc": W(0, 0.12, 0.33), "rot": (0, 0, 180)})],
        "head": [(1, {}), (5, {"rot": (-10, 20, 0)}), (14, {"rot": (0, 14, 0)})],
    },
    jaws((1, 0), (5, 50), (14, 30)),
    *(sp.keys(leg, [(1, 0, 0, 0), (9, 0, -20, 0), (14, 0, -26, 58)]) for leg in sp.dirs),
))

B.check_floor(arm)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_runner_dart.glb"))
print(f"[botlib] tris={B.tri_count()}")
