"""Pincer enemy: a dome-headed spider with a cluster of red eyes. Its two front legs end in claws
that it walks on, then rears up and snaps shut to attack.

Run: blender -b --python assets/src/build_enemy_pincer.py
Out: assets/enemy_pincer.blend, apps/client/public/models/enemy_pincer.glb

Client nodes: `head` (anchor for the three floating words). Clips: idle, walk, attack, hit, death.
`attack` reaches the target (apply claw damage) at t = 0.333 s. Faces +Z in three.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

HIP_Z = 0.28
FRONT = ("FL", "FR")
sp = B.Spider({
    "FL": B.leg_dir(35, 1),
    "FR": B.leg_dir(35, -1),
    "BL": B.leg_dir(130, 1),
    "BR": B.leg_dir(130, -1),
})
P = sp.P
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.28), "root"),
    B.bone("head", (0, 0, 0.33), "body"),
] + sp.bones([("hip", "root", 0.11, HIP_Z), ("femur", "hip", 0.2, 0.29), ("tibia", "femur", 0.33, 0.43)])
bones += [B.bone(f"jaw.{leg}", P(leg, 0.46, 0.15), f"tibia.{leg}", (*sp.dirs[leg], 0)) for leg in FRONT]

b = B.Builder()

b.cyl("body", "ink", 0.15, 0.1, (0, 0, 0.28), segments=8)
b.cyl("body", "red_dim", 0.06, 0.02, (0, 0, 0.225), segments=8)
b.box("body", "gunmetal", (0.12, 0.08, 0.06), (0, 0.15, 0.29), bevel=0.01)

b.cyl("head", "gunmetal", 0.215, 0.035, (0, 0, 0.335), segments=8)
b.dome("head", "rust", 0.205, 0.23, (0, 0, 0.35))
b.cyl("head", "gunmetal", 0.05, 0.03, (0, 0, 0.585), segments=6)
b.cyl("head", "ink", 0.062, 0.03, (0, -0.19, 0.42), rot=(90, 0, 0), segments=8)
b.cyl("head", "red", 0.045, 0.03, (0, -0.2, 0.42), rot=(90, 0, 0), segments=8)
for x in (-0.095, 0.095):
    b.cyl("head", "red", 0.024, 0.03, (x, -0.175, 0.385), rot=(90, 0, 0), segments=6)

for leg in sp.dirs:
    hip, femur, tibia = f"hip.{leg}", f"femur.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.09, HIP_Z), P(leg, 0.215, 0.29), 0.065, 0.055, bevel=0.008)
    b.segment(hip, "ink", P(leg, 0.2, 0.29, -0.04), P(leg, 0.2, 0.29, 0.04), 0.065, 0.065)
    b.segment(femur, "rust", P(leg, 0.19, 0.285), P(leg, 0.345, 0.445), 0.08, 0.065, bevel=0.01)
    b.segment(femur, "ink", P(leg, 0.33, 0.43, -0.05), P(leg, 0.33, 0.43, 0.05), 0.065, 0.065)
    if leg in FRONT:
        b.segment(tibia, "gunmetal", P(leg, 0.32, 0.45), P(leg, 0.42, 0.26), 0.09, 0.075, bevel=0.01)
        b.segment(tibia, "rust", P(leg, 0.405, 0.3), P(leg, 0.45, 0.13), 0.14, 0.11, taper=(0.85, 0.9), bevel=0.014)
        b.segment(tibia, "ink", P(leg, 0.41, 0.27), P(leg, 0.44, 0.16), 0.145, 0.02)
        b.segment(tibia, "steel", P(leg, 0.445, 0.15), P(leg, 0.455, 0.0), 0.07, 0.06, taper=(0.3, 0.4), bevel=0.006)
        b.segment(f"jaw.{leg}", "steel", P(leg, 0.46, 0.15), P(leg, 0.53, 0.08), 0.065, 0.06, bevel=0.006)
        b.segment(f"jaw.{leg}", "steel", P(leg, 0.525, 0.085), P(leg, 0.47, 0.01), 0.065, 0.06, taper=(0.3, 0.4), bevel=0.006)
        b.segment(f"jaw.{leg}", "red", P(leg, 0.465, 0.15, -0.04), P(leg, 0.465, 0.15, 0.04), 0.025, 0.025)
    else:
        b.segment(tibia, "rust", P(leg, 0.3, 0.42), P(leg, 0.35, 0.55), 0.12, 0.08, taper=(0.75, 0.8), bevel=0.01)
        b.segment(tibia, "rust", P(leg, 0.32, 0.46), P(leg, 0.42, 0.2), 0.125, 0.08, bevel=0.01)
        b.segment(tibia, "rust", P(leg, 0.42, 0.22), P(leg, 0.41, 0.02), 0.125, 0.08, taper=(0.45, 0.55), bevel=0.01)
        b.segment(tibia, "ink", P(leg, 0.34, 0.44), P(leg, 0.425, 0.2), 0.018, 0.085)
        b.segment(tibia, "steel", P(leg, 0.412, 0.06), P(leg, 0.41, 0.0), 0.05, 0.045, taper=(0.4, 0.4))

objs = b.build("P_")
arm = B.armature("enemy_pincer", bones)
B.parent_parts(arm, objs)


def jaws(*frames_angles):
    return {f"jaw.{leg}": [(f, {"rot": (a, 0, 0)}) for f, a in frames_angles] for leg in FRONT}


B.clip(arm, "idle", 41, B.keys(
    {
        "body": B.cycle(41, [W(0, 0, 0), W(0, 0, -0.01)], "loc"),
        "head": B.cycle(41, [(0, 0, 0), (0, 16, 0), (0, 0, 0), (0, -14, 0)]),
    },
    jaws((1, 0), (8, -18), (12, 0), (24, 0), (28, -12), (32, 0), (41, 0)),
    *(sp.keys(leg, [(1, 0, 0, 0), (21, 0, 0, 3 if i % 2 else -3), (41, 0, 0, 0)]) for i, leg in enumerate(sp.dirs)),
), loop=True)

# Scuttling trot: diagonal pairs alternate over 16 frames (0.53 s).
A = [(1, 18, 0, 0), (5, 0, 0, 0), (9, -18, 0, 0), (13, 0, -18, 22), (17, 18, 0, 0)]
Bp = [(1, -18, 0, 0), (5, 0, -18, 22), (9, 18, 0, 0), (13, 0, 0, 0), (17, -18, 0, 0)]
B.clip(arm, "walk", 17, B.keys(
    {
        "body": B.merge(
            B.cycle(17, [W(0, 0, 0), W(0, 0, 0.012), W(0, 0, 0), W(0, 0, 0.012)], "loc"),
            B.cycle(17, [(3, 0, 0), (3, 0, 4), (3, 0, 0), (3, 0, -4)]),
        ),
        "head": B.cycle(17, [(0, 0, 0), (0, 4, -2), (0, 0, 0), (0, -4, 2)]),
    },
    jaws((1, 0), (5, -10), (9, 0), (13, -10), (17, 0)),
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True)

# Rear up with jaws open, then lunge and snap shut on frame 11.
B.clip(arm, "attack", 19, B.keys(
    {
        "body": [(1, {}), (7, {"loc": W(0, 0.03, 0.03), "rot": (-14, 0, 0)}), (11, {"loc": W(0, -0.06, 0), "rot": (8, 0, 0)}), (19, {})],
        "head": [(1, {}), (7, {"rot": (-8, 0, 0)}), (11, {"rot": (6, 0, 0)}), (19, {})],
    },
    jaws((1, 0), (7, -45), (10, -45), (11, 0), (19, 0)),
    *({
        f"hip.{leg}": [(1, {}), (7, {"rot": (-38, 0, 0)}), (11, {"rot": (2, 0, 0)}), (19, {})],
        f"femur.{leg}": [(1, {}), (7, {"rot": (-22, 0, 0)}), (11, {"rot": (6, 0, 0)}), (19, {})],
        f"tibia.{leg}": [(1, {}), (7, {"rot": (14, 0, 0)}), (11, {"rot": (-16, 0, 0)}), (19, {})],
    } for leg in FRONT),
    *(sp.keys(leg, [(1, 0, 0, 0), (7, 0, 0, -6), (11, 0, 0, 4), (19, 0, 0, 0)]) for leg in ("BL", "BR")),
))

B.clip(arm, "hit", 11, B.keys(
    {
        "body": [(1, {}), (3, {"loc": W(0, 0.045, -0.012), "rot": (-10, 0, -9)}), (7, {"rot": (3, 0, 2)}), (11, {})],
        "head": [(1, {}), (3, {"rot": (-12, -8, 10)}), (7, {"rot": (4, 3, -4)}), (11, {})],
    },
    jaws((1, 0), (3, -30), (11, 0)),
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 0, 4, -12), (11, 0, 0, 0)]) for leg in sp.dirs),
))

# Tuned so the splayed tips rest on the floor in the held last frame (checked below).
DEATH_FEMUR = {"F": 12, "B": 9}
DEATH_TIBIA = {"F": -40, "B": -38}
B.clip(arm, "death", 16, B.keys(
    {
        "body": [(1, {}), (4, {"loc": W(0, 0, 0.04)}), (16, {"loc": W(0, 0, -0.16), "rot": (-6, 0, -10)})],
        "head": [(1, {}), (4, {"loc": W(0, 0, 0.05), "rot": (-10, 20, 0)}), (16, {"loc": W(0, 0.02, -0.01), "rot": (18, 40, -16)})],
    },
    jaws((1, 0), (4, -50), (16, -30)),
    *({
        f"hip.{leg}": [(1, {}), (16, {"rot": (6, 0, 0)})],
        f"femur.{leg}": [(1, {}), (4, {"rot": (-8, 0, 0)}), (16, {"rot": (DEATH_FEMUR[leg[0]], 0, 0)})],
        f"tibia.{leg}": [(1, {}), (16, {"rot": (DEATH_TIBIA[leg[0]], 0, 0)})],
    } for leg in sp.dirs),
))

B.check_floor(arm)
B.save_and_export("enemy_pincer")
