# -*- coding: utf-8 -*-
"""
Guangzhou Metro Line 1 train (6-car A-type, Tc-M-M-M-M-Tc) - Blender 5.3 builder library.
Used by 11_build_train.py (standalone + web export) and 10_build_platform.py (stills).

Train local frame: X along the train (+X = leading end when running to 广州东站), Y lateral (+Y = left
side = platform side on Line 1's island platforms), Z up, Z = 0 at top of rail.
Dimensions (GB 50157 A-type / Line 1 Siemens stock): car width 3.0 m, roof 3.80 m above rail,
floor 1.13 m, Tc 24.4 m and M 22.8 m over couplers (train 140 m), 5 doors per side
(1.4 m x 1.86 m clear), bogie centres 15.7 m, wheel diameter 0.84 m, axle spacing 2.5 m.
Livery: off-white body, dark window band, Line 1 yellow stripe (desaturated), black cab mask.
"""
import bpy, math
from mathutils import Matrix, Vector
import gzlib as G

FLOOR = 1.13
HW = 1.50                 # body half width
Z_SOLE = 0.95             # body bottom
Z_ROOF = 3.80
DOOR_W, DOOR_H = 1.40, 1.86
WIN_Z0, WIN_Z1 = FLOOR + 0.80, FLOOR + 1.72
INSET = 0.33              # body end inset from coupler plane
CARS = [  # (name, length over couplers, cab at, motor/pantograph)
    ("Tc1", 24.4, -1, False), ("M1", 22.8, 0, True), ("M2", 22.8, 0, False),
    ("M3", 22.8, 0, True), ("M4", 22.8, 0, False), ("Tc2", 24.4, 1, False),
]
DOORS_M = [-9.2, -4.6, 0.0, 4.6, 9.2]
DOORS_TC = [-8.4, -3.8, 0.8, 5.4, 10.0]   # cab at -X; mirrored when cab at +X


def car_centres():
    total = sum(c[1] for c in CARS)
    x = -total / 2
    out = []
    for name, L, cab, mot in CARS:
        out.append(x + L / 2)
        x += L
    return out


def door_offsets(cab):
    if cab == 0:
        return DOORS_M
    return DOORS_TC if cab < 0 else [-d for d in DOORS_TC][::-1]


def mats():
    M = {}
    M["body"] = G.mat("M_Train_Body", (214, 216, 214), rough=0.32, metal=0.15)
    M["band"] = G.mat("M_Train_WindowBand", (40, 43, 46), rough=0.22, metal=0.1)
    M["stripe"] = G.mat("M_Train_Stripe", (206, 182, 84), rough=0.35)
    M["mask"] = G.mat("M_Train_CabMask", (24, 25, 27), rough=0.12, metal=0.1)
    M["glass"] = G.mat("M_Train_Glass", (120, 132, 136), rough=0.04, alpha=0.28)
    M["door"] = G.mat("M_Train_Door", (206, 208, 206), rough=0.3, metal=0.2)
    M["under"] = G.mat("M_Train_Under", (52, 53, 54), rough=0.75, metal=0.2)
    M["bogie"] = G.mat("M_Train_Bogie", (40, 40, 41), rough=0.6, metal=0.5)
    M["wheel"] = G.mat("M_Train_Wheel", (110, 108, 104), rough=0.35, metal=0.9)
    M["roofeq"] = G.mat("M_Train_RoofEquip", (150, 152, 150), rough=0.5, metal=0.4)
    M["panto"] = G.mat("M_Train_Pantograph", (60, 62, 64), rough=0.4, metal=0.8)
    M["light"] = G.mat("M_Train_Headlight", (255, 252, 240), rough=0.2, emit=(255, 248, 230), emit_strength=6.0)
    M["tail"] = G.mat("M_Train_Taillight", (120, 20, 18), rough=0.3, emit=(255, 40, 30), emit_strength=0.0)
    M["bellows"] = G.mat("M_Train_Gangway", (30, 31, 32), rough=0.9)
    # interior
    M["iwall"] = G.mat("M_TrainInt_Wall", (226, 225, 220), rough=0.55)
    M["ifloor"] = G.mat("M_TrainInt_Floor", (92, 95, 98), rough=0.8)
    M["iceil"] = G.mat("M_TrainInt_Ceiling", (232, 232, 230), rough=0.5)
    M["steel"] = G.mat("M_TrainInt_Steel", (196, 198, 200), rough=0.22, metal=1.0)
    M["ilight"] = G.mat("M_TrainInt_Light", (255, 255, 255), rough=0.4, emit=(244, 248, 252), emit_strength=14.0)
    M["idark"] = G.mat("M_TrainInt_Dark", (44, 46, 48), rough=0.6)
    M["strap"] = G.mat("M_TrainInt_Strap", (205, 190, 120), rough=0.6)
    hdr = "signage/T_PSD_Header_DSK_A.png"
    M["led"] = G.mat("M_TrainInt_RouteMap", (255, 255, 255), rough=0.5, tex=hdr, emit_tex=True, emit_strength=1.2)
    return M


