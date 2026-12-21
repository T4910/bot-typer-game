"""Gun enemy: a tall four-legged walker. Its ball body hangs between high-kneed plank legs, and a
turret on top carries a red screen-eye (the aim laser's origin) and a long barrel.

Run: blender -b --python assets/src/build_enemy_gun.py
Out: assets/enemy_gun.blend, apps/client/public/models/enemy_gun.glb

Client nodes (never keyed): `aim` (turret pivot, same convention as the player's), `eye` (laser
origin), `muzzle` (bolt origin, +Z = heading). `head` is the label anchor.
Clips: idle, walk, fire, hit, death. `fire` braces for 1 s and shoots at t = 1.0 s. Faces +Z in three.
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
GUN_Z = 0.86
HIP, KNEE, FOOT = (0.12, 0.52), (0.37, 0.9), (0.445, 0.0)  # (r, z) along each leg
bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("body", (0, 0, 0.5), "root"),
    B.bone("head", (0, 0, 0.66), "body"),
    B.bone("aim", (0, 0, 0.76), "head"),
    B.bone("eye", (0, -0.14, 0.75), "aim"),
    B.bone("gun", (0, 0.02, GUN_Z), "aim"),
    B.bone("muzzle", (0, -0.47, GUN_Z), "gun"),
] + sp.bones([("hip", "root", *HIP), ("femur", "hip", 0.2, 0.55), ("tibia", "femur", *KNEE)])

b = B.Builder()

b.ico("body", "olive", 0.17, (0, 0, 0.5))
b.cyl("body", "gunmetal", 0.15, 0.05, (0, 0, 0.52), segments=8)
b.cyl("body", "red_dim", 0.05, 0.03, (0, 0, 0.335), segments=6)

b.cyl("head", "gunmetal", 0.1, 0.07, (0, 0, 0.67), segments=8)

b.box("aim", "olive", (0.24, 0.26, 0.12), (0, 0, 0.76), bevel=0.015)
b.box("aim", "ink", (0.16, 0.02, 0.09), (0, -0.13, 0.75))
b.box("aim", "red", (0.12, 0.012, 0.035), (0, -0.142, 0.75))
for x in (-0.13, 0.13):
    b.box("aim", "gunmetal", (0.03, 0.14, 0.08), (x, 0.02, 0.76), bevel=0.006)

b.box("gun", "gunmetal", (0.11, 0.22, 0.08), (0, 0.05, GUN_Z), bevel=0.012)
b.cyl("gun", "steel", 0.032, 0.32, (0, -0.21, GUN_Z), rot=(90, 0, 0), segments=6)
b.cyl("gun", "ink", 0.045, 0.07, (0, -0.4, GUN_Z), rot=(90, 0, 0), segments=6)
b.cyl("gun", "red", 0.028, 0.012, (0, -0.437, GUN_Z), rot=(90, 0, 0), segments=6)
b.box("gun", "ink", (0.07, 0.06, 0.04), (0, 0.16, GUN_Z + 0.02))

for leg in sp.dirs:
    hip, femur, tibia = f"hip.{leg}", f"femur.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.1, 0.52), P(leg, 0.22, 0.56), 0.07, 0.06, bevel=0.008)
    b.segment(femur, "steel", P(leg, 0.19, 0.55), P(leg, 0.38, 0.91), 0.065, 0.055, bevel=0.008)
    b.segment(femur, "ink", P(leg, 0.37, 0.9, -0.045), P(leg, 0.37, 0.9, 0.045), 0.07, 0.07)
    b.segment(tibia, "olive", P(leg, 0.36, 0.96), P(leg, 0.44, 0.1), 0.11, 0.065, taper=(0.75, 0.8), bevel=0.01)
    b.segment(tibia, "ink", P(leg, 0.375, 0.8), P(leg, 0.43, 0.2), 0.115, 0.02)
    b.segment(tibia, "gunmetal", P(leg, 0.44, 0.12), P(leg, 0.445, 0.03), 0.05, 0.045)
    b.cyl(tibia, "gunmetal", 0.075, 0.03, P(leg, 0.445, 0.015), segments=6)

objs = b.build("P_")
arm = B.armature("enemy_gun", bones)
B.parent_parts(arm, objs)
SKIP = ("aim", "eye", "muzzle")


def planted(frame, drop):
    """Leg pose that keeps the foot in place while `root` sinks by `drop` (two-link IK)."""
    thigh, shin = math.dist(HIP, KNEE), math.dist(KNEE, FOOT)

    def solve(foot_z):
        dr, dz = FOOT[0] - HIP[0], foot_z - HIP[1]
        d = math.hypot(dr, dz)
        hip = math.atan2(dz, dr) + math.acos((thigh**2 + d**2 - shin**2) / (2 * thigh * d))
        knee = (HIP[0] + thigh * math.cos(hip), HIP[1] + thigh * math.sin(hip))
        return hip, math.atan2(foot_z - knee[1], FOOT[0] - knee[0])

    (hip0, shin0), (hip1, shin1) = solve(FOOT[1]), solve(FOOT[1] + drop)
    lift = math.degrees(hip0 - hip1)
    return frame, 0, lift, math.degrees(shin0 - shin1) - lift

B.clip(arm, "idle", 61, B.keys(
    {
        "body": B.cycle(61, [W(0, 0, 0), W(0, 0, -0.012)], "loc"),
        "head": B.cycle(61, [(0, 0, 0), (0, 12, 0), (0, 0, 0), (0, -12, 0)]),
        "gun": B.cycle(61, [(0, 0, 0), (-3, 0, 0)]),
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (31, 0, 0, 2 if i % 2 else -2), (61, 0, 0, 0)]) for i, leg in enumerate(sp.dirs)),
), loop=True, skip=SKIP)

# Heavy diagonal trot over 24 frames (0.8 s).
A = [(1, 12, 0, 0), (7, 0, 0, 0), (13, -12, 0, 0), (19, 0, -12, 14), (25, 12, 0, 0)]
Bp = [(1, -12, 0, 0), (7, 0, -12, 14), (13, 12, 0, 0), (19, 0, 0, 0), (25, -12, 0, 0)]
B.clip(arm, "walk", 25, B.keys(
    {
        "body": B.merge(
            B.cycle(25, [W(0, 0, 0), W(0, 0, -0.02), W(0, 0, 0), W(0, 0, -0.02)], "loc"),
            B.cycle(25, [(2, 0, 3), (2, 0, 0), (2, 0, -3), (2, 0, 0)]),
        ),
        "head": B.cycle(25, [(0, 0, -2), (0, 3, 0), (0, 0, 2), (0, -3, 0)]),
    },
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True, skip=SKIP)

# Crouch on planted feet while the laser telegraphs. The turret stays level through the shot on
# frame 31 so the bolt follows the laser; recoil starts after it.
BRACE = W(0, 0, -0.045)
SHAKE = [(f, {"loc": W(0, 0.02 + (0.004 if f % 4 else -0.004), 0)}) for f in range(10, 30, 2)]
B.clip(arm, "fire", 43, B.keys(
    {
        "root": [(1, {}), (8, {"loc": BRACE}), (34, {"loc": BRACE}), (43, {})],
        "body": [(1, {}), (31, {}), (33, {"loc": W(0, 0.035, 0), "rot": (-6, 0, 0)}), (43, {})],
        "head": [(1, {}), (31, {}), (33, {"rot": (-6, 0, 0)}), (43, {})],
        "gun": [(1, {}), (8, {"loc": W(0, 0.02, 0)}), *SHAKE, (31, {"loc": W(0, 0.02, 0)}),
                (33, {"loc": W(0, 0.09, 0.01), "rot": (-14, 0, 0)}), (37, {"loc": W(0, 0.02, 0), "rot": (-3, 0, 0)}), (43, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), planted(8, 0.045), planted(34, 0.045), (43, 0, 0, 0)]) for leg in sp.dirs),
), skip=SKIP)

B.clip(arm, "hit", 11, B.keys(
    {
        "body": [(1, {}), (3, {"loc": W(0, 0.04, -0.02), "rot": (-9, 0, -8)}), (7, {"rot": (3, 0, 2)}), (11, {})],
        "head": [(1, {}), (3, {"rot": (-10, -8, 8)}), (7, {"rot": (3, 3, -3)}), (11, {})],
        "gun": [(1, {}), (3, {"rot": (-12, 0, 0)}), (11, {})],
    },
    *(sp.keys(leg, [(1, 0, 0, 0), (3, 0, 3, -8), (11, 0, 0, 0)]) for leg in sp.dirs),
), skip=SKIP)

# The whole walker sinks while its knees buckle outward, ending splayed flat with the ball on the
# ground; tuned against the floor check below.
DEATH_HIP = 30
DEATH_TIBIA = -93
B.clip(arm, "death", 18, B.keys(
    {
        "root": [(1, {}), (4, {"loc": W(0, 0, 0.03)}), (18, {"loc": W(0, 0, -0.313)})],
        "body": [(1, {}), (18, {"rot": (-8, 0, 12)})],
        "head": [(1, {}), (4, {"rot": (-8, 15, 0)}), (18, {"loc": W(0, 0, -0.02), "rot": (22, 35, -14)})],
        "gun": [(1, {}), (18, {"rot": (25, 0, 0)})],
    },
    *({
        f"hip.{leg}": [(1, {}), (4, {"rot": (-4, 0, 0)}), (18, {"rot": (DEATH_HIP, 0, 0)})],
        f"tibia.{leg}": [(1, {}), (4, {"rot": (-10, 0, 0)}), (11, {"rot": (DEATH_TIBIA + 24, 0, 0)}), (18, {"rot": (DEATH_TIBIA, 0, 0)})],
    } for leg in sp.dirs),
), skip=SKIP)

B.check_floor(arm)
B.save_and_export("enemy_gun", client_nodes=SKIP)
