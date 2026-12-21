"""City kit: every static environment piece, as named nodes in one .glb sharing one atlas.

Run: blender -b --python assets/src/build_city_kit.py
Out: assets/city_kit.blend (pieces spread out for editing), apps/client/public/models/env/city_kit.glb

Every piece sits at its own origin: footprint centre, base at y = 0. 1 unit = 1 grid cell.
Long pieces run along X; front faces +Z in three. Placement rules are in assets/README.md.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import botlib as B  # noqa: E402

B.reset()
b = B.Builder()

# Triangle budget per piece, by longest matching name prefix (ART_DIRECTION.md).
BUDGET = {"ground_": 120, "slot_": 12, "plinth_": 60, "cover_1": 150, "cover_2": 300, "cover_3": 450, "building_": 600, "portal": 500,
          "prop_": 250, "tower_": 1500}


def face_at(face, hx, hy, u, z, out=0.0):
    """Point on a box wall (half extents hx, hy), u along the wall, pushed `out` from it."""
    return {"S": (u, -hy - out, z), "N": (-u, hy + out, z), "E": (hx + out, u, z), "W": (-hx - out, -u, z)}[face]


# --- Ground: 4x4 patches, flat and walkable at z = 0 ---------------------------------------------
LAYER = 0.008


def quad(piece, color, x, y, w, d, layer=0):
    b.panel(piece, color, "T", (x, y, layer * LAYER), w, d)


def grate(piece, x, y):
    quad(piece, "ink", x, y, 0.8, 0.5, 1)
    for i in range(4):
        quad(piece, "steel", x - 0.3 + i * 0.2, y, 0.09, 0.42, 2)


# Half a road along X: centre line on the back edge (-Z in three), pavement cell on the front (+Z).
for p in ("ground_road", "ground_road_drain"):
    quad(p, "road", 0, 0.5, 4, 3)
    for x in (-1, 1):
        quad(p, "road_line", x, 1.95, 1.1, 0.1, 1)
    quad(p, "stone", 0, -0.94, 4, 0.12, 1)
    quad(p, "pavement_dark", 0, -1.5, 4, 1)
    for x in (-1.5, -0.5, 0.5, 1.5):
        quad(p, "pavement", x, -1.53, 0.95, 0.89, 1)
grate("ground_road_drain", 0.5, -0.5)

# A quarter of a crossroads: its centre is the back-left corner (-X -Z), the pavement corner is +X +Z.
p = "ground_cross"
quad(p, "road", 0, 0, 4, 4)
for i in range(5):
    quad(p, "road_line", 1.5, 1.72 - i * 0.56, 0.8, 0.28, 1)
    quad(p, "road_line", -1.72 + i * 0.56, -1.5, 0.28, 0.8, 1)
quad(p, "pavement", 1.5, -1.5, 1, 1, 1)
quad(p, "stone", 1.5, -1.06, 1, 0.12, 2)
quad(p, "stone", 1.06, -1.56, 0.12, 0.88, 2)

# Pavers line up with grid cells, so distances stay readable.
for piece, dark in (("ground_plaza_a", ((1, 2),)), ("ground_plaza_b", ((0, 0), (3, 2), (2, 3)))):
    quad(piece, "pavement_dark", 0, 0, 4, 4)
    for i in range(4):
        for j in range(4):
            quad(piece, "stone" if (i, j) in dark else "pavement", i - 1.5, j - 1.5, 0.95, 0.95, 1)

p = "ground_grass"
quad(p, "grass", 0, 0, 4, 4)
for x, y, w, d in ((-1.2, 0.9, 1.2, 0.8), (0.9, -1.1, 1.4, 0.9), (1.3, 1.3, 0.7, 0.8)):
    quad(p, "grass_light", x, y, w, d, 1)
for x, y in ((-1.5, -1.2), (0.3, 0.4), (1.6, 0.1), (-0.4, 1.6)):
    b.cyl(p, "leaf", 0.07, 0.14, (x, y, 0.07), segments=4, radius2=0.01)
for x, y in ((-1.3, -0.4), (-0.5, -0.8)):
    quad(p, "pavement", x, y, 0.5, 0.4, 2)

p = "ground_lot"
quad(p, "pavement_dark", 0, 0, 4, 4)
for x in (-1, 1):
    for y in (-1, 1):
        quad(p, "road", x, y, 1.94, 1.94, 1)
for x in (-1.5, 0, 1.5):
    quad(p, "road_line", x, 1.0, 0.08, 1.6, 2)

# Marks a cell that carries a floor word.
quad("slot_marker", "gunmetal", 0, 0, 0.46, 0.46, 4)
quad("slot_marker", "amber", 0, 0, 0.34, 0.34, 5)

# Raised base filling a tower's whole footprint. It stays solid when the tower turns see-through, so it must read as blocked.
for w, d in ((6, 6), (7, 5), (7, 6), (7, 7)):
    p = f"plinth_{w}x{d}"
    b.box(p, "concrete_dark", (w - 0.04, d - 0.04, 0.3), (0, 0, 0.15))
    b.panel(p, "steel", "T", (0, 0, 0.308), w - 0.5, d - 0.5)
    for i in range(1, w):
        b.panel(p, "gunmetal", "T", (i - w / 2, 0, 0.316), 0.12, d - 0.5)


def frustum(bone, color, base, top, height, loc):
    bm = b.box(bone, color, (base[0], base[1], height), loc)
    for v in bm.verts:
        if v.co.z > loc[2]:
            v.co.x = loc[0] + (v.co.x - loc[0]) * top[0] / base[0]
            v.co.y = loc[1] + (v.co.y - loc[1]) * top[1] / base[1]
    return bm


def prism(bone, color, x, t, hy, z0, z1):
    """Upright triangle in the YZ plane, `t` thick along X."""
    bm = b.box(bone, color, (t, hy * 2, z1 - z0), (x, 0, (z0 + z1) / 2))
    for v in bm.verts:
        if v.co.z > (z0 + z1) / 2:
            v.co.y *= 0.02


# --- Cover: blocks robots, bullets and lasers, so every piece fills its cells ------------------
# No rust, terracotta or olive bodies: those are the enemies' colours, and they would blend in.
H = 0.66


def crate(piece, x, color, trim, size=0.94, h=H):
    b.box(piece, color, (size - 0.06, size - 0.06, h - 0.04), (x, 0, h / 2))
    for z in (0.04, h - 0.04):
        b.box(piece, trim, (size, size, 0.08), (x, 0, z))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(piece, trim, (0.09, 0.09, h - 0.1), (x + sx * (size / 2 - 0.045), sy * (size / 2 - 0.045), h / 2))


crate("cover_1_crate", 0, "sand_dark", "concrete_dark")

b.box("cover_1_ac", "concrete", (0.94, 0.94, H), (0, 0, H / 2), bevel=0.03)
b.cyl("cover_1_ac", "gunmetal", 0.36, 0.04, (0, 0, H + 0.01), segments=8)
b.cyl("cover_1_ac", "ink", 0.3, 0.02, (0, 0, H + 0.025), segments=8)
for a in (0, 90):
    b.box("cover_1_ac", "steel", (0.56, 0.07, 0.02), (0, 0, H + 0.035), rot=(0, 0, a + 20))
for face in "SNEW":
    for z in (0.2, 0.32, 0.44):
        b.panel("cover_1_ac", "concrete_dark", face, face_at(face, 0.47, 0.47, 0, z, 0.004), 0.66, 0.06)


def planter(piece, xs, length):
    b.box(piece, "cream", (length, 0.94, 0.36), (0, 0, 0.18), bevel=0.03)
    b.panel(piece, "terracotta_dark", "T", (0, 0, 0.364), length - 0.14, 0.8)
    for i, x in enumerate(xs):
        for dx, dy, r, color in ((-0.14, 0.14, 0.3, "green"), (0.17, -0.15, 0.27, "olive")):
            s = 1 if i % 2 else -1
            b.ico(piece, color, r, (x + dx * s, dy * s, 0.46))


planter("cover_1_planter", (0,), 0.94)
planter("cover_2_planter", (-0.5, 0.45), 1.94)

b.box("cover_2_duct", "steel", (1.94, 0.8, 0.5), (0, 0, 0.33), bevel=0.03)
for x in (-0.94, -0.32, 0.32, 0.94):
    b.box("cover_2_duct", "gunmetal", (0.06, 0.92, 0.62), (x, 0, 0.33))
for x in (-0.6, 0.6):
    b.box("cover_2_duct", "ink", (0.16, 0.7, 0.1), (x, 0, 0.05))
b.cyl("cover_2_duct", "slate_light", 0.2, 0.14, (0.63, 0, 0.62), segments=8)
b.cyl("cover_2_duct", "ink", 0.15, 0.02, (0.63, 0, 0.695), segments=8)

# Concrete barrier with a hazard band.
frustum("cover_2_barrier", "concrete", (1.96, 0.94), (1.9, 0.56), 0.5, (0, 0, 0.35))
b.box("cover_2_barrier", "concrete_dark", (1.96, 0.94, 0.1), (0, 0, 0.05))
for i in range(6):
    b.box("cover_2_barrier", "hazard" if i % 2 else "ink", (1.9 / 6, 0.58, 0.08), (-0.95 + 1.9 / 12 + i * 1.9 / 6, 0, 0.63))

# Low shipping container.
b.box("cover_3_container", "slate", (2.86, 0.86, 0.6), (0, 0, 0.35))
for i in range(13):
    x = -1.32 + i * 0.22
    b.box("cover_3_container", "steel", (0.08, 0.92, 0.5), (x, 0, 0.35))
for z in (0.06, 0.66):
    for y in (-0.44, 0.44):
        b.box("cover_3_container", "gunmetal", (2.94, 0.07, 0.08), (0, y, z))
for x in (-1.44, 1.44):
    b.box("cover_3_container", "gunmetal", (0.07, 0.95, 0.68), (x, 0, 0.36))

# Pipe rack.
for i, (y, color) in enumerate(((-0.3, "slate_light"), (0, "cream"), (0.3, "slate_light"))):
    b.cyl("cover_3_pipes", color, 0.16, 2.9, (0, y, 0.24), rot=(0, 90, 0), segments=8)
for y, color in ((-0.15, "concrete"), (0.15, "concrete")):
    b.cyl("cover_3_pipes", color, 0.15, 2.9, (0, y, 0.5), rot=(0, 90, 0), segments=8)
for x in (-1.2, 0, 1.2):
    b.box("cover_3_pipes", "gunmetal", (0.1, 0.94, 0.12), (x, 0, 0.06))
    for y in (-0.44, 0.44):
        b.box("cover_3_pipes", "gunmetal", (0.1, 0.07, 0.66), (x, y, 0.33))


p = "cover_1_tree"
b.box(p, "stone", (0.94, 0.94, 0.3), (0, 0, 0.15), bevel=0.03)
b.panel(p, "concrete_dark", "T", (0, 0, 0.304), 0.76, 0.76)
b.cyl(p, "rust", 0.07, 0.7, (0, 0, 0.6), segments=5)
b.ico(p, "leaf", 0.44, (0.02, 0.02, 1.15))
b.ico(p, "green", 0.31, (-0.12, 0.1, 1.5))


def car(piece, color):
    b.box(piece, color, (1.94, 0.86, 0.28), (0, 0, 0.3), bevel=0.04)
    frustum(piece, "glass", (1.16, 0.8), (0.8, 0.66), 0.24, (-0.06, 0, 0.55))
    b.box(piece, color, (0.8, 0.68, 0.05), (-0.06, 0, 0.69))
    for x in (-0.6, 0.6):
        b.cyl(piece, "ink", 0.18, 0.9, (x, 0, 0.18), rot=(90, 0, 0), segments=8)
    for y in (-0.3, 0.3):
        b.box(piece, "white", (0.03, 0.16, 0.08), (0.965, y, 0.33))
        b.box(piece, "red_dark", (0.03, 0.16, 0.08), (-0.965, y, 0.33))


car("cover_2_car_blue", "slate")
car("cover_2_car_white", "white")

# --- Low buildings: short enough not to hide much in iso view ----------------------------------
def roof(piece, hx, hy, z, wall, color="concrete_dark", lip=0.1, t=0.08):
    """Flat roof with a parapet around it."""
    b.panel(piece, color, "T", (0, 0, z + 0.005), hx * 2, hy * 2)
    for s in (-1, 1):
        b.box(piece, wall, (hx * 2 + 0.06, t, lip + 0.06), (0, s * (hy - t / 2 + 0.03), z + lip / 2))
        b.box(piece, wall, (t, hy * 2 - t * 2 + 0.06, lip + 0.06), (s * (hx - t / 2 + 0.03), 0, z + lip / 2))


def window(piece, face, hx, hy, u, z, w, h, color="window_dark", frame="cream"):
    b.panel(piece, frame, face, face_at(face, hx, hy, u, z, 0.008), w + 0.08, h + 0.08)
    b.panel(piece, color, face, face_at(face, hx, hy, u, z, 0.016), w, h)


p = "building_2x2_stairs"
b.box(p, "cream", (1.9, 1.9, 1.4), (0, 0, 0.7))
b.box(p, "terracotta", (1.94, 1.94, 0.22), (0, 0, 0.11))
roof(p, 0.95, 0.95, 1.4, "terracotta")
b.box(p, "gunmetal", (0.66, 0.06, 1.0), (-0.35, -0.94, 0.5))
b.box(p, "slate", (0.52, 0.06, 0.9), (-0.35, -0.96, 0.45))
b.box(p, "amber", (0.5, 0.3, 0.05), (-0.35, -0.84, 1.12))
b.box(p, "orange", (0.14, 0.05, 0.08), (-0.35, -0.97, 1.22))
window(p, "S", 0.95, 0.95, 0.5, 0.85, 0.42, 0.4, "amber")
for face in "EN":
    for u in (-0.45, 0.45):
        window(p, face, 0.95, 0.95, u, 0.85, 0.42, 0.4, "amber" if u > 0 else "window_dark")
window(p, "W", 0.95, 0.95, 0, 0.85, 0.9, 0.4)
b.box(p, "concrete", (0.6, 0.5, 0.26), (0.4, 0.35, 1.53), bevel=0.02)
b.cyl(p, "steel", 0.1, 0.32, (-0.5, 0.5, 1.56), segments=6)

p = "building_2x2_tank"
b.box(p, "concrete", (1.9, 1.9, 0.5), (0, 0, 0.25), bevel=0.04)
b.box(p, "concrete_dark", (1.94, 1.94, 0.1), (0, 0, 0.05))
b.cyl(p, "terracotta", 0.82, 0.95, (0, 0, 0.97), segments=12)
for z in (0.6, 0.95, 1.3):
    b.cyl(p, "rust", 0.85, 0.06, (0, 0, z), segments=12)
b.cyl(p, "terracotta_dark", 0.88, 0.28, (0, 0, 1.58), segments=12, radius2=0.12)
b.cyl(p, "gunmetal", 0.1, 0.1, (0, 0, 1.75), segments=6)
for x in (-0.12, 0.12):
    b.box(p, "gunmetal", (0.04, 0.04, 1.2), (x + 0.4, -0.86, 0.8))
for i in range(5):
    b.box(p, "gunmetal", (0.24, 0.03, 0.03), (0.4, -0.87, 0.6 + i * 0.18))

p = "building_2x2_cooler"
b.box(p, "slate", (1.9, 1.9, 1.1), (0, 0, 0.6), bevel=0.04)
b.box(p, "gunmetal", (1.94, 1.94, 0.14), (0, 0, 0.07))
for face in "SNEW":
    for i in range(5):
        b.panel(p, "ink" if i % 2 else "slate_light", face, face_at(face, 0.95, 0.95, 0, 0.32 + i * 0.16, 0.01), 1.6, 0.1)
for x in (-0.45, 0.45):
    for y in (-0.45, 0.45):
        b.cyl(p, "steel", 0.38, 0.16, (x, y, 1.22), segments=8)
        b.cyl(p, "ink", 0.31, 0.02, (x, y, 1.31), segments=8)
        b.box(p, "steel", (0.6, 0.08, 0.02), (x, y, 1.325), rot=(0, 0, 35))

p = "building_3x2_loft"
b.box(p, "terracotta", (2.9, 1.9, 1.2), (0, 0, 0.6))
b.box(p, "terracotta_dark", (2.94, 1.94, 0.18), (0, 0, 0.09))
roof(p, 1.45, 0.95, 1.2, "cream")
b.box(p, "cream", (1.2, 1.1, 0.5), (-0.6, 0.2, 1.45))
b.box(p, "terracotta_dark", (1.3, 1.2, 0.07), (-0.6, 0.2, 1.73))
window(p, "S", 0, 0.35, -0.6, 1.48, 0.8, 0.22, "window_lit")
for face, us in (("S", (-1.0, 0, 1.0)), ("N", (-1.0, 0, 1.0)), ("E", (-0.45, 0.45)), ("W", (-0.45, 0.45))):
    for i, u in enumerate(us):
        window(p, face, 1.45, 0.95, u, 0.68, 0.5, 0.5, ("amber", "window_dark", "window_dark")[(i + len(us)) % 3])
b.box(p, "concrete", (0.7, 0.6, 0.28), (0.85, 0.3, 1.34), bevel=0.02)
b.cyl(p, "ink", 0.2, 0.02, (0.85, 0.3, 1.49), segments=8)

p = "building_3x2_greenhouse"
b.box(p, "concrete", (2.9, 1.9, 0.4), (0, 0, 0.2), bevel=0.03)
for s in (-1, 1):
    b.segment(p, "slate_light", (0, s * 0.86, 0.98), (0, s * 0.02, 1.5), 2.66, 0.05)
b.box(p, "slate_light", (2.66, 1.7, 0.58), (0, 0, 0.69))
for x in (-1.35, -0.675, 0, 0.675, 1.35):
    for s in (-1, 1):
        b.box(p, "white", (0.06, 0.06, 0.62), (x, s * 0.87, 0.7))
        b.segment(p, "white", (x, s * 0.9, 0.98), (x, 0, 1.54), 0.06, 0.07)
    b.box(p, "white", (0.07, 0.07, 0.07), (x, 0, 1.53))
b.box(p, "white", (2.76, 0.08, 0.06), (0, 0, 1.54))
for x in (-1.32, 1.32):  # gable ends
    prism(p, "slate_light", x, 0.04, 0.86, 0.97, 1.5)
for s in (-1, 1):
    b.box(p, "white", (2.76, 0.07, 0.06), (0, s * 0.88, 1.0))
    for x in (-1.0, -0.34, 0.34, 1.0):
        b.panel(p, "green", "S" if s < 0 else "N", (x, s * 0.856, 0.56), 0.5, 0.3)

# --- Spawn portal: one cell, with the ring at its back. Faces +Z; `portal_swirl` spins about its Z -
PORTAL_Y, PORTAL_Z, PORTAL_R = 0.44, 0.66, 0.6
SEG = 12
b.box("portal", "gunmetal", (1.0, 0.3, 0.1), (0, PORTAL_Y, 0.05), bevel=0.02)
b.box("portal", "purple", (0.7, 0.02, 0.04), (0, PORTAL_Y - 0.16, 0.05))
for i in range(SEG):
    a0, a1 = (2 * math.pi * (i + k) / SEG for k in (0.04, 0.96))
    pts = [(PORTAL_R * math.cos(a), PORTAL_Y, PORTAL_Z + PORTAL_R * math.sin(a)) for a in (a0, a1)]
    b.segment("portal", "gunmetal" if i % 2 else "purple_dark", pts[0], pts[1], 0.2, 0.13)
    if i % 2:
        m = 2 * math.pi * (i + 0.5) / SEG
        for s in (-1, 1):
            b.box("portal", "purple", (0.05, 0.03, 0.18), (PORTAL_R * math.cos(m) * 0.98, PORTAL_Y + s * 0.1, PORTAL_Z + PORTAL_R * math.sin(m) * 0.98),
                  rot=(0, -math.degrees(m), 0))
b.panel("portal", "purple_dark", "T", (0, -0.02, 0.03), 0.9, 0.6)
for i in range(3):
    b.panel("portal", "purple", "T", (0, 0.16 - i * 0.18, 0.038), 0.66 - i * 0.16, 0.06)

b.cyl("portal_swirl", "purple_dark", 0.53, 0.03, rot=(90, 0, 0), segments=12)
for arm in range(4):
    for k in range(4):
        a = math.radians(arm * 90 + k * 32)
        r0, r1 = 0.08 + k * 0.11, 0.08 + (k + 1) * 0.11
        a1 = a + math.radians(32)
        b.segment("portal_swirl", "purple", (r0 * math.cos(a), 0, r0 * math.sin(a)), (r1 * math.cos(a1), 0, r1 * math.sin(a1)), 0.05, 0.09 - k * 0.015)

# --- Props: decoration only, nothing collides with them -----------------------------------------
b.box("prop_lamp", "gunmetal", (0.16, 0.16, 0.08), (0, 0, 0.04))
b.cyl("prop_lamp", "gunmetal", 0.03, 1.2, (0, 0, 0.64), segments=6)
b.box("prop_lamp", "gunmetal", (0.2, 0.2, 0.05), (0, 0, 1.4))
b.box("prop_lamp", "window_lit", (0.14, 0.14, 0.14), (0, 0, 1.31))

b.cyl("prop_antenna", "gunmetal", 0.05, 2.6, (0, 0, 1.3), segments=5, radius2=0.02)
for i, z in enumerate((1.5, 1.9, 2.3)):
    b.box("prop_antenna", "steel", (0.8 - i * 0.2, 0.03, 0.03), (0, 0, z))
    for s in (-1, 1):
        b.box("prop_antenna", "steel", (0.03, 0.03, 0.2), (s * (0.4 - i * 0.1), 0, z))
b.box("prop_antenna", "red", (0.08, 0.08, 0.08), (0, 0, 2.64))

b.cyl("prop_dish", "gunmetal", 0.05, 0.5, (0, 0, 0.25), segments=6)
b.cyl("prop_dish", "white", 0.14, 0.2, (0, -0.1, 0.62), rot=(60, 0, 0), segments=10, radius2=0.5)
b.segment("prop_dish", "steel", (0, -0.1, 0.62), (0, -0.46, 0.83), 0.04, 0.04)
b.box("prop_dish", "red", (0.07, 0.07, 0.07), (0, -0.48, 0.84))

b.cyl("prop_vent", "steel", 0.14, 0.4, (0, 0, 0.2), segments=8)
b.cyl("prop_vent", "gunmetal", 0.24, 0.16, (0, 0, 0.48), segments=8, radius2=0.1)

b.box("prop_ac", "concrete", (0.9, 0.7, 0.5), (0, 0, 0.3), bevel=0.03)
b.box("prop_ac", "gunmetal", (0.8, 0.6, 0.1), (0, 0, 0.05))
b.cyl("prop_ac", "ink", 0.26, 0.02, (0, 0, 0.56), segments=8)

for sx in (-0.5, 0.5):
    for sy in (-0.5, 0.5):
        b.segment("prop_tank", "gunmetal", (sx * 1.15, sy * 1.15, 0), (sx, sy, 1.0), 0.1, 0.1)
b.cyl("prop_tank", "gunmetal", 0.85, 0.08, (0, 0, 1.0), segments=10)
b.cyl("prop_tank", "rust", 0.78, 1.2, (0, 0, 1.62), segments=10)
b.cyl("prop_tank", "terracotta_dark", 0.86, 0.45, (0, 0, 2.44), segments=10, radius2=0.05)

for x in (-1.2, 1.2):
    b.box("prop_billboard", "gunmetal", (0.12, 0.12, 1.0), (x, 0, 0.5))
b.box("prop_billboard", "gunmetal", (3.4, 0.14, 1.7), (0, 0, 1.8))
b.panel("prop_billboard", "cream", "S", (0, -0.08, 1.8), 3.2, 1.5)
b.panel("prop_billboard", "terracotta", "S", (-0.8, -0.09, 1.8), 1.3, 1.5)
b.panel("prop_billboard", "orange", "S", (-0.8, -0.1, 1.8), 0.6, 0.6)
for z, w in ((2.2, 1.2), (1.85, 1.0), (1.5, 0.6)):
    b.panel("prop_billboard", "slate", "S", (0.1 + w / 2, -0.09, z), w, 0.16)


# --- Towers: base at street level, visible from every side --------------------------------------
def facade(piece, rnd, hx, hy, z0, z1, floor_h, cols, style, at=(0, 0), faces="SNEW"):
    """Window quads on the walls in `faces`. Styles: `grid` (one quad per window), `ribbon` (one strip
    per floor plus a few warm cells) or `fins` (full-height vertical strips plus warm cells)."""
    floors = int((z1 - z0) / floor_h)
    gap = (z1 - z0 - floors * floor_h) / 2

    def put(color, face, u, z, w, h, out):
        x, y, z = face_at(face, hx, hy, u, z, out)
        b.panel(piece, color, face, (x + at[0], y + at[1], z), w, h)

    def warm():
        return "window_lit" if rnd.random() < 0.2 else "amber"

    for face in faces:
        half = hx if face in "SN" else hy
        n = max(1, round(cols * half / max(hx, hy)))
        cell = (half * 2 - 0.5) / n
        us = [-half + 0.25 + cell * (i + 0.5) for i in range(n)]
        if style == "fins":
            for u in us:
                put("window_dark", face, u, (z0 + z1) / 2, cell * 0.55, z1 - z0 - 0.7, 0.04)
        for f in range(floors):
            z = z0 + gap + floor_h * (f + 0.5)
            if style == "ribbon":
                put("window_dark", face, 0, z, half * 2 - 0.5, floor_h * 0.52, 0.04)
            for u in us:
                is_warm = rnd.random() < (0.24 if style == "grid" else 0.15)
                if style == "grid":
                    put(warm() if is_warm else "window_dark", face, u, z, cell * 0.58, floor_h * 0.58, 0.04)
                elif is_warm:
                    put(warm(), face, u, z, cell * (0.55 if style == "fins" else 0.9), floor_h * 0.5, 0.08)


def shopfront(piece, hx, hy, faces="SNEW"):
    """Ground floor: display windows under an awning on the walls in `faces`."""
    for face in faces:
        half = hx if face in "SN" else hy
        along = face in "SN"
        for s in (-1, 1):
            b.panel(piece, "glass", face, face_at(face, hx, hy, s * half * 0.52, 0.62, 0.02), half * 0.7, 0.8)
        b.panel(piece, "ink", face, face_at(face, hx, hy, 0, 0.5, 0.02), 0.6, 1.0)
        x, y, z = face_at(face, hx, hy, 0, 1.15, 0.08)
        b.box(piece, "terracotta" if along else "cream", (half * 1.8, 0.16, 0.1) if along else (0.16, half * 1.8, 0.1), (x, y, z))


def block(piece, color, hx, hy, z0, z1, at=(0, 0)):
    b.box(piece, color, (hx * 2, hy * 2, z1 - z0), (*at, (z0 + z1) / 2))


def parapet(piece, hx, hy, z, color, floor="concrete_dark", at=(0, 0)):
    b.panel(piece, floor, "T", (*at, z + 0.02), hx * 2, hy * 2)
    for s in (-1, 1):
        b.box(piece, color, (hx * 2 + 0.3, 0.3, 0.5), (at[0], at[1] + s * hy, z + 0.1))
        b.box(piece, color, (0.3, hy * 2 - 0.3, 0.5), (at[0] + s * hx, at[1], z + 0.1))


def clutter(piece, z, spots):
    for kind, x, y in spots:
        if kind == "ac":
            b.box(piece, "concrete", (1.1, 0.9, 0.6), (x, y, z + 0.3))
            b.cyl(piece, "ink", 0.32, 0.03, (x, y, z + 0.62), segments=8)
        elif kind == "vent":
            b.cyl(piece, "steel", 0.2, 0.8, (x, y, z + 0.4), segments=6)
        elif kind == "shed":
            b.box(piece, "cream", (1.6, 1.4, 1.2), (x, y, z + 0.6))
            b.box(piece, "concrete_dark", (1.8, 1.6, 0.12), (x, y, z + 1.25))


p = "tower_low_a"
block(p, "sand", 2.8, 2.8, 0, 4.6)
shopfront(p, 2.8, 2.8)
facade(p, random.Random(1), 2.8, 2.8, 1.5, 4.4, 1.4, 4, "grid")
b.box(p, "terracotta", (5.9, 5.9, 0.3), (0, 0, 1.3))
parapet(p, 2.8, 2.8, 4.6, "cream")
clutter(p, 4.6, (("shed", -1.2, 1.1), ("ac", 1.2, 1.2), ("ac", 1.2, -0.2), ("vent", -1.4, -1.4), ("vent", -0.8, -1.4)))

p = "tower_low_b"
block(p, "terracotta", 3.0, 2.5, 0, 6)
shopfront(p, 3.0, 2.5)
facade(p, random.Random(2), 3.0, 2.5, 1.4, 5.9, 1.5, 4, "grid")
parapet(p, 3.0, 2.5, 6, "cream", "terracotta_dark")
clutter(p, 6, (("shed", 1.4, 1.0), ("ac", -1.4, -1.0), ("ac", -1.4, 0.6), ("vent", 0.4, -1.4)))

p = "tower_mid_a"
block(p, "cream", 2.7, 2.7, 0, 7)
shopfront(p, 2.7, 2.7)
facade(p, random.Random(3), 2.7, 2.7, 1.4, 6.8, 1.35, 4, "grid")
b.box(p, "terracotta", (5.7, 5.7, 0.25), (0, 0, 4.1))
parapet(p, 2.7, 2.7, 7, "terracotta")
clutter(p, 7, (("shed", 1.0, 1.0), ("ac", -1.2, 1.1), ("vent", -1.5, -1.2)))

p = "tower_mid_b"
block(p, "terracotta", 3.1, 2.3, 0, 5.8)
shopfront(p, 3.1, 2.3)
block(p, "sand", 1.9, 2.0, 5.8, 9)
facade(p, random.Random(4), 3.1, 2.3, 1.4, 5.7, 1.4, 5, "grid")
facade(p, random.Random(5), 1.9, 2.0, 6.1, 8.9, 1.4, 3, "grid")
parapet(p, 3.1, 2.3, 5.8, "cream", "terracotta_dark")
parapet(p, 1.9, 2.0, 9, "terracotta")
clutter(p, 9, (("ac", 0.5, 0.6), ("vent", -1.0, -0.9)))

p = "tower_office"
block(p, "stone", 2.8, 2.8, 0, 11)
shopfront(p, 2.8, 2.8)
facade(p, random.Random(6), 2.8, 2.8, 1.5, 10.6, 1.25, 6, "ribbon")
for sx in (-1, 1):
    for sy in (-1, 1):
        b.box(p, "slate", (0.5, 0.5, 11.4), (sx * 2.75, sy * 2.75, 5.7))
parapet(p, 2.8, 2.8, 11, "slate")
b.box(p, "concrete_dark", (3.0, 3.0, 0.9), (0, 0, 11.45))
b.box(p, "steel", (3.2, 3.2, 0.2), (0, 0, 11.9))

p = "tower_setback"
block(p, "terracotta", 3.2, 3.2, 0, 5.6)
shopfront(p, 3.2, 3.2)
block(p, "terracotta", 2.5, 2.5, 5.6, 9.2)
block(p, "terracotta", 1.7, 1.7, 9.2, 12)
facade(p, random.Random(7), 3.2, 3.2, 1.4, 5.4, 1.3, 6, "fins")
facade(p, random.Random(8), 2.5, 2.5, 6.0, 9.0, 1.3, 5, "fins")
facade(p, random.Random(9), 1.7, 1.7, 9.5, 11.9, 1.2, 3, "fins")
for h, z in ((3.2, 5.6), (2.5, 9.2), (1.7, 12)):
    parapet(p, h, h, z, "cream")
b.cyl(p, "cream", 1.3, 1.4, (0, 0, 12.7), segments=4, rot=(0, 0, 45), radius2=0.1)
b.cyl(p, "gunmetal", 0.08, 1.4, (0, 0, 14.0), segments=5, radius2=0.03)
b.box(p, "red", (0.22, 0.22, 0.22), (0, 0, 14.7))

p = "tower_slab"
block(p, "pavement", 3.3, 2.0, 0, 10)
shopfront(p, 3.3, 2.0, "SN")
facade(p, random.Random(10), 3.3, 2.0, 1.4, 9.8, 1.4, 6, "grid", faces="SN")
for s in (-1, 1):
    b.box(p, "terracotta", (0.5, 4.4, 10.6), (s * 3.2, 0, 5.3))
parapet(p, 3.0, 2.0, 10, "concrete_dark")
clutter(p, 10, (("shed", 1.4, 0.3), ("ac", -1.2, 0.6), ("vent", -2.2, -0.8)))

p = "tower_round"
ROWS = 6
b.cyl(p, "stone", 2.9, 10, (0, 0, 5), segments=12)
for i in range(ROWS):
    b.cyl(p, "window_dark", 2.95, 0.7, (0, 0, 1.9 + i * 1.4), segments=12)
rnd = random.Random(11)
for i in range(ROWS):
    for k in range(12):
        if rnd.random() < 0.16:
            a = math.radians(30 * k + 15)
            r = 2.95 * math.cos(math.pi / 12) + 0.02
            b.box(p, "window_lit" if rnd.random() < 0.2 else "amber", (0.06, 1.2, 0.6),
                  (r * math.cos(a), r * math.sin(a), 1.9 + i * 1.4), rot=(0, 0, 30 * k + 15))
b.cyl(p, "cream", 3.1, 0.5, (0, 0, 10.1), segments=12)
b.cyl(p, "concrete_dark", 2.0, 0.8, (0, 0, 10.7), segments=12)
b.cyl(p, "terracotta", 2.1, 0.8, (0, 0, 11.5), segments=12, radius2=0.3)

# --- Build, check, export ----------------------------------------------------------------------
objs = b.build("")
over = []
for name, ob in objs.items():
    if name == "portal_swirl":
        ob.location = (0, PORTAL_Y, PORTAL_Z)
    elif not name.startswith("ground_"):
        B.drop_floor_faces(ob)
    tris = sum(len(f.vertices) - 2 for f in ob.data.polygons)
    limit = BUDGET[max((k for k in BUDGET if name.startswith(k)), key=len)]
    zs = [v.co.z for v in ob.data.vertices]
    xs = [abs(v.co.x) for v in ob.data.vertices]
    ys = [abs(v.co.y) for v in ob.data.vertices]
    print(f"[kit] {name:26s} {tris:5d}/{limit} tris  {max(xs) * 2:.2f} x {max(ys) * 2:.2f}  z {min(zs):.2f}..{max(zs):.2f}")
    if tris > limit:
        over.append(f"{name} has {tris} tris, over {limit}")
    cells = {"cover_1": (1, 1), "cover_2": (2, 1), "cover_3": (3, 1), "building_2x2": (2, 2), "building_3x2": (3, 2)}
    towers = {"tower_low_a": (6, 6), "tower_low_b": (7, 6), "tower_mid_a": (6, 6), "tower_mid_b": (7, 5),
              "tower_office": (6, 6), "tower_setback": (7, 7), "tower_slab": (7, 5), "tower_round": (7, 7)}
    if name in towers and not (max(xs) * 2 <= towers[name][0] + 0.01 and max(ys) * 2 <= towers[name][1] + 0.01):
        over.append(f"{name} spills out of its {towers[name]} plinth")
    for prefix, (w, d) in cells.items():
        if name.startswith(prefix) and not (w - 0.14 <= max(xs) * 2 <= w and d - 0.14 <= max(ys) * 2 <= d):
            over.append(f"{name} does not fill its {w}x{d} footprint")
    B.strip_unused_materials(ob)
if over:
    raise RuntimeError("; ".join(over))

glb = os.path.join(B.MODELS_OUT, "env", "city_kit.glb")
B.export_glb(glb)
print(f"[kit] {len(objs)} pieces, {B.tri_count()} tris -> {glb}")

x = 0.0
for ob in objs.values():
    w = ob.dimensions.x
    ob.location.x += x + w / 2
    x += w + 1
B.save_blend("city_kit")