# ------------------------------------------------------------------ shell
def shell_profile():
    """Closed CCW YZ profile of the car body (Y right, Z up)."""
    return [(1.47, Z_SOLE), (HW, 1.20), (HW, 3.26), (1.43, 3.50), (1.12, 3.71), (0.55, Z_ROOF),
            (-0.55, Z_ROOF), (-1.12, 3.71), (-1.43, 3.50), (-HW, 3.26), (-HW, 1.20), (-1.47, Z_SOLE)]


def side_wall(mb, M, x0, x1, side, doors, cab):
    """Side wall (Y = side*HW) between x0..x1 with door and window openings. Returns window rects."""
    y = side * HW
    nrm_flip = side < 0
    door_rects = [(d - DOOR_W / 2, d + DOOR_W / 2) for d in doors]
    # vertical segments: split x range at door edges
    xs = sorted({x0, x1, *[a for a, b in door_rects], *[b for a, b in door_rects]})
    windows = []

    def quad(xa, xb, za, zb, m):
        if xb - xa < 1e-4 or zb - za < 1e-4:
            return
        pts = [(xa, y, za), (xb, y, za), (xb, y, zb), (xa, y, zb)]
        mb.face(pts, m, flip=not nrm_flip)

    for i in range(len(xs) - 1):
        xa, xb = xs[i], xs[i + 1]
        in_door = any(a - 1e-6 <= xa and xb <= b + 1e-6 for a, b in door_rects)
        if in_door:
            quad(xa, xb, 1.20, FLOOR, M["under"])  # threshold step face below floor (faces out)
            quad(xa, xb, FLOOR + DOOR_H, 3.26, M["body"])
            continue
        # below window: body, with the yellow stripe band
        quad(xa, xb, 1.20, 1.36, M["body"])
        quad(xa, xb, 1.36, 1.50, M["stripe"])
        quad(xa, xb, 1.50, WIN_Z0, M["body"])
        quad(xa, xb, WIN_Z1, 3.26, M["band"] if False else M["body"])
        # window opening(s): leave pillars of 0.28 m at both ends of the pier
        span = xb - xa
        if span > 1.2:
            wa, wb = xa + 0.28, xb - 0.28
            quad(xa, wa, WIN_Z0, WIN_Z1, M["band"])
            quad(wb, xb, WIN_Z0, WIN_Z1, M["band"])
            windows.append((wa, wb))
        else:
            quad(xa, xb, WIN_Z0, WIN_Z1, M["band"])
    return windows, door_rects


