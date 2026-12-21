"""Player bot: a screen-face spider. A boxy head with a glowing cyan face sits on a low hub with
four chunky pincer-blade legs, and a twin blaster is slung under the screen.

Run: blender -b --python assets/src/build_player.py
Out: assets/player.blend, apps/client/public/models/player.glb

Client nodes: `aim` (free to rotate, never keyed), `muzzle` (shot origin, +Z = heading),
`head` (label anchor). Clips: idle, walk, fire, hit, death. Faces +Z in three.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402

B.reset()

HIP_Z = 0.33
LEGS = {  # outward direction; +X is the bot's left, -Y its front
    "FL": (math.sin(math.radians(40)), -math.cos(math.radians(40))),
    "FR": (-math.sin(math.radians(40)), -math.cos(math.radians(40))),
    "BL": (math.sqrt(0.5), math.sqrt(0.5)),
    "BR": (-math.sqrt(0.5), math.sqrt(0.5)),
}


sp = B.Spider(LEGS)
P = sp.P
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.32), "root"),
    B.bone("head", (0, -0.01, 0.44), "body"),
    B.bone("antenna.L", (0.13, 0.1, 0.7), "head"),
    B.bone("antenna.R", (-0.13, 0.1, 0.7), "head"),
    B.bone("aim", (0, -0.1, 0.36), "body"),
    B.bone("blaster", (0, -0.12, 0.36), "aim"),
    B.bone("muzzle", (0, -0.36, 0.36), "blaster"),
] + sp.bones([("hip", "root", 0.12, HIP_Z), ("femur", "hip", 0.22, 0.335), ("tibia", "femur", 0.37, 0.47)])

b = B.Builder()

b.cyl("body", "gunmetal", 0.17, 0.12, (0, 0, 0.32), segments=8)
b.cyl("body", "slate", 0.15, 0.03, (0, 0, 0.395), segments=8)
b.cyl("body", "cyan_dim", 0.07, 0.02, (0, 0, 0.255), segments=8)
b.box("body", "cream", (0.12, 0.06, 0.05), (0, 0.16, 0.33), bevel=0.01)

b.cyl("head", "ink", 0.06, 0.06, (0, -0.01, 0.43), segments=8)
b.box("head", "slate_light", (0.38, 0.32, 0.26), (0, -0.01, 0.57), bevel=0.03)
b.box("head", "ink", (0.34, 0.03, 0.22), (0, -0.165, 0.57), bevel=0.01)
b.box("head", "cyan_dim", (0.3, 0.02, 0.18), (0, -0.177, 0.57))
for x in (-0.07, 0.07):
    b.box("head", "cyan_white", (0.055, 0.012, 0.07), (x, -0.189, 0.59))
b.box("head", "cyan_white", (0.1, 0.012, 0.016), (0, -0.189, 0.525))
for x in (-0.06, 0.06):
    b.box("head", "cyan_white", (0.016, 0.012, 0.03), (x, -0.189, 0.535))
b.box("head", "cream", (0.2, 0.16, 0.02), (0, 0.02, 0.705), bevel=0.006)
for x in (-0.2, 0.2):
    b.box("head", "gunmetal", (0.04, 0.17, 0.12), (x, 0.02, 0.57), bevel=0.01)
for side, x in (("L", 0.13), ("R", -0.13)):
    b.cyl(f"antenna.{side}", "steel", 0.011, 0.18, (x, 0.1, 0.79), segments=5)
    b.ico(f"antenna.{side}", "cyan", 0.022, (x, 0.1, 0.885), subdiv=1)

b.box("aim", "gunmetal", (0.08, 0.08, 0.06), (0, -0.1, 0.36), bevel=0.01)
b.box("blaster", "gunmetal", (0.14, 0.18, 0.07), (0, -0.19, 0.36), bevel=0.015)
b.box("blaster", "cyan", (0.03, 0.1, 0.012), (0, -0.19, 0.398))
for x in (-0.035, 0.035):
    b.cyl("blaster", "steel", 0.022, 0.1, (x, -0.3, 0.36), rot=(90, 0, 0), segments=6)
    b.cyl("blaster", "cyan", 0.018, 0.01, (x, -0.352, 0.36), rot=(90, 0, 0), segments=6)

for leg in LEGS:
    hip, femur, tibia = f"hip.{leg}", f"femur.{leg}", f"tibia.{leg}"
    b.segment(hip, "steel", P(leg, 0.1, HIP_Z), P(leg, 0.235, 0.34), 0.07, 0.06, bevel=0.008)
    b.segment(hip, "gunmetal", P(leg, 0.22, 0.335, -0.045), P(leg, 0.22, 0.335, 0.045), 0.07, 0.07)
    b.segment(femur, "slate", P(leg, 0.21, 0.33), P(leg, 0.38, 0.48), 0.085, 0.07, bevel=0.01)
    b.segment(femur, "gunmetal", P(leg, 0.37, 0.47, -0.055), P(leg, 0.37, 0.47, 0.055), 0.07, 0.07)
    b.segment(tibia, "cream", P(leg, 0.335, 0.44), P(leg, 0.39, 0.6), 0.14, 0.095, taper=(0.75, 0.8), bevel=0.012)
    b.segment(tibia, "cream", P(leg, 0.36, 0.5), P(leg, 0.455, 0.24), 0.145, 0.095, bevel=0.012)
    b.segment(tibia, "cream", P(leg, 0.455, 0.26), P(leg, 0.44, 0.02), 0.145, 0.095, taper=(0.45, 0.55), bevel=0.012)
    b.segment(tibia, "ink", P(leg, 0.375, 0.47), P(leg, 0.462, 0.24), 0.02, 0.1)
    b.segment(tibia, "gunmetal", P(leg, 0.442, 0.06), P(leg, 0.44, -0.0), 0.06, 0.05, taper=(0.4, 0.4))

objs = b.build("P_")
arm = B.armature("player", bones)
B.parent_parts(arm, objs)

SKIP = ("aim", "muzzle")

B.clip(arm, "idle", 61, B.keys(
    {
        "body": B.cycle(61, [W(0, 0, 0), W(0, 0, -0.012)], "loc"),
        "head": B.cycle(61, [(0, 0, 0), (-3, 10, 3), (0, 0, 0), (-2, -9, -3)]),
        "antenna.L": B.cycle(61, [(0, 0, 0), (8, 0, 5), (0, 0, 0), (-6, 0, -3)]),
        "antenna.R": B.cycle(61, [(0, 0, 0), (-6, 0, -4), (0, 0, 0), (7, 0, 4)]),
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (31, 0, 0, 4 if i % 2 else -3), (61, 0, 0, 0)]) for i, leg in enumerate(LEGS)),
), loop=True, skip=SKIP)

# Trot: diagonal pairs (FL+BR, FR+BL) alternate. Each pair plants at frame 1 or 11.
A = [(1, 16, 0, 0), (6, 0, 0, 0), (11, -16, 0, 0), (16, 0, -16, 20), (21, 16, 0, 0)]
Bp = [(1, -16, 0, 0), (6, 0, -16, 20), (11, 16, 0, 0), (16, 0, 0, 0), (21, -16, 0, 0)]
B.clip(arm, "walk", 21, B.keys(
    {
        "body": B.merge(
            B.cycle(21, [W(0, 0, 0), W(0, 0, 0.012), W(0, 0, 0), W(0, 0, 0.012)], "loc"),
            B.cycle(21, [(4, 0, 0), (4, 0, 3), (4, 0, 0), (4, 0, -3)]),
        ),
        "head": B.cycle(21, [(-2, 0, 0), (-3, 3, -2), (-2, 0, 0), (-3, -3, 2)]),
        "antenna.L": B.cycle(21, [(-10, 0, 0), (8, 0, 4), (-10, 0, 0), (8, 0, -4)]),
        "antenna.R": B.cycle(21, [(-10, 0, 0), (8, 0, -4), (-10, 0, 0), (8, 0, 4)]),
    },
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True, skip=SKIP)

B.clip(arm, "fire", 10, B.keys(
    {
        "blaster": [(1, {}), (2, {"loc": W(0, 0.05, 0), "rot": (-10, 0, 0)}), (5, {"loc": W(0, 0.015, 0), "rot": (-3, 0, 0)}), (10, {})],
        "body": [(1, {}), (2, {"loc": W(0, 0.02, 0), "rot": (-4, 0, 0)}), (10, {})],
        "head": [(1, {}), (3, {"rot": (-6, 0, 0)}), (10, {})],
        "antenna.L": [(1, {}), (3, {"rot": (-15, 0, 0)}), (6, {"rot": (8, 0, 0)}), (10, {})],
        "antenna.R": [(1, {}), (3, {"rot": (-15, 0, 0)}), (6, {"rot": (8, 0, 0)}), (10, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 0, 0, 6 if leg[0] == "F" else -4), (10, 0, 0, 0)]) for leg in LEGS),
), skip=SKIP)

B.clip(arm, "hit", 11, B.keys(
    {
        "body": [(1, {}), (3, {"loc": W(0, 0.04, -0.015), "rot": (-10, 0, 8)}), (7, {"rot": (3, 0, -2)}), (11, {})],
        "head": [(1, {}), (3, {"rot": (-14, 0, 12)}), (7, {"rot": (4, 0, -4)}), (11, {})],
        "antenna.L": [(1, {}), (3, {"rot": (25, 0, -15)}), (6, {"rot": (-12, 0, 8)}), (11, {})],
        "antenna.R": [(1, {}), (3, {"rot": (25, 0, 15)}), (6, {"rot": (-12, 0, -8)}), (11, {})],
        "blaster": [(1, {}), (3, {"rot": (-15, 0, 0)}), (11, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 0, 4, -12), (11, 0, 0, 0)]) for leg in LEGS),
), skip=SKIP)

# Tuned so the splayed blade tips rest on the floor in the held last frame (checked below).
DEATH_HIP = 6
DEATH_FEMUR = {"F": 12.5, "B": 9}
DEATH_TIBIA = {"F": -42, "B": -38}
B.clip(arm, "death", 16, B.keys(
    {
        "body": [(1, {}), (4, {"loc": W(0, 0, 0.04)}), (16, {"loc": W(0, 0, -0.17), "rot": (8, 0, 10)})],
        "head": [(1, {}), (4, {"rot": (-15, 0, 0)}), (16, {"rot": (25, 15, 20), "loc": W(0, 0, -0.02)})],
        "antenna.L": [(1, {}), (5, {"rot": (-35, 0, 0)}), (16, {"rot": (60, 0, 30)})],
        "antenna.R": [(1, {}), (5, {"rot": (-35, 0, 0)}), (16, {"rot": (55, 0, -35)})],
        "blaster": [(1, {}), (16, {"rot": (25, 0, 0)})],
    },
    *({
        f"hip.{leg}": [(1, {}), (16, {"rot": (DEATH_HIP, 0, 0)})],
        f"femur.{leg}": [(1, {}), (4, {"rot": (-8, 0, 0)}), (16, {"rot": (DEATH_FEMUR[leg[0]], 0, 0)})],
        f"tibia.{leg}": [(1, {}), (16, {"rot": (DEATH_TIBIA[leg[0]], 0, 0)})],
    } for leg in LEGS),
), skip=SKIP)

B.check_floor(arm)
B.save_and_export("player", client_nodes=SKIP)
