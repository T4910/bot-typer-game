"""Titan enemy: a huge armoured dome on four legs. Four pincers ride inside its shell and a gunner's
turret rides on top.

Run: blender -b --python assets/src/build_enemy_titan.py
Out: apps/client/public/models/review/enemy_titan.glb

Client nodes (never keyed): `aim`, `eye`, `muzzle`, as on enemy_gun. `head` is the label anchor.
`bay.1` to `bay.4` (pincers) and `bay.5` (gunner) hold the passengers.
Clips: idle, walk, attack, fire, hit, death, open. `attack` slams at t = 0.8 s, `fire` shoots at
t = 1.0 s and only moves the hull and gun, so play it over `walk`. `open` follows `death`: the shell bursts at t = 0.9 s. Faces +Z in three.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

B.reset()

sp = B.Spider({
    "FL": B.leg_dir(45, 1),
    "FR": B.leg_dir(45, -1),
    "BL": B.leg_dir(135, 1),
    "BR": B.leg_dir(135, -1),
})
P = sp.P
HIP, KNEE, FOOT = (0.72, 1.12), (1.2, 1.72), (1.74, 0.0)  # (r, z) along each leg
FOOT_RADIUS = 0.24
SIZE = 1.08
b = B.Builder()


def stamp(bone, build, at, heading=0.0, lean=0.0):
    """Adds a small model built around the origin, leaned back by `lean`, turned `heading` and moved to `at`."""
    part = B.Builder()
    build(part)
    m = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(heading), 4, "Z") @ Matrix.Rotation(math.radians(lean), 4, "X")
    for bm, color in part.parts["x"]:
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        b._add(bone, bm, color)


def tucked_pincer(p):
    p.cyl("x", "gunmetal", 0.17, 0.1, (0, 0, 0.05), segments=8, radius2=0.215)
    p.dome("x", "rust", 0.205, 0.23, (0, 0, 0.1))
    p.cyl("x", "ink", 0.062, 0.03, (0, -0.19, 0.17), rot=(90, 0, 0), segments=8)
    p.cyl("x", "red", 0.045, 0.03, (0, -0.2, 0.17), rot=(90, 0, 0), segments=8)
    for s in (1, -1):
        p.cyl("x", "red", 0.024, 0.03, (s * 0.095, -0.175, 0.135), rot=(90, 0, 0), segments=6)
        p.segment("x", "rust", (s * 0.2, 0.02, 0.2), (s * 0.24, -0.14, 0.02), 0.08, 0.07)
        p.segment("x", "steel", (s * 0.23, -0.12, 0.06), (s * 0.13, -0.25, 0.04), 0.06, 0.06, taper=(0.4, 0.5))


def eyes(p):
    p.box("x", "ink", (0.62, 0.1, 0.27), bevel=0.03)
    p.cyl("x", "red", 0.09, 0.06, (0, -0.04, 0), rot=(90, 0, 0), segments=8)
    for s in (1, -1):
        p.cyl("x", "red", 0.048, 0.06, (s * 0.19, -0.04, -0.03), rot=(90, 0, 0), segments=6)


def shell(bone, color, inner_color, radius, height, z, middle, half, thick, segments=4, rings=3):
    """A slice of a dome, `half` degrees to each side of `middle` (0 = front), with a lining."""
    def point(k, i, inset):
        phi = math.radians(78) * k / rings
        a = math.radians(middle - half + 2 * half * i / segments)
        r = (radius - inset) * math.cos(phi)
        return (r * math.sin(a), -r * math.cos(a), z + (height - inset) * math.sin(phi))

    outer, inner = bmesh.new(), bmesh.new()
    grids = [[[bm.verts.new(point(k, i, inset)) for i in range(segments + 1)] for k in range(rings + 1)]
             for bm, inset in ((outer, 0), (outer, thick), (inner, thick + 0.004))]
    (out, rim, lining) = grids
    for k in range(rings):
        for i in range(segments):
            outer.faces.new((out[k][i], out[k][i + 1], out[k + 1][i + 1], out[k + 1][i]))
            inner.faces.new((lining[k + 1][i], lining[k + 1][i + 1], lining[k][i + 1], lining[k][i]))
        for i, flip in ((0, False), (segments, True)):
            f = (out[k][i], out[k + 1][i], rim[k + 1][i], rim[k][i])
            outer.faces.new(f[::-1] if flip else f)
    for k, flip in ((0, True), (rings, False)):
        for i in range(segments):
            f = (out[k][i], out[k][i + 1], rim[k][i + 1], rim[k][i])
            outer.faces.new(f[::-1] if flip else f)
    b._add(bone, outer, color)
    b._add(bone, inner, inner_color)


def spot(angle, r, z):
    a = math.radians(angle)
    return (r * math.sin(a), -r * math.cos(a), z)


bones = [
    B.bone("root", (0, 0, 0), None),
    B.bone("recoil", (0, 0, 1.1), "root"),
    B.bone("body", (0, 0, 1.1), "recoil"),
] + sp.bones([("hip", "root", *HIP), ("tibia", "hip", *KNEE)])

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.55, 1.0), P(leg, 1.2, 1.7), 0.26, 0.24, bevel=0.03)
    b.segment(hip, "ink", P(leg, 1.2, 1.7, -0.21), P(leg, 1.2, 1.7, 0.21), 0.24, 0.24, bevel=0.03)
    b.segment(tibia, "steel", P(leg, 1.2, 1.7), P(leg, 1.72, 0.1), 0.2, 0.18)
    b.segment(tibia, "crimson", P(leg, 1.21, 1.92), P(leg, 1.6, 0.62), 0.42, 0.24, taper=(0.7, 0.8), bevel=0.04)
    b.segment(tibia, "ink", P(leg, 1.6, 0.66), P(leg, 1.68, 0.36), 0.32, 0.22, bevel=0.02)
    b.cyl(tibia, "gunmetal", 0.24, 0.12, P(leg, 1.74, 0.06), segments=8, radius2=0.17)

GUN_Z = 2.51
RIM = 1.34
b.cyl("body", "gunmetal", 0.5, 0.36, (0, 0, 1.02), segments=8, radius2=0.95)
b.cyl("body", "red_dim", 0.3, 0.03, (0, 0, 0.835), segments=8)
b.cyl("body", "ink", 1.02, 0.12, (0, 0, 1.26), segments=16)
b.cyl("body", "steel", 0.86, 0.02, (0, 0, 1.33), segments=16)
b.cyl("body", "gunmetal", 0.16, 0.95, (0, 0, 1.8), segments=8, radius2=0.12)
for i, angle in enumerate((0, 90, 180, 270), 1):
    petal = f"petal.{i}"
    bones += [B.bone(petal, spot(angle, 0.97, RIM), "body", spot(angle, 1, 0)),
              B.bone(f"bay.{i}", spot(angle, 0.52, RIM), "body")]
    shell(petal, "crimson", "red_dark", 1.0, 0.98, RIM, angle, 43, 0.07)
    stamp(petal, eyes, spot(angle, 0.93, RIM + 0.34), angle, lean=-22)
    stamp(f"bay.{i}", tucked_pincer, spot(angle, 0.52, RIM), angle)
bones += [
    B.bone("head", (0, 0, 2.3), "body"),
    B.bone("bay.5", (0, 0, 2.27), "body"),
    B.bone("aim", (0, 0, GUN_Z), "bay.5"),
    B.bone("eye", (0, -0.18, GUN_Z - 0.0125), "aim"),
    B.bone("gun", (0, 0, GUN_Z + 0.125), "aim"),
    B.bone("muzzle", (0, -0.58, GUN_Z + 0.125), "gun"),
]
b.cyl("head", "ink", 0.27, 0.08, (0, 0, 2.29), segments=8, radius2=0.2)
b.cyl("bay.5", "gunmetal", 0.125, 0.125, (0, 0, 2.38), segments=8)
b.box("aim", "olive", (0.3, 0.325, 0.15), (0, 0, GUN_Z), bevel=0.019)
b.box("aim", "ink", (0.2, 0.025, 0.11), (0, -0.162, GUN_Z - 0.0125))
b.box("aim", "red", (0.15, 0.015, 0.044), (0, -0.177, GUN_Z - 0.0125))
b.box("gun", "gunmetal", (0.14, 0.275, 0.1), (0, 0.06, GUN_Z + 0.125), bevel=0.015)
b.cyl("gun", "steel", 0.04, 0.4, (0, -0.26, GUN_Z + 0.125), rot=(90, 0, 0), segments=6)
b.cyl("gun", "ink", 0.056, 0.09, (0, -0.5, GUN_Z + 0.125), rot=(90, 0, 0), segments=6)
b.cyl("gun", "red", 0.035, 0.015, (0, -0.547, GUN_Z + 0.125), rot=(90, 0, 0), segments=6)

objs = b.build("P_")
arm = B.armature("enemy_titan", bones)
B.parent_parts(arm, objs)
arm.scale = (SIZE,) * 3


def planted(frame, drop, slide=0.0):
    """Leg pose that keeps the foot on the ground while `root` sinks by `drop` (two-link IK)."""
    thigh, shin = math.dist(HIP, KNEE), math.dist(KNEE, FOOT)

    def solve(foot_r, foot_z):
        dr, dz = foot_r - HIP[0], foot_z - HIP[1]
        d = math.hypot(dr, dz)
        hip = math.atan2(dz, dr) + math.acos((thigh**2 + d**2 - shin**2) / (2 * thigh * d))
        knee = (HIP[0] + thigh * math.cos(hip), HIP[1] + thigh * math.sin(hip))
        return hip, math.atan2(foot_z - knee[1], foot_r - knee[0])

    (hip0, shin0), (hip1, shin1) = solve(*FOOT), solve(FOOT[0] + slide, FOOT[1] + drop)
    # The foot tips with its shin, so lift it until its edge clears the ground.
    hip1, shin1 = solve(FOOT[0] + slide, FOOT[1] + drop + FOOT_RADIUS * abs(math.sin(shin1 - shin0)))
    lift = math.degrees(hip0 - hip1)
    return frame, 0, lift, math.degrees(shin0 - shin1) - lift


SKIP = ("aim", "eye", "muzzle")
FALL = 0.8


def sink(poses):
    """Keys the hull's height on every frame, with the feet planted. poses: [(frame, drop, ease)],
    where `ease` > 1 speeds up into the pose and < 1 slows down into it."""
    drops = [(1, poses[0][1])]
    for (f0, d0, _), (f1, d1, ease) in zip(poses, poses[1:]):
        drops += [(f, d0 + (d1 - d0) * ((f - f0) / (f1 - f0)) ** ease) for f in range(f0 + 1, f1 + 1)]
    return B.keys(
        {"root": [(f, {"loc": W(0, 0, -d)}) for f, d in drops]},
        *(sp.keys(leg, [planted(f, d, 0.35 * max(0, d) / FALL) for f, d in drops]) for leg in sp.dirs),
    )


B.clip(arm, "idle", 91, {"body": B.cycle(91, [W(0, 0, 0), W(0, 0, -0.03)], "loc")}, loop=True, skip=SKIP)

A = [(1, 10, 0, 0), (13, 0, 0, 0), (25, -10, 0, 0), (37, 0, -14, 8), (49, 10, 0, 0)]
Bp = [(1, -10, 0, 0), (13, 0, -14, 8), (25, 10, 0, 0), (37, 0, 0, 0), (49, -10, 0, 0)]
B.clip(arm, "walk", 49, B.keys(
    {"body": B.merge(
        B.cycle(49, [W(0, 0, -0.03), W(0, 0, 0.03), W(0, 0, -0.03), W(0, 0, 0.03)], "loc"),
        B.cycle(49, [(2, 0, 0), (2, 0, 4), (2, 0, 0), (2, 0, -4)]),
    )},
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True, skip=SKIP)

# Rises high on its legs, hangs there, then drops its whole body on the ground.
B.clip(arm, "attack", 55, B.keys(
    sink([(1, 0, 1), (14, -0.42, 0.5), (20, -0.46, 1), (25, FALL, 2), (33, FALL, 1), (55, 0, 0.8)]),
    {"body": [(1, {}), (14, {"rot": (-5, 0, 0)}), (20, {"rot": (-6, 0, 0)}), (25, {}), (55, {})]},
), skip=SKIP)

B.clip(arm, "fire", 43, {
    "gun": [(1, {}), (8, {"loc": W(0, 0.03, 0)}), (31, {"loc": W(0, 0.03, 0)}), (33, {"loc": W(0, 0.16, 0)}), (43, {})],
    "recoil": [(1, {}), (31, {}), (33, {"loc": W(0, 0.09, 0.01), "rot": (-3.5, 0, 0)}), (38, {"loc": W(0, 0.02, 0), "rot": (-0.5, 0, 0)}), (43, {})],
}, skip=SKIP)

B.clip(arm, "hit", 11, B.keys(
    sink([(1, 0, 1), (3, 0.06, 1), (11, 0, 1)]),
    {"body": [(1, {}), (3, {"rot": (-4, 0, -3)}), (7, {"rot": (1.5, 0, 1)}), (11, {})]},
), skip=SKIP)

B.clip(arm, "death", 16, B.keys(
    sink([(1, 0, 1), (9, FALL, 2), (11, FALL - 0.07, 1), (13, FALL, 1), (16, FALL, 1)]),
), skip=SKIP)

# Lies still, rattles twice as the passengers push from inside, then bursts open.
BURST = 28
RATTLE = [(1, {}), (12, {}), (13, {"rot": (0, 0, 1.5)}), (14, {"rot": (0, 0, -1.5)}), (15, {}), (20, {}),
          (21, {"rot": (0, 0, 2)}), (22, {"rot": (0, 0, -2)}), (23, {"rot": (0, 0, 1.5)}), (24, {}), (38, {})]
B.clip(arm, "open", 38, B.keys(
    sink([(1, FALL, 1), (38, FALL, 1)]),
    {"body": RATTLE},
    {f"petal.{i}": [
        (1, {}), (12 + i % 2, {}), (14, {"rot": (5, 0, 0)}), (16, {}), (20, {}), (22, {"rot": (9, 0, 0)}), (24, {"rot": (3, 0, 0)}),
        (BURST, {"rot": (3, 0, 0)}), (33, {"rot": (112, 0, 0)}), (35, {"rot": (102, 0, 0)}), (38, {"rot": (106, 0, 0)}),
    ] for i in range(1, 5)},
), skip=SKIP)

B.check_floor(arm, tol=0.03)
B.export_glb(os.path.join(B.MODELS_OUT, "review", "enemy_titan.glb"), SKIP, {"fire": ("gun", "recoil")})
print(f"[botlib] tris={B.tri_count()}")