def car_body(mb, M, L, cab, doors):
    """One car body centred at x=0. Openings on both sides; glass panes; ends with gangway or cab."""
    x0, x1 = -L / 2 + INSET, L / 2 - INSET
    if cab < 0:
        x0 = -L / 2 + 0.05
    if cab > 0:
        x1 = L / 2 - 0.05
    prof = shell_profile()
    # roof + lower curve via tube segments (skip the two vertical side segments, they are panelised)
    n = len(prof)
    for i in range(n):
        a, b = prof[i], prof[(i + 1) % n]
        if abs(a[0]) == HW and abs(b[0]) == HW:
            continue  # vertical side panel
        if a[1] == Z_SOLE and b[1] == Z_SOLE:
            m = M["under"]
        else:
            m = M["body"]
        mb.face([(x0, a[0], a[1]), (x0, b[0], b[1]), (x1, b[0], b[1]), (x1, a[0], a[1])], m)
    wins = {}
    for side in (1, -1):
        w, d = side_wall(mb, M, x0, x1, side, doors, cab)
        wins[side] = w
        for wa, wb in w:  # glass panes 15 mm inside the skin
            y = side * (HW - 0.015)
            mb.face([(wa, y, WIN_Z0), (wb, y, WIN_Z0), (wb, y, WIN_Z1), (wa, y, WIN_Z1)], M["glass"], flip=side > 0)
        # dark window band trim over the full length (thin strip above windows)
        for wa, wb in w:
            mb.face([(wa, side * (HW + 0.004), WIN_Z1), (wb, side * (HW + 0.004), WIN_Z1), (wb, side * (HW + 0.004), WIN_Z1 + 0.06),
                     (wa, side * (HW + 0.004), WIN_Z1 + 0.06)], M["band"], flip=side < 0)
    # ends
    for end, xe in ((-1, x0), (1, x1)):
        is_cab = (cab < 0 and end < 0) or (cab > 0 and end > 0)
        if is_cab:
            build_cab(mb, M, xe, end)
        else:
            # end wall with gangway opening 1.3 x 1.95
            prof_pts = [(xe, p[0], p[1]) for p in prof]
            # outer frame as 4 quads around opening
            gw, gz0, gz1 = 0.65, FLOOR, FLOOR + 1.95
            def eq(y0, y1, z0, z1, m):
                pts = [(xe, y0, z0), (xe, y1, z0), (xe, y1, z1), (xe, y0, z1)]
                mb.face(pts, m, flip=end < 0)
            eq(-HW, -gw, Z_SOLE, 3.26, M["body"]); eq(gw, HW, Z_SOLE, 3.26, M["body"])
            eq(-gw, gw, Z_SOLE, gz0, M["body"]); eq(-gw, gw, gz1, 3.26, M["body"])
            # roof cap above 3.26 (fan)
            top = [(xe, p[0], p[1]) for p in prof if p[1] >= 3.26]
            mb.face(top if end > 0 else top[::-1], M["body"])
            # bellows
            mb.box(xe + (0 if end > 0 else -INSET), -0.85, FLOOR - 0.1, xe + (INSET if end > 0 else 0), 0.85, FLOOR + 2.15, M["bellows"])
    return x0, x1, wins


