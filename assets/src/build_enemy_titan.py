"""Titan candidates: a walker three tiles wide that carries four pincers and a gunner.

Run: blender -b --python assets/src/build_enemy_titan.py -- dome|hauler
Out: apps/client/public/models/review/enemy_titan_<look>.glb

`bay.1` to `bay.4` (pincers) and `bay.5` (gunner) hold the passengers: when `death` ends, hide them
and spawn the real enemies at their world positions. `head` is the label anchor.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import botlib as B  # noqa: E402
from botlib import W  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

LOOK = sys.argv[-1]
DOME = LOOK == "dome"
PLATE = "crimson" if DOME else "hazard"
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
b = B.Builder()


def stamp(bone, build, at, heading=0.0, scale=1.0):
    """Adds a small model built around the origin, turned `heading` degrees and moved to `at`."""
    part = B.Builder()
    build(part)
    m = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(heading), 4, "Z") @ Matrix.Scale(scale, 4)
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


def turret(p):
    p.cyl("x", "gunmetal", 0.1, 0.1, (0, 0, 0.05), segments=8)
    p.box("x", "olive", (0.24, 0.26, 0.12), (0, 0, 0.15), bevel=0.015)
    p.box("x", "ink", (0.16, 0.02, 0.09), (0, -0.13, 0.14))
    p.box("x", "red", (0.12, 0.012, 0.035), (0, -0.142, 0.14))
    p.box("x", "gunmetal", (0.11, 0.22, 0.08), (0, 0.05, 0.25), bevel=0.012)
    p.cyl("x", "steel", 0.032, 0.32, (0, -0.21, 0.25), rot=(90, 0, 0), segments=6)
    p.cyl("x", "ink", 0.045, 0.07, (0, -0.4, 0.25), rot=(90, 0, 0), segments=6)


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
    B.bone("body", (0, 0, 1.1), "root"),
] + sp.bones([("hip", "root", *HIP), ("tibia", "hip", *KNEE)])

for leg in sp.dirs:
    hip, tibia = f"hip.{leg}", f"tibia.{leg}"
    b.segment(hip, "gunmetal", P(leg, 0.55, 1.0), P(leg, 1.2, 1.7), 0.26, 0.24, bevel=0.03)
    b.segment(hip, "ink", P(leg, 1.2, 1.7, -0.21), P(leg, 1.2, 1.7, 0.21), 0.24, 0.24, bevel=0.03)
    b.segment(tibia, "steel", P(leg, 1.2, 1.7), P(leg, 1.72, 0.1), 0.2, 0.18)
    b.segment(tibia, PLATE, P(leg, 1.21, 1.92), P(leg, 1.6, 0.62), 0.42, 0.24, taper=(0.7, 0.8), bevel=0.04)
    b.segment(tibia, "ink", P(leg, 1.6, 0.66), P(leg, 1.68, 0.36), 0.32, 0.22, bevel=0.02)
    b.cyl(tibia, "gunmetal", 0.24, 0.12, P(leg, 1.74, 0.06), segments=8, radius2=0.17)

opening = {}
if DOME:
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
        brow = lambda p: (
            p.box("x", "ink", (0.62, 0.1, 0.27), (0, 0, 0), bevel=0.03),
            p.cyl("x", "red", 0.09, 0.06, (0, -0.04, 0), rot=(90, 0, 0), segments=8),
            *(p.cyl("x", "red", 0.048, 0.06, (s * 0.19, -0.04, -0.03), rot=(90, 0, 0), segments=6) for s in (1, -1)),
        )
        tilt = B.Builder()
        brow(tilt)
        m = Matrix.Rotation(math.radians(angle), 4, "Z") @ Matrix.Translation((0, -0.93, RIM + 0.34)) @ Matrix.Rotation(math.radians(-22), 4, "X")
        for bm, color in tilt.parts["x"]:
            bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
            b._add(petal, bm, color)
        stamp(f"bay.{i}", tucked_pincer, spot(angle, 0.52, RIM), angle)
        opening[petal] = [(1, {}), (8, {}), (14, {"rot": (112, 0, 0)}), (16, {"rot": (102, 0, 0)}), (18, {"rot": (106, 0, 0)})]
    bones += [B.bone("bay.5", (0, 0, 2.27), "body"), B.bone("head", (0, 0, 2.3), "body")]
    b.cyl("head", "ink", 0.27, 0.08, (0, 0, 2.29), segments=8, radius2=0.2)
    stamp("bay.5", turret, (0, 0, 2.32), scale=1.25)
else:
    DECK = 1.3
    b.box("body", "gunmetal", (0.95, 1.5, 0.36), (0, 0.05, 1.06), bevel=0.08)
    b.box("body", "ink", (1.7, 1.55, 0.1), (0, 0.12, 1.25), bevel=0.03)
    b.box("body", "red_dim", (0.5, 0.7, 0.03), (0, 0.05, 0.875))
    for s in (1, -1):
        for i in range(4):
            b.box("body", "hazard" if i % 2 else "ink", (0.05, 0.385, 0.11), (s * 0.86, -0.46 + 0.385 * i, 1.25))
    b.box("body", "hazard", (0.86, 0.5, 0.46), (0, -0.86, 1.2), bevel=0.07)
    b.box("body", "ink", (0.66, 0.06, 0.26), (0, -1.1, 1.23), bevel=0.02)
    b.cyl("body", "red", 0.1, 0.08, (0, -1.13, 1.23), rot=(90, 0, 0), segments=8)
    for s in (1, -1):
        b.cyl("body", "red", 0.05, 0.08, (s * 0.22, -1.12, 1.23), rot=(90, 0, 0), segments=6)
        b.segment("body", "steel", (s * 0.3, -1.05, 1.0), (s * 0.2, -1.25, 0.88), 0.14, 0.08)
    for i, (x, y) in enumerate(((0.45, -0.2), (-0.45, -0.2), (0.45, 0.55), (-0.45, 0.55)), 1):
        cage, bay, side = f"cage.{i}", f"bay.{i}", 1 if x > 0 else -1
        bones += [B.bone(cage, (x, y, DECK), "body"), B.bone(bay, (x, y, DECK + 0.04), cage)]
        b.box(cage, "steel", (0.7, 0.66, 0.06), (x, y, DECK + 0.03), bevel=0.01)
        for cx in (1, -1):
            for cy in (1, -1):
                b.box(cage, "hazard", (0.06, 0.06, 0.5), (x + cx * 0.32, y + cy * 0.3, DECK + 0.3))
            b.box(cage, "hazard", (0.06, 0.66, 0.06), (x + cx * 0.32, y, DECK + 0.56))
            b.box(cage, "hazard", (0.7, 0.06, 0.06), (x, y + cx * 0.3, DECK + 0.56))
        stamp(bay, tucked_pincer, (x, y, DECK + 0.06), side * 90)
        opening[cage] = [
            (1, {}), (6, {}),
            (10, {"loc": W(side * 0.55, 0, 0.35), "rot": (0, 0, -side * 20)}),
            (15, {"loc": W(side * 1.05, 0, -0.44), "rot": (0, 0, 0)}),
            (18, {"loc": W(side * 1.05, 0, -0.44)}),
        ]
    bones += [B.bone("bay.5", (0, 0.18, 2.2), "body"), B.bone("head", (0, 0.18, 2.0), "body")]
    b.segment("head", "gunmetal", (0, 0.18, 1.28), (0, 0.18, 2.14), 0.14, 0.14, taper=(0.8, 0.8))
    b.cyl("head", "ink", 0.18, 0.08, (0, 0.18, 2.16), segments=8, radius2=0.24)
    stamp("bay.5", turret, (0, 0.18, 2.2), scale=1.25)

objs = b.build("P_")
arm = B.armature("enemy_titan", bones)
B.parent_parts(arm, objs)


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


B.clip(arm, "idle", 91, {
    "body": B.cycle(91, [W(0, 0, 0), W(0, 0, -0.03)], "loc"),
    "bay.5": B.cycle(91, [(0, 0, 0), (0, 35, 0), (0, 0, 0), (0, -35, 0)]),
}, loop=True)

A = [(1, 10, 0, 0), (13, 0, 0, 0), (25, -10, 0, 0), (37, 0, -14, 8), (49, 10, 0, 0)]
Bp = [(1, -10, 0, 0), (13, 0, -14, 8), (25, 10, 0, 0), (37, 0, 0, 0), (49, -10, 0, 0)]
B.clip(arm, "walk", 49, B.keys(
    {"body": B.merge(
        B.cycle(49, [W(0, 0, -0.03), W(0, 0, 0.03), W(0, 0, -0.03), W(0, 0, 0.03)], "loc"),
        B.cycle(49, [(2, 0, 0), (2, 0, 4), (2, 0, 0), (2, 0, -4)]),
    )},
    sp.keys("FL", A), sp.keys("BR", A), sp.keys("FR", Bp), sp.keys("BL", Bp),
), loop=True)

# The hull slams down between its legs, then breaks open.
FALL = 0.8
steps = [(1, 0), (4, 0.2), (5, 0.42), (6, 0.66), (7, FALL), (18, FALL)]
B.clip(arm, "death", 18, B.keys(
    {"root": [(f, {"loc": W(0, 0, -d)}) for f, d in steps], **opening},
    *(sp.keys(leg, [planted(f, d, 0.35 * d / FALL) for f, d in steps]) for leg in sp.dirs),
))

B.check_floor(arm, tol=0.03)
B.export_glb(os.path.join(B.MODELS_OUT, "review", f"enemy_titan_{LOOK}.glb"))
print(f"[botlib] tris={B.tri_count()}")