def build_cab(mb, M, xe, end):
    """Cab front: sloped mask with windscreen, headlights, destination display."""
    s = end
    xf = xe + s * 0.9          # nose tip at sole level
    xt = xe + s * 0.15         # roof break
    # side closing panels (Y = +-HW) between xe and nose
    for side in (1, -1):
        y = side * HW
        pts = [(xe, y, Z_SOLE), (xf, y * 0.96, Z_SOLE), (xf - s * 0.12, y * 0.95, 1.9), (xt, y * 0.93, 3.30), (xe, y, 3.30)]
        mb.face(pts, M["body"], flip=(side > 0) == (s > 0))
    # front faces: lower apron (mask), windscreen, upper
    def q(p, m, flip):
        mb.face(p, m, flip=flip)
    f = s < 0
    q([(xf, -HW * 0.96, Z_SOLE), (xf, HW * 0.96, Z_SOLE), (xf - s * 0.12, HW * 0.95, 1.9), (xf - s * 0.12, -HW * 0.95, 1.9)], M["mask"], f)
    q([(xf - s * 0.12, -HW * 0.95, 1.9), (xf - s * 0.12, HW * 0.95, 1.9), (xt, HW * 0.93, 3.30), (xt, -HW * 0.93, 3.30)], M["mask"], f)
    # roof closing
    q([(xe, -HW, 3.30), (xe, HW, 3.30), (xt, HW * 0.93, 3.30), (xt, -HW * 0.93, 3.30)], M["body"], not f)
    q([(xe, -0.55, Z_ROOF), (xe, 0.55, Z_ROOF), (xe, HW, 3.30), (xe, -HW, 3.30)], M["body"], f)
    # windscreen glass (slightly proud of the mask)
    k = 0.012 * s
    q([(xf - s * 0.16 + k, -1.2, 2.05), (xf - s * 0.16 + k, 1.2, 2.05), (xt + s * 0.12 + k, 1.15, 3.05), (xt + s * 0.12 + k, -1.15, 3.05)], M["glass"], f)
    # yellow stripe wraps the nose
    q([(xf + k, -HW * 0.96, 1.36), (xf + k, HW * 0.96, 1.36), (xf + k, HW * 0.96, 1.50), (xf + k, -HW * 0.96, 1.50)], M["stripe"], f)
    # headlights / taillights
    for y in (-1.05, 1.05):
        mb.box(xf - s * 0.02 + (0 if s > 0 else -0.02), y - 0.16, 1.62, xf - s * 0.02 + (0.02 if s > 0 else 0), y + 0.16, 1.74, M["light"])
        mb.box(xf - s * 0.02 + (0 if s > 0 else -0.02), y - 0.32, 1.62, xf - s * 0.02 + (0.02 if s > 0 else 0), y - 0.20, 1.74, M["tail"])


# ------------------------------------------------------------------ running gear / roof
def wheelset_master(M, c):
    mb = G.MB("SM_Train_Wheelset")
    for y in (-0.7175, 0.7175):
        w = G.MB("tmp")
        w.cylinder(0, 0, -0.07, 0.07, 0.42, 18, M["wheel"], cap_top=True, cap_bot=True)
        w.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
        w.transform(Matrix.Translation((0, y, 0.42)))
        G._merge(mb, w)
    ax = G.MB("tmp")
    ax.cylinder(0, 0, -0.85, 0.85, 0.08, 8, M["bogie"])
    ax.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    ax.transform(Matrix.Translation((0, 0, 0.42)))
    G._merge(mb, ax)
    return mb.build(c)


def bogie_master(M, c):
    mb = G.MB("SM_Train_BogieFrame")
    mb.box(-1.6, -1.05, 0.45, 1.6, -0.85, 0.78, M["bogie"])
    mb.box(-1.6, 0.85, 0.45, 1.6, 1.05, 0.78, M["bogie"])
    mb.box(-0.25, -1.05, 0.5, 0.25, 1.05, 0.72, M["bogie"])
    for x in (-1.25, 1.25):
        for y in (-0.95, 0.95):
            mb.cylinder(x, y, 0.78, 0.92, 0.11, 8, M["under"], cap_top=True)
    return mb.build(c)


def pantograph_master(M, c):
    mb = G.MB("SM_Train_Pantograph")
    mb.box(-0.9, -0.7, 0, 0.9, 0.7, 0.18, M["roofeq"])
    # single arm (lowered/raised compromise for clearance)
    arm = [(-0.6, 0.0, 0.18), (0.55, 0.0, 0.95), (-0.25, 0.0, 1.55)]
    for (ax_, ay, az), (bx, by, bz) in zip(arm, arm[1:]):
        L = math.dist((ax_, az), (bx, bz))
        seg = G.MB("tmp")
        seg.box(-L / 2, -0.035, -0.035, L / 2, 0.035, 0.035, M["panto"])
        seg.transform(Matrix.Rotation(-math.atan2(bz - az, bx - ax_), 4, "Y"))
        seg.transform(Matrix.Translation(((ax_ + bx) / 2, 0, (az + bz) / 2)))
        G._merge(mb, seg)
    mb.box(-0.45, -0.9, 1.53, 0.0, 0.9, 1.6, M["panto"])  # collector head
    return mb.build(c)


# ------------------------------------------------------------------ interiors
def interior_full(mb, M, x0, x1, doors):
    """Detailed interior: floor, ceiling with light strips, longitudinal stainless benches, poles, rails."""
    yi = HW - 0.06
    mb.box(x0, -yi, FLOOR - 0.05, x1, yi, FLOOR, M["ifloor"], faces={"+z"})
    zc = FLOOR + 2.12
    mb.box(x0, -0.75, zc, x1, 0.75, zc + 0.05, M["iceil"], faces={"-z"})
    for s in (1, -1):
        # ceiling cove panels (tilted) and light strips
        mb.face([(x0, s * 0.75, zc), (x1, s * 0.75, zc), (x1, s * 1.38, zc - 0.32), (x0, s * 1.38, zc - 0.32)], M["iceil"], flip=s < 0)
        mb.box(x0 + 0.3, s * 0.55 - 0.08, zc - 0.03, x1 - 0.3, s * 0.55 + 0.08, zc, M["ilight"], faces={"-z"})
        # inner lining per pier between doors: below/above the window and the two pillars (faces inward)
        y = s * yi
        dr_ = sorted((d - DOOR_W / 2, d + DOOR_W / 2) for d in doors)
        cuts = [x0] + [v for ab in dr_ for v in ab] + [x1]
        for k in range(0, len(cuts) - 1, 2):
            pa, pb = cuts[k], cuts[k + 1]
            if pb - pa < 0.05:
                continue
            mb.face([(pa, y, FLOOR), (pb, y, FLOOR), (pb, y, WIN_Z0), (pa, y, WIN_Z0)], M["iwall"], flip=s < 0)
            mb.face([(pa, y, WIN_Z1), (pb, y, WIN_Z1), (pb, y, zc - 0.3), (pa, y, zc - 0.3)], M["iwall"], flip=s < 0)
            if pb - pa > 1.2:
                for qa, qb in ((pa, pa + 0.28), (pb - 0.28, pb)):
                    mb.face([(qa, y, WIN_Z0), (qb, y, WIN_Z0), (qb, y, WIN_Z1), (qa, y, WIN_Z1)], M["iwall"], flip=s < 0)
            else:
                mb.face([(pa, y, WIN_Z0), (pb, y, WIN_Z0), (pb, y, WIN_Z1), (pa, y, WIN_Z1)], M["iwall"], flip=s < 0)
        # door header lining
        for da, db in dr_:
            mb.face([(da, y, FLOOR + DOOR_H), (db, y, FLOOR + DOOR_H), (db, y, zc - 0.3), (da, y, zc - 0.3)], M["iwall"], flip=s < 0)
        mb.tube_x([(s * 0.78 - 0.016, FLOOR + 1.86), (s * 0.78 + 0.016, FLOOR + 1.86), (s * 0.78 + 0.016, FLOOR + 1.89), (s * 0.78 - 0.016, FLOOR + 1.89)], x0 + 0.5, x1 - 0.5, M["steel"])
    dr = [(d - DOOR_W / 2, d + DOOR_W / 2) for d in doors]
    edges = sorted([x0 + 0.2] + [a for a, b in dr] + [b for a, b in dr] + [x1 - 0.2])
    for i in range(0, len(edges) - 1, 2):
        a, b = edges[i] + 0.12, edges[i + 1] - 0.12
        if b - a < 1.0:
            continue
        for s in (1, -1):
            yo = s * (yi - 0.02)
            ys = s * (yi - 0.46)
            mb.box(min(a, b), min(yo, ys), FLOOR + 0.42, max(a, b), max(yo, ys), FLOOR + 0.46, M["steel"])     # seat pan
            mb.box(min(a, b), min(yo, s * (yi - 0.06)), FLOOR + 0.46, max(a, b), max(yo, s * (yi - 0.06)), FLOOR + 0.92, M["steel"])  # back
            mb.box(min(a, b), min(s * (yi - 0.02), s * (yi - 0.40)), FLOOR, max(a, b), max(s * (yi - 0.02), s * (yi - 0.40)), FLOOR + 0.42, M["idark"])
            for xx in (a, b):   # end screens / armrests
                mb.box(xx - 0.02, min(s * (yi - 0.02), s * (yi - 0.55)), FLOOR, xx + 0.02, max(s * (yi - 0.02), s * (yi - 0.55)), FLOOR + 1.05, M["steel"])
    # vertical poles beside each door and on the centreline between doors
    for d in doors:
        for s in (1, -1):
            for px in (d - DOOR_W / 2 - 0.15, d + DOOR_W / 2 + 0.15):
                mb.cylinder(px, s * (yi - 0.38), FLOOR, zc - 0.25, 0.018, 8, M["steel"])
    for i in range(len(doors) - 1):
        mb.cylinder((doors[i] + doors[i + 1]) / 2, 0, FLOOR, zc, 0.02, 8, M["steel"])
    # hand straps on the overhead rails
    for s in (1, -1):
        x = x0 + 0.8
        while x < x1 - 0.8:
            if not any(a - 0.2 < x < b + 0.2 for a, b in dr):
                mb.box(x - 0.012, s * 0.78 - 0.012, FLOOR + 1.62, x + 0.012, s * 0.78 + 0.012, FLOOR + 1.86, M["strap"])
                mb.box(x - 0.06, s * 0.78 - 0.012, FLOOR + 1.55, x + 0.06, s * 0.78 + 0.012, FLOOR + 1.63, M["strap"])
            x += 0.55
    # door-top route maps (both sides)
    for d in doors:
        for s in (1, -1):
            y = s * (yi - 0.02)
            mb.quad_uv((d - 0.75, y, FLOOR + DOOR_H + 0.04), (d + 0.75, y, FLOOR + DOOR_H + 0.04), (d + 0.75, y, FLOOR + DOOR_H + 0.22), (d - 0.75, y, FLOOR + DOOR_H + 0.22), M["led"],
                       uv=((0, 0), (1, 0), (1, 1), (0, 1)) if s < 0 else ((1, 0), (0, 0), (0, 1), (1, 1)))


def interior_simple(mb, M, x0, x1):
    """Cheap interior for the other cars (seen only through glass): light lining, ceiling, benches."""
    yi = HW - 0.06
    mb.box(x0, -yi, FLOOR - 0.05, x1, yi, FLOOR, M["ifloor"], faces={"+z"})
    mb.box(x0, -0.9, FLOOR + 2.12, x1, 0.9, FLOOR + 2.16, M["iceil"], faces={"-z"})
    for s in (1, -1):   # inner lining (window band level stays open), faces inward
        y = s * (yi - 0.01)
        mb.face([(x0, y, FLOOR), (x1, y, FLOOR), (x1, y, WIN_Z0 - 0.02), (x0, y, WIN_Z0 - 0.02)], M["iwall"], flip=s < 0)
        mb.face([(x0, y, WIN_Z1 + 0.02), (x1, y, WIN_Z1 + 0.02), (x1, y, FLOOR + 2.12), (x0, y, FLOOR + 2.12)], M["iwall"], flip=s < 0)
    for xe in (x0, x1):
        mb.face([(xe, -yi, FLOOR), (xe, yi, FLOOR), (xe, yi, FLOOR + 2.12), (xe, -yi, FLOOR + 2.12)], M["iwall"], flip=xe > x0)
    for s in (1, -1):
        mb.box(x0 + 0.3, s * 0.55 - 0.08, FLOOR + 2.09, x1 - 0.3, s * 0.55 + 0.08, FLOOR + 2.12, M["ilight"], faces={"-z"})
        mb.box(x0 + 0.5, min(s * (yi - 0.02), s * (yi - 0.46)), FLOOR, x1 - 0.5, max(s * (yi - 0.02), s * (yi - 0.46)), FLOOR + 0.46, M["steel"], faces={"+z", "-y" if s > 0 else "+y"})


# ------------------------------------------------------------------ door leaves
def door_leaf_master(M, c):
    mb = G.MB("SM_Train_DoorLeaf")
    w = DOOR_W / 2 + 0.03
    mb.box(-w / 2, -0.025, 0, w / 2, 0.025, DOOR_H, M["door"])
    # window in leaf
    for s in (1, -1):
        y = s * 0.027
        mb.face([(-w / 2 + 0.1, y, 0.95), (w / 2 - 0.1, y, 0.95), (w / 2 - 0.1, y, 1.70), (-w / 2 + 0.1, y, 1.70)], M["glass"], flip=s < 0)
        mb.face([(-w / 2, y * 1.02, 0.23), (w / 2, y * 1.02, 0.23), (w / 2, y * 1.02, 0.37), (-w / 2, y * 1.02, 0.37)], M["stripe"], flip=s < 0)
    return mb.build(c)


def build_train(coll_vis, coll_kit, prefix="Train", interior_car=2, open_doors=0.0, station_key="DSK"):
    """Build the 6-car train under an Empty `prefix` (origin = train centre at rail top). Returns the root empty."""
    M = mats()
    root = bpy.data.objects.new(prefix, None)
    root.empty_display_type = "ARROWS"
    coll_vis.objects.link(root)
    k_wheel = wheelset_master(M, coll_kit)
    k_bogie = bogie_master(M, coll_kit)
    k_panto = pantograph_master(M, coll_kit)
    k_leaf = door_leaf_master(M, coll_kit)
    centres = car_centres()
    objs = []
    for ci, ((name, L, cab, mot), cx) in enumerate(zip(CARS, centres)):
        doors = door_offsets(cab)
        mb = G.MB(f"SM_Train_Car{ci+1}_{name}")
        x0, x1, wins = car_body(mb, M, L, cab, doors)
        if ci == interior_car:
            interior_full(mb, M, x0 + 0.1, x1 - 0.1, doors)
        else:
            interior_simple(mb, M, x0 + 0.1, x1 - 0.1)
        # underframe equipment boxes between bogies
        for xa, xb in ((-5.6, -2.4), (-1.6, 1.6), (2.4, 5.6)):
            mb.box(xa, -1.15, 0.55, xb, 1.15, Z_SOLE, M["under"])
        ob = mb.build(coll_vis)
        ob.location = (cx, 0, 0)
        ob.parent = root
        objs.append(ob)
        for bx in (-7.85, 7.85):
            G.instance(k_bogie, f"{prefix}_C{ci+1}_Bogie_{'F' if bx > 0 else 'R'}", (cx + bx, 0, 0), c=coll_vis).parent = root
            for ax in (-1.25, 1.25):
                G.instance(k_wheel, f"{prefix}_C{ci+1}_Wheel_{bx:+.0f}_{ax:+.2f}", (cx + bx + ax, 0, 0), c=coll_vis).parent = root
        if mot:
            G.instance(k_panto, f"{prefix}_C{ci+1}_Pantograph", (cx + 6.5, 0, Z_ROOF), c=coll_vis).parent = root
        # door leaves: left side (+Y, platform side) animated, right side static
        for di, d in enumerate(doors):
            for side in (1, -1):
                for li, sx in enumerate((-1, 1)):
                    lx = cx + d + sx * (DOOR_W / 4 + 0.015) + (sx * open_doors * 0.72 if side > 0 else 0)
                    nm = f"DOOR_C{ci+1}_{di+1}_{'a' if sx < 0 else 'b'}" if side > 0 else f"{prefix}_C{ci+1}_D{di+1}_R{li}"
                    G.instance(k_leaf, nm, (lx, side * (HW - 0.03), FLOOR), c=coll_vis).parent = root
    # roof AC units as one shared mesh
    ac = G.MB("SM_Train_RoofAC")
    ac.box(-1.6, -0.95, 0, 1.6, 0.95, 0.28, M["roofeq"])
    k_ac = ac.build(coll_kit)
    for ci, cx in enumerate(centres):
        for xa in (-5.0, 5.0):
            G.instance(k_ac, f"{prefix}_C{ci+1}_AC_{xa:+.0f}", (cx + xa, 0, Z_ROOF - 0.02), c=coll_vis).parent = root
    for ob in coll_kit.objects:
        ob.hide_render = True
    return root
