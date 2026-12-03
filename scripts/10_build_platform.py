# -*- coding: utf-8 -*-
"""
GZ Metro Line 1 - underground island platform (whitebox-first, modular) - Blender 5.3
Run headless:
  blender -b --factory-startup --python-exit-code 1 -P scripts/10_build_platform.py -- --station CJC --out blend/GZL1_Platform.blend

Dimension basis (see docs/README_CN.md for sources):
  * GB 50157-2013 Code for design of metro: A-type car platform height 1080 mm above top of rail,
    platform edge to track centre 1600 mm (straight platform), island platform >= 8 m (here 12.0 m).
  * Line 1 rolling stock: 6-car A-type (Tc+M+M+M+M+Tc), train ~140 m, car width 3.0 m, height 3.8 m,
    5 doors per side per car -> 30 PSD sliding doors per side.
  * Full-height PSD retrofitted 2006-2008 (underground stations), sliding door clear opening 2.0 m x 2.1 m (assumed).
  * Standard gauge 1435 mm, 60 kg/m rail, monolithic track bed, DC1500 V rigid overhead conductor rail.
Axes: +X along platform towards 广州东站, Y across (track centres at +-7.6), Z up, platform finished floor Z=0.
Right-hand running: -Y track = trains to 广州东站 (+X), +Y track = trains to 西塱 (-X).
"""
import bpy, bmesh, math, os, sys, json, importlib
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gzlib as G
importlib.reload(G)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
STATION = arg("--station", "CJC")
OUT = arg("--out", os.path.join(G.ROOT, "assets", "blender", "GZL1_Platform.blend"))
NO_SAVE = "--nosave" in argv
GROUND = "--ground" in argv            # Xilang-style at-grade station: canopy, half-height platform edge doors, ballast, catenary
WITH_TRAIN = "--train" in argv          # park the Line 1 train at the S (to 广州东站) side, doors open
EXPORT = arg("--export", "")            # raw glb path for the web (without train, lights, cameras)

# ------------------------------------------------------------------ dimensions (m)
PL_HW = 6.00            # island platform half width (12.0 m)
EDGE_RECESS = 5.50      # under-platform recess wall (overhang 0.5 m)
PSD_Y = 5.88            # PSD centre plane; track face at 6.00
PSD_HD = 0.12           # PSD half depth
TRACK_Y = 7.60          # track centreline (edge + 1.600)
Z_RAIL = -1.08          # top of rail (platform height 1.080)
Z_BED = -1.40           # track-bed concrete surface
WALL_Y = 9.80           # trackside wall face (track centre + 2.2)
Z_CEIL = 3.20           # platform suspended ceiling
Z_SOFFIT = 3.45         # trackway soffit
Z_CONTACT = Z_RAIL + 4.04   # rigid conductor rail contact height
BAY = 9.0
N_BAYS = 16             # 144 m (X -72..72)
X_END = 72.0
EFF_HALF = 70.0         # 140 m effective length
COL_Y, COL_R = 2.70, 0.40
Z_DOOR, Z_HB, Z_HT = 2.10, 2.15, 2.75

# car layout (6A: Tc 24.4 + 4 x M 22.8 + Tc 24.4 = 140.0 m)
CAR_CENTRES = [-57.8, -34.2, -11.4, 11.4, 34.2, 57.8]
DOOR_OFF = {0: [-8.4, -3.8, 0.8, 5.4, 10.0], 5: [-10.0, -5.4, -0.8, 3.8, 8.4]}
DOORS = []
for ci, cc in enumerate(CAR_CENTRES):
    for o in DOOR_OFF.get(ci, [-9.2, -4.6, 0.0, 4.6, 9.2]):
        DOORS.append(round(cc + o, 3))

G.reset_file()
scn = bpy.context.scene
scn.name = "GZL1_Platform"
scn.unit_settings.system = "METRIC"; scn.unit_settings.scale_length = 1.0
scn["station"] = STATION

# ------------------------------------------------------------------ collections
C = {}
for nm, col in (("01_Structure", "COLOR_01"), ("02_Columns", "COLOR_01"), ("03_PSD", "COLOR_05"), ("04_Track", "COLOR_03"),
                ("05_Props", "COLOR_04"), ("06_Signage", "COLOR_06"), ("07_Stair_Escalator", "COLOR_02"),
                ("08_People_ScaleRef", "COLOR_07"), ("09_Lighting", "COLOR_03"), ("10_Cameras", None)):
    C[nm] = G.coll(nm, color=col)
C["COL"] = G.coll("90_Collision", color="COLOR_08")
C["KIT"] = G.coll("99_KIT_Masters", color="COLOR_08")

# ------------------------------------------------------------------ materials
S = "signage/"; U = "surfaces/"
M = dict(
    floor=G.mat("M_Floor_Granite600", (172, 172, 170), 0.32, tex=U + "T_Floor_Granite600.png", rough_tex=U + "T_Floor_Granite600_Rough.png", tile=(1.2, 1.2)),
    warn=G.mat("M_Floor_TactileWarn", (196, 172, 92), 0.6, tex=U + "T_Floor_Tactile_warn.png", tile=(0.6, 0.6)),
    guide=G.mat("M_Floor_TactileGuide", (196, 172, 92), 0.6, tex=U + "T_Floor_Tactile_guide.png", tile=(0.6, 0.6)),
    decal=G.mat("M_Floor_DoorMarking", (200, 200, 200), 0.55, tex=U + "T_Floor_DoorMarking.png", alpha_tex=True),
    steel=G.mat("M_Steel_Stainless", (190, 190, 188), 0.26, 1.0),
    steel_b=G.mat("M_Steel_Brushed", (178, 178, 176), 0.36, 1.0),
    steel_d=G.mat("M_Steel_Dark", (60, 62, 64), 0.45, 0.9),
    paint=G.mat("M_PSD_HeaderPaint", (168, 170, 170), 0.42, 0.25),
    closure=G.mat("M_PSD_Closure", (150, 152, 152), 0.55, 0.1),
    glass=G.mat("M_Glass_PSD", (245, 248, 248), 0.02, 0.0, transmission=1.0, ior=1.5, thin=True),
    rubber=G.mat("M_Rubber_Black", (24, 24, 24), 0.8),
    yellow=G.mat("M_Line1_Yellow", (214, 190, 86), 0.4),
    lamp=G.mat("M_Lamp_DoorStatus", (230, 150, 70), 0.4, emit=(255, 160, 70), emit_strength=4.0),
    column=G.mat("M_Column_Enamel", (206, 206, 202), 0.28, 0.0),
    ceil=G.mat("M_Ceiling_AluStrip", (190, 192, 192), 0.38, 0.55, tex=U + "T_Ceiling_AluStrip.png", tile=(0.6, 0.6)),
    light=G.mat("M_Light_Linear", (250, 248, 240), 0.5, emit=(255, 250, 238), emit_strength=22.0),
    light_dim=G.mat("M_Light_Trackway", (250, 248, 240), 0.5, emit=(255, 246, 230), emit_strength=6.0),
    wall=G.mat("M_Wall_EnamelPanel", (176, 174, 168), 0.35, 0.0, tex=U + "T_Wall_EnamelPanel.png", tile=(3.0, 2.0)),
    bed=G.mat("M_Concrete_Trackbed", (112, 112, 110), 0.9, tex=U + "T_Concrete_Trackbed.png", tile=(4.0, 4.0)),
    conc=G.mat("M_Concrete_Light", (160, 160, 156), 0.85, tex=U + "T_Concrete_Light.png", tile=(4.0, 4.0)),
    soffit=G.mat("M_Concrete_Soffit", (58, 60, 62), 0.9),
    rail=G.mat("M_Rail_Steel", (96, 94, 92), 0.38, 1.0),
    sleeper=G.mat("M_Sleeper_Concrete", (140, 140, 136), 0.85),
    fast=G.mat("M_Fastener_Steel", (44, 44, 46), 0.5, 0.8),
    alu=G.mat("M_Catenary_Alu", (182, 184, 186), 0.32, 1.0),
    insul=G.mat("M_Insulator", (112, 100, 92), 0.5),
    signbox=G.mat("M_SignBox_Frame", (64, 66, 68), 0.4, 0.6),
    step=G.mat("M_Escalator_Step", (110, 112, 114), 0.45, 0.6, tex=U + "T_Escalator_Step.png", tile=(1.0, 0.4)),
    stairs=G.mat("M_Stair_Granite", (150, 150, 148), 0.4, tex=U + "T_Floor_Granite600.png", tile=(1.2, 1.2)),
    door_steel=G.mat("M_Door_Steel", (128, 130, 132), 0.45, 0.4),
    cloth_d=G.mat("M_Human_ClothDark", (52, 55, 60), 0.8),
    cloth_m=G.mat("M_Human_ClothMid", (112, 114, 116), 0.8),
    cloth_l=G.mat("M_Human_ClothLight", (168, 164, 156), 0.8),
    denim=G.mat("M_Human_Denim", (68, 76, 88), 0.8),
    skin=G.mat("M_Human_Skin", (176, 146, 126), 0.6),
    hair=G.mat("M_Human_Hair", (30, 28, 27), 0.6),
    concourse=G.mat("M_Concourse_Ceiling", (240, 240, 236), 0.5, emit=(255, 252, 244), emit_strength=3.5),
)
M["ballast"] = G.mat("M_Ballast", (126, 122, 116), 0.95, tex=U + "T_Concrete_Trackbed.png", tile=(1.6, 1.6))
M["roof"] = G.mat("M_Canopy_Roof", (150, 152, 150), 0.5, 0.4)
M["canopy_under"] = G.mat("M_Canopy_Underside", (196, 198, 196), 0.55, 0.2)
M["ground"] = G.mat("M_Ground_Gravel", (132, 128, 120), 0.95, tex=U + "T_Concrete_Light.png", tile=(6.0, 6.0))
M["glass"].use_backface_culling = False
M["decal"].use_backface_culling = True


def sign_mat(name, tex, strength=1.6):
    return G.mat(name, (200, 200, 200), 0.35, tex=S + tex, emit_tex=True, emit_strength=strength)


M["hdr_A"] = sign_mat("M_PSD_Header_A", f"T_PSD_Header_{STATION}_A.png", 0.5)
M["hdr_B"] = sign_mat("M_PSD_Header_B", f"T_PSD_Header_{STATION}_B.png", 0.5)
M["name"] = sign_mat("M_Sign_StationName", f"T_Sign_StationName_{STATION}.png", 1.4)
for k in ("AR", "AL", "BL", "BR"):
    M["dir_" + k] = sign_mat(f"M_Sign_Dir_{k}", f"T_Sign_Direction_{STATION}_{k}.png", 1.6)
M["exit"] = sign_mat("M_Sign_Exit", f"T_Sign_Exit_{STATION}.png" if os.path.exists(os.path.join(G.TEX, "signage", f"T_Sign_Exit_{STATION}.png")) else "T_Sign_Exit.png", 1.6)
M["pis"] = sign_mat("M_PIS", f"T_PIS_{STATION}.png", 1.8)
M["map"] = G.mat("M_LineMap", (220, 220, 216), 0.45, tex=S + f"T_LineMap_Poster_{STATION}.png", emit_tex=True, emit_strength=0.25)
M["emg"] = G.mat("M_PSD_EmergencySticker", (90, 130, 104), 0.4, tex=S + "T_PSD_EmergencySticker.png")
M["dstick"] = G.mat("M_PSD_DoorSticker", (200, 180, 100), 0.45, tex=S + "T_PSD_DoorSticker.png", alpha_tex=True)
M["ads"] = [sign_mat(f"M_Ad_PSA_{i}", f"T_Ad_PSA_{i}.png", 1.2) for i in range(1, 6)]

INFO = {}   # asset metadata for the asset list


def master(mb, name, zh, cat, dims, notes="", tags=()):
    ob = mb.build(C["KIT"])
    ob.name = name; ob.data.name = name
    G.tag(ob, asset_id=name, name_zh=zh, category=cat, dims_m=dims, notes=notes)
    G.mark_asset(ob, f"{zh} | {notes}", tags=(cat,) + tuple(tags))
    INFO[name] = dict(zh=zh, cat=cat, dims=dims, notes=notes)
    return ob


# ================================================================== KIT: platform slab bay
def kit_platform_bay():
    mb = G.MB("KIT_PlatformSlab_Bay9")
    x0, x1 = -BAY / 2, BAY / 2
    # floor strips across Y (symmetric): granite / guide / granite / door-zone granite / warning / granite (under PSD sill)
    bands = [(-5.76, -5.46, "floor"), (-5.46, -5.16, "warn"), (-5.16, -3.85, "floor"), (-3.85, -3.55, "guide"),
             (-3.55, 3.55, "floor"), (3.55, 3.85, "guide"), (3.85, 5.16, "floor"), (5.16, 5.46, "warn"), (5.46, 5.76, "floor")]
    for y0, y1, mk in bands:
        mb.face([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], M[mk])
    for sgn in (-1, 1):
        # under-PSD strip (concrete, hidden by PSD sill)
        ya, yb = sorted((sgn * 5.76, sgn * PL_HW))
        mb.face([(x0, ya, 0), (x1, ya, 0), (x1, yb, 0), (x0, yb, 0)], M["conc"])
        # coping edge + overhang soffit + recess wall
        y = sgn * PL_HW
        pts = [(x0, y, -0.25), (x1, y, -0.25), (x1, y, 0.0), (x0, y, 0.0)]
        mb.face(pts[::-1] if sgn > 0 else pts, M["conc"])
        yr = sgn * EDGE_RECESS
        pts = [(x0, yr, -0.25), (x1, yr, -0.25), (x1, y, -0.25), (x0, y, -0.25)]
        mb.face(pts[::-1] if sgn > 0 else pts, M["soffit"])
        pts = [(x0, yr, Z_BED), (x1, yr, Z_BED), (x1, yr, -0.25), (x0, yr, -0.25)]
        mb.face(pts[::-1] if sgn > 0 else pts, M["soffit"])
    return master(mb, "KIT_PlatformSlab_Bay9", "站台板模块(9m柱跨)", "Structure", [BAY, 2 * PL_HW, 1.40],
                  "12.0 m island platform, finished floor Z=0 (= rail top +1.080), warning strip 300 mm in front of PSD, guide strip")


# ================================================================== KIT: ceiling bay (+ void variant)
def ceiling_faces(mb, x0, x1, void=None):
    """Suspended ceiling at Z_CEIL across |Y|<=5.76 with three light troughs (Y=0, +-4.2)."""
    lights = [(-4.26, -4.14), (-0.06, 0.06), (4.14, 4.26)]
    edges = [-5.76]
    for a, b in lights:
        edges += [a, b]
    edges.append(5.76)
    spans = [(edges[i], edges[i + 1]) for i in range(0, len(edges), 2)]
    for ya, yb in spans:
        if void and ya < void[3] and yb > void[2]:
            # split around void in X and Y
            for (xa, xb) in ((x0, void[0]), (void[1], x1)):
                if xb - xa > 1e-4:
                    mb.face([(xa, ya, Z_CEIL), (xa, yb, Z_CEIL), (xb, yb, Z_CEIL), (xb, ya, Z_CEIL)], M["ceil"])
            for (yc, yd) in ((ya, max(ya, void[2])), (min(yb, void[3]), yb)):
                if yd - yc > 1e-4:
                    mb.face([(void[0], yc, Z_CEIL), (void[0], yd, Z_CEIL), (void[1], yd, Z_CEIL), (void[1], yc, Z_CEIL)], M["ceil"])
        else:
            mb.face([(x0, ya, Z_CEIL), (x0, yb, Z_CEIL), (x1, yb, Z_CEIL), (x1, ya, Z_CEIL)], M["ceil"])
    for ya, yb in lights:
        segs = [(x0, x1)]
        if void and ya < void[3] and yb > void[2]:
            segs = [(x0, void[0]), (void[1], x1)]
        for xa, xb in segs:
            if xb - xa < 1e-3:
                continue
            # recessed trough: sides + emissive lens
            for yy, fl in ((ya, True), (yb, False)):
                pts = [(xa, yy, Z_CEIL), (xb, yy, Z_CEIL), (xb, yy, Z_CEIL + 0.06), (xa, yy, Z_CEIL + 0.06)]
                mb.face(pts[::-1] if fl else pts, M["steel_b"])
            mb.face([(xa, ya, Z_CEIL + 0.06), (xa, yb, Z_CEIL + 0.06), (xb, yb, Z_CEIL + 0.06), (xb, ya, Z_CEIL + 0.06)], M["light"])


def kit_ceiling():
    mb = G.MB("KIT_Ceiling_Bay9")
    ceiling_faces(mb, -BAY / 2, BAY / 2)
    a = master(mb, "KIT_Ceiling_Bay9", "吊顶模块(铝条板+灯带)", "Structure", [BAY, 11.52, 0.06],
               "aluminium strip ceiling Z=3.20, 3 continuous linear light troughs")
    # void variant (two bays X -9..9 as one unique mesh, stair/escalator opening X -3.3..6.5, |Y|<2.25)
    mb = G.MB("SM_Ceiling_StairVoid")
    void = (-3.3, 6.5, -2.25, 2.25)
    ceiling_faces(mb, -BAY, BAY, void=void)
    # bulkhead skirts around void
    x0, x1, y0, y1 = void
    for pts in ([(x0, y0, Z_CEIL - 0.25), (x1, y0, Z_CEIL - 0.25), (x1, y0, Z_CEIL + 1.2), (x0, y0, Z_CEIL + 1.2)],
                [(x1, y1, Z_CEIL - 0.25), (x0, y1, Z_CEIL - 0.25), (x0, y1, Z_CEIL + 1.2), (x1, y1, Z_CEIL + 1.2)],
                [(x0, y1, Z_CEIL - 0.25), (x0, y0, Z_CEIL - 0.25), (x0, y0, Z_CEIL + 1.2), (x0, y1, Z_CEIL + 1.2)],
                [(x1, y0, Z_CEIL - 0.25), (x1, y1, Z_CEIL - 0.25), (x1, y1, Z_CEIL + 1.2), (x1, y0, Z_CEIL + 1.2)]):
        mb.face(pts[::-1], M["paint"])
        mb.face(pts, M["paint"])
    b = mb.build(C["01_Structure"])
    G.tag(b, asset_id="SM_Ceiling_StairVoid", name_zh="吊顶(扶梯开洞段)", category="Structure", dims_m=[18, 11.52, 1.45])
    INFO["SM_Ceiling_StairVoid"] = dict(zh="吊顶(扶梯开洞段)", cat="Structure", dims=[18, 11.52, 1.45], notes="unique, ceiling void over escalators")
    return a, b


# ================================================================== KIT: trackway (one side, local track centre at Y=0)
RAIL_PROFILE = [(-0.075, -0.176), (0.075, -0.176), (0.075, -0.164), (0.010, -0.140), (0.008, -0.050), (0.036, -0.040),
                (0.036, -0.005), (0.030, 0.0), (-0.030, 0.0), (-0.036, -0.005), (-0.036, -0.040), (-0.008, -0.050),
                (-0.010, -0.140), (-0.075, -0.164)]


def kit_trackway():
    """Track bed + rails + sleepers + conductor rail + trackside wall + soffit, for the +Y side; rotate pi for -Y."""
    mb = G.MB("KIT_Trackway_Bay9")
    x0, x1 = -BAY / 2, BAY / 2
    yr = EDGE_RECESS - TRACK_Y          # -2.1  (recess wall)
    yw = WALL_Y - TRACK_Y               # +2.2  (wall face)
    zc = Z_BED - 0.15
    # bed with centre ditch (0.40 wide)
    for ya, yb, z in ((yr, -0.20, Z_BED), (0.20, yw, Z_BED), (-0.20, 0.20, zc)):
        mb.face([(x0, ya, z), (x1, ya, z), (x1, yb, z), (x0, yb, z)], M["bed"])
    mb.face([(x0, -0.20, Z_BED), (x1, -0.20, Z_BED), (x1, -0.20, zc), (x0, -0.20, zc)], M["bed"])
    mb.face([(x1, 0.20, Z_BED), (x0, 0.20, Z_BED), (x0, 0.20, zc), (x1, 0.20, zc)], M["bed"])
    # twin-block sleepers @0.6 m, base plates
    z_top = Z_RAIL - 0.176 - 0.025
    n = int(BAY / 0.6)
    for i in range(n):
        xc = x0 + 0.3 + i * 0.6
        for side in (-1, 1):
            yc = side * 0.7535
            mb.box(xc - 0.145, yc - 0.34, Z_BED, xc + 0.145, yc + 0.34, z_top, M["sleeper"], faces={"+z", "-x", "+x", "-y", "+y"})
            mb.box(xc - 0.09, yc - 0.17, z_top, xc + 0.09, yc + 0.17, z_top + 0.025, M["fast"], faces={"+z", "-x", "+x", "-y", "+y"})
    # rails (1435 gauge: head centres at +-0.7535)
    for side in (-1, 1):
        yc = side * 0.7535
        prof = [(yc + py, Z_RAIL + pz) for py, pz in RAIL_PROFILE]
        mb.tube_x(prof, x0, x1, M["rail"], cap=False)
    # rigid overhead conductor rail (aluminium busbar + contact wire) and one drop bracket per bay
    zc0 = Z_CONTACT
    bus = [(-0.045, zc0 + 0.02), (0.045, zc0 + 0.02), (0.045, zc0 + 0.12), (-0.045, zc0 + 0.12)]
    mb.tube_x(bus, x0, x1, M["alu"], cap=False)
    wire = [(-0.006, zc0), (0.006, zc0), (0.006, zc0 + 0.02), (-0.006, zc0 + 0.02)]
    mb.tube_x(wire, x0, x1, M["fast"], cap=False)
    mb.box(-0.03, -0.03, zc0 + 0.12, 0.03, 0.03, zc0 + 0.30, M["insul"])
    mb.box(-0.04, -0.04, zc0 + 0.30, 0.04, 0.04, Z_SOFFIT, M["steel_d"])
    mb.box(-0.30, -0.05, Z_SOFFIT - 0.06, 0.30, 0.05, Z_SOFFIT, M["steel_d"], faces={"-z", "-x", "+x", "-y", "+y"})
    # trackside wall (enamel panels above a concrete plinth)
    mb.face([(x0, yw, Z_BED), (x1, yw, Z_BED), (x1, yw, -0.80), (x0, yw, -0.80)], M["conc"])
    mb.face([(x0, yw, -0.80), (x1, yw, -0.80), (x1, yw, Z_SOFFIT), (x0, yw, Z_SOFFIT)], M["wall"])
    # soffit (from PSD top to wall)
    ys = PL_HW - TRACK_Y   # -1.6
    mb.face([(x0, ys, Z_SOFFIT), (x0, yw, Z_SOFFIT), (x1, yw, Z_SOFFIT), (x1, ys, Z_SOFFIT)], M["soffit"])
    # trackway luminaire strip near wall top
    mb.box(x0 + 0.5, yw - 0.18, Z_SOFFIT - 0.10, x1 - 0.5, yw, Z_SOFFIT, M["steel_b"], faces={"-y", "-x", "+x"})
    mb.face([(x0 + 0.5, yw - 0.18, Z_SOFFIT - 0.10), (x0 + 0.5, yw, Z_SOFFIT - 0.10), (x1 - 0.5, yw, Z_SOFFIT - 0.10), (x1 - 0.5, yw - 0.18, Z_SOFFIT - 0.10)], M["light_dim"])
    return master(mb, "KIT_Trackway_Bay9", "轨行区模块(轨道+道床+接触轨+侧墙)", "Track", [BAY, 4.3, 4.85],
                  "1435 gauge, 60kg/m rail, twin-block sleepers @600, centre ditch, rigid conductor rail at rail+4.04 m")


# ================================================================== KIT: column
def kit_column():
    mb = G.MB("KIT_Column_D800")
    seg = 24
    mb.cylinder(0, 0, 0.15, Z_CEIL, COL_R, seg, M["column"])
    mb.cylinder(0, 0, 0.0, 0.15, COL_R + 0.012, seg, M["steel"], cap_top=True)
    mb.cylinder(0, 0, Z_CEIL - 0.08, Z_CEIL, COL_R + 0.02, seg, M["steel"])
    return master(mb, "KIT_Column_D800", "站台立柱(Φ800 搪瓷钢板包柱)", "Column", [0.82, 0.82, Z_CEIL],
                  "two rows at Y=+-2.70, 9.0 m longitudinal spacing; stainless skirting")


# ================================================================== KIT: PSD modules (local: X along, +Y = track side)
def psd_header_and_closure(mb, xa, xb, with_stripe=True):
    mb.box(xa, -0.16, Z_HB, xb, 0.12, Z_HT, M["paint"], faces={"-y", "+y", "-z", "+z"})
    mb.box(xa, -0.12, Z_HT, xb, 0.12, Z_CEIL + 0.06, M["closure"], faces={"-y", "+y"})
    if with_stripe:
        mb.face([(xa, -0.1612, Z_HT - 0.07), (xb, -0.1612, Z_HT - 0.07), (xb, -0.1612, Z_HT - 0.04), (xa, -0.1612, Z_HT - 0.04)], M["yellow"])


def kit_psd_door(side):
    mb = G.MB(f"KIT_PSD_SlidingDoor_{side}")
    hw = 1.1
    # posts
    for sx in (-1, 1):
        xa, xb = sorted((sx * 1.0, sx * hw))
        mb.box(xa, -PSD_HD, 0.0, xb, PSD_HD, Z_HB, M["steel"], faces={"-x", "+x", "-y", "+y", "+z"})
    mb.box(-1.0, -PSD_HD, 0.0, 1.0, PSD_HD, 0.012, M["steel"], faces={"+z", "-y", "+y"})        # threshold
    # leaves are a separate kit (KIT_PSD_DoorLeaf) so the web can slide them open
    psd_header_and_closure(mb, -hw, hw)
    # strip map + status lamp on header front (platform side = -Y)
    hm = M["hdr_A"] if side == "A" else M["hdr_B"]
    mb.quad_uv((-1.0, -0.1615, 2.30), (1.0, -0.1615, 2.30), (1.0, -0.1615, 2.55), (-1.0, -0.1615, 2.55), hm)
    mb.box(-0.07, -0.175, 2.585, 0.07, -0.16, 2.64, M["lamp"], faces={"-y", "-z", "+z", "-x", "+x"})
    return master(mb, f"KIT_PSD_SlidingDoor_{side}", f"屏蔽门滑动门单元({'往广州东站' if side == 'A' else '往西塱'}侧)", "PSD", [2.2, 0.34, Z_CEIL],
                  "full-height PSD, clear opening 2.0 x 2.1 m, header box with strip route map + door status lamp")


def kit_psd_leaf():
    """One sliding leaf, 1.0 m wide, centred on its own origin (leaf plane Y=+0.05 local, track side +Y)."""
    mb = G.MB("KIT_PSD_DoorLeaf")
    xa, xb = -0.5, 0.5
    yl0, yl1 = 0.032, 0.068
    mb.box(xa, yl0, 0.012, xa + 0.06, yl1, Z_DOOR, M["steel"])
    mb.box(xb - 0.06, yl0, 0.012, xb, yl1, Z_DOOR, M["steel"])
    mb.box(xa + 0.06, yl0, 0.012, xb - 0.06, yl1, 0.14, M["steel"])
    mb.box(xa + 0.06, yl0, Z_DOOR - 0.06, xb - 0.06, yl1, Z_DOOR, M["steel"])
    mb.face([(xa + 0.06, 0.05, 0.14), (xb - 0.06, 0.05, 0.14), (xb - 0.06, 0.05, Z_DOOR - 0.06), (xa + 0.06, 0.05, Z_DOOR - 0.06)], M["glass"])
    mb.quad_uv((xa + 0.13, 0.029, 1.00), (xb - 0.13, 0.029, 1.00), (xb - 0.13, 0.029, 1.185), (xa + 0.13, 0.029, 1.185), M["dstick"])
    return master(mb, "KIT_PSD_DoorLeaf", "屏蔽门滑动门扇", "PSD", [1.0, 0.04, Z_DOOR], "animated in the web: slide 0.98 m along X")


def kit_psd_fixed(width, emergency=False, name=None):
    nm = name or (f"KIT_PSD_Emergency_{int(width*1000)}" if emergency else f"KIT_PSD_Fixed_{int(width*1000)}")
    mb = G.MB(nm)
    xa, xb = -width / 2, width / 2
    mb.box(xa, -0.08, 0.0, xb, 0.08, 0.12, M["steel"], faces={"-y", "+y", "+z"})
    mb.box(xa, -0.08, Z_DOOR, xb, 0.08, Z_HB, M["steel"], faces={"-y", "+y", "-z"})
    if not emergency:
        mb.face([(xa, -0.03, 0.12), (xb, -0.03, 0.12), (xb, -0.03, Z_DOOR), (xa, -0.03, Z_DOOR)], M["glass"])
    else:
        dw = 1.1
        e0, e1 = xa + 0.04, xa + 0.04 + dw
        for (p, q) in ((e0, e0 + 0.06), (e1 - 0.06, e1)):
            mb.box(p, -0.05, 0.12, q, -0.01, Z_DOOR, M["steel"])
        mb.box(e0, -0.05, 0.12, e1, -0.01, 0.22, M["steel"])
        mb.face([(e0 + 0.06, -0.03, 0.22), (e1 - 0.06, -0.03, 0.22), (e1 - 0.06, -0.03, Z_DOOR), (e0 + 0.06, -0.03, Z_DOOR)], M["glass"])
        mb.face([(e1, -0.03, 0.12), (xb, -0.03, 0.12), (xb, -0.03, Z_DOOR), (e1, -0.03, Z_DOOR)], M["glass"])
        mb.box(e0 + 0.10, 0.0, 1.02, e1 - 0.10, 0.05, 1.08, M["steel"])            # push bar (track side)
        mb.quad_uv((e0 + 0.30, -0.032, 1.45), (e1 - 0.30, -0.032, 1.45), (e1 - 0.30, -0.032, 1.70), (e0 + 0.30, -0.032, 1.70), M["emg"])
    mb.box(xb - 0.03, -0.08, 0.0, xb, 0.08, Z_HB, M["steel"])                     # slim mullion at panel end
    psd_header_and_closure(mb, xa, xb)
    return master(mb, nm, "屏蔽门应急门单元" if emergency else f"屏蔽门固定门 {width:.1f}m", "PSD", [round(width, 3), 0.34, Z_CEIL],
                  "emergency swing door 1.1 m + fixed glass" if emergency else "fixed glass panel with kick rail, header and closure")


def kit_psd_enddoor():
    mb = G.MB("KIT_PSD_EndDoor_2000")
    xa, xb = -1.0, 1.0
    mb.box(xa, -0.10, 0, xa + 0.08, 0.10, Z_HB, M["steel"])
    mb.box(xb - 0.08, -0.10, 0, xb, 0.10, Z_HB, M["steel"])
    mb.box(xa + 0.08, -0.04, 0, xa + 1.08, 0.0, Z_DOOR, M["door_steel"])            # opaque staff door
    mb.face([(xa + 1.08, -0.03, 0.12), (xb - 0.08, -0.03, 0.12), (xb - 0.08, -0.03, Z_DOOR), (xa + 1.08, -0.03, Z_DOOR)], M["glass"])
    mb.box(xa + 0.95, -0.09, 1.0, xa + 0.99, -0.04, 1.2, M["steel"])
    psd_header_and_closure(mb, xa, xb)
    return master(mb, "KIT_PSD_EndDoor_2000", "屏蔽门端门单元", "PSD", [2.0, 0.34, Z_CEIL], "end door for staff access to trackway")


# ================================================================== KIT: ground station (Xilang) variant
Z_PE = 1.50   # half-height platform edge door (old-style stainless frame, yellow band, sticker zone)
GROUND_NAME_Y = 4.90                       # hanging station-name boxes, just inside the platform edge doors
GROUND_NAME_X = (-63.0, -36.0, -22.5, 22.5, 36.0, 63.0)
GROUND_MAP_X = (-49.5, -31.5, 31.5, 49.5)  # line map stands on the centre line, clear of canopy posts and benches


def kit_pedge():
    """Half-height platform edge door unit (posts + sill), a sliding leaf, and a 1 m fixed panel (scaled in X)."""
    mb = G.MB("KIT_PEdge_DoorUnit")
    for sx in (-1, 1):
        xa, xb = sorted((sx * 1.0, sx * 1.12))
        mb.box(xa, -0.10, 0.0, xb, 0.10, Z_PE + 0.08, M["steel"])
        mb.box(xa - 0.01, -0.105, Z_PE - 0.08, xb + 0.01, 0.105, Z_PE, M["yellow"])
        mb.box(xa, -0.06, Z_PE + 0.08, xb, 0.06, Z_PE + 0.22, M["lamp"] if sx > 0 else M["steel"])
    mb.box(-1.0, -0.10, 0.0, 1.0, 0.10, 0.012, M["steel"], faces={"+z", "-y", "+y"})
    door = master(mb, "KIT_PEdge_DoorUnit", "半高站台门门框单元", "PSD", [2.24, 0.2, Z_PE + 0.22], "old-style half-height platform edge door, opening 2.0 m")
    mb = G.MB("KIT_PEdge_Leaf")
    xa, xb = -0.5, 0.5
    mb.box(xa, 0.02, 0.05, xb, 0.07, 0.12, M["steel"])
    mb.box(xa, 0.02, Z_PE - 0.12, xb, 0.07, Z_PE - 0.04, M["steel"])
    mb.box(xa, 0.015, Z_PE - 0.20, xb, 0.075, Z_PE - 0.12, M["yellow"])
    mb.box(xa, 0.02, 0.05, xa + 0.05, 0.07, Z_PE - 0.04, M["steel"])
    mb.box(xb - 0.05, 0.02, 0.05, xb, 0.07, Z_PE - 0.04, M["steel"])
    mb.face([(xa + 0.05, 0.045, 0.12), (xb - 0.05, 0.045, 0.12), (xb - 0.05, 0.045, Z_PE - 0.20), (xa + 0.05, 0.045, Z_PE - 0.20)], M["glass"])
    mb.quad_uv((xa + 0.1, 0.012, 0.75), (xb - 0.1, 0.012, 0.75), (xb - 0.1, 0.012, 0.94), (xa + 0.1, 0.012, 0.94), M["dstick"])
    leaf = master(mb, "KIT_PEdge_Leaf", "半高站台门门扇", "PSD", [1.0, 0.06, Z_PE], "slides 0.98 m")
    mb = G.MB("KIT_PEdge_Fixed_1m")
    mb.box(-0.5, -0.05, 0.0, 0.5, 0.05, 0.12, M["steel"])
    mb.box(-0.5, -0.05, Z_PE - 0.10, 0.5, 0.05, Z_PE, M["steel"])
    mb.box(-0.5, -0.055, Z_PE - 0.18, 0.5, 0.055, Z_PE - 0.10, M["yellow"])
    mb.box(0.47, -0.05, 0.0, 0.5, 0.05, Z_PE, M["steel"])
    mb.face([(-0.5, 0.0, 0.12), (0.5, 0.0, 0.12), (0.5, 0.0, Z_PE - 0.18), (-0.5, 0.0, Z_PE - 0.18)], M["glass"])
    fixed = master(mb, "KIT_PEdge_Fixed_1m", "半高站台门固定扇(1 m)", "PSD", [1.0, 0.1, Z_PE], "scaled in X to fill gaps")
    return door, leaf, fixed


def kit_trackway_ground():
    mb = G.MB("KIT_Trackway_Ground_Bay9")
    x0, x1 = -BAY / 2, BAY / 2
    yr = EDGE_RECESS - TRACK_Y
    z_top = Z_RAIL - 0.176 - 0.025
    zb = z_top - 0.18
    prof = [(yr, Z_BED), (-1.6, zb), (1.6, zb), (2.6, Z_BED - 0.05), (3.6, Z_BED - 0.05)]
    for (ya, za), (yb, zb2) in zip(prof, prof[1:]):
        mb.face([(x0, ya, za), (x1, ya, za), (x1, yb, zb2), (x0, yb, zb2)], M["ballast"])
    n = int(BAY / 0.6)
    for i in range(n):
        xc = x0 + 0.3 + i * 0.6
        mb.box(xc - 0.13, -1.3, zb - 0.02, xc + 0.13, 1.3, z_top, M["sleeper"], faces={"+z", "-x", "+x", "-y", "+y"})
    for side in (-1, 1):
        yc = side * 0.7535
        prof_r = [(yc + py, Z_RAIL + pz) for py, pz in RAIL_PROFILE]
        mb.tube_x(prof_r, x0, x1, M["rail"], cap=False)
    for zz, r in ((Z_RAIL + 5.3, 0.007), (Z_RAIL + 6.3, 0.009)):   # contact wire + messenger
        mb.tube_x([(-r, zz - r), (r, zz - r), (r, zz + r), (-r, zz + r)], x0, x1, M["fast"], cap=False)
    return master(mb, "KIT_Trackway_Ground_Bay9", "地面段轨道模块(碎石道床+轨枕+接触网)", "Track", [BAY, 5.7, 7.6], "ballasted track, flexible catenary at rail+5.3 m")


def kit_canopy():
    mb = G.MB("KIT_Canopy_Bay9")
    x0, x1 = -BAY / 2, BAY / 2
    zr0, zr1, yw = 4.55, 4.85, 6.9
    for sgn in (-1, 1):
        top = [(x0, 0, zr1), (x1, 0, zr1), (x1, sgn * yw, zr0), (x0, sgn * yw, zr0)]
        bot = [(x0, 0, zr1 - 0.12), (x1, 0, zr1 - 0.12), (x1, sgn * yw, zr0 - 0.12), (x0, sgn * yw, zr0 - 0.12)]
        mb.face(top if sgn < 0 else top[::-1], M["roof"])
        mb.face(bot[::-1] if sgn < 0 else bot, M["canopy_under"])
        mb.box(x0, sgn * yw - 0.15, zr0 - 0.35, x1, sgn * yw + 0.15, zr0 + 0.02, M["steel_d"])
        for k in (0.25, 0.6):
            y = sgn * yw * k
            z = zr1 - 0.12 - (zr1 - zr0) * k - 0.03
            mb.box(x0 + 0.4, y - 0.06, z - 0.05, x1 - 0.4, y + 0.06, z, M["light_dim"])
    mb.box(-0.12, -yw, 4.0, 0.12, yw, 4.35, M["steel_d"])
    return master(mb, "KIT_Canopy_Bay9", "地面站雨棚模块", "Structure", [BAY, 13.8, 0.9], "steel deck canopy on a central beam line")


def kit_canopy_post():
    mb = G.MB("KIT_Canopy_Post")
    mb.box(-0.15, -0.15, 0.0, 0.15, 0.15, 4.36, M["steel_d"])
    mb.box(-0.22, -0.22, 0.0, 0.22, 0.22, 0.12, M["steel"])
    return master(mb, "KIT_Canopy_Post", "雨棚钢柱", "Column", [0.3, 0.3, 4.36], "")


# ================================================================== KIT: props
def kit_bench():
    """Stainless 4-seat bench (seat h 0.45 m), front faces -Y."""
    mb = G.MB("KIT_Bench_Stainless_4Seat")
    L = 1.90
    for sx in (-0.80, 0.80):                                       # 2 plate legs
        mb.box(sx - 0.03, -0.20, 0.0, sx + 0.03, 0.22, 0.04, M["steel"])
        mb.box(sx - 0.02, -0.02, 0.04, sx + 0.02, 0.06, 0.36, M["steel"])
    mb.box(-L / 2, -0.04, 0.36, L / 2, 0.08, 0.41, M["steel"])     # beam
    seat_w, gap = 0.445, 0.03
    for i in range(4):
        xa = -L / 2 + 0.01 + i * (seat_w + gap); xb = xa + seat_w
        prof = [(-0.23, 0.455), (-0.20, 0.445), (0.10, 0.435), (0.18, 0.445), (0.20, 0.47), (0.24, 0.86), (0.255, 0.86), (0.215, 0.47), (0.19, 0.43), (0.10, 0.418), (-0.20, 0.428), (-0.235, 0.44)]
        n = len(prof)
        for k in range(n):
            a = prof[k]; b = prof[(k + 1) % n]
            mb.face([(xa, a[0], a[1]), (xa, b[0], b[1]), (xb, b[0], b[1]), (xb, a[0], a[1])], M["steel_b"])
        mb.face([(xa, p[0], p[1]) for p in prof][::-1], M["steel_b"])
        mb.face([(xb, p[0], p[1]) for p in prof], M["steel_b"])
    ob = master(mb, "KIT_Bench_Stainless_4Seat", "不锈钢候车长椅(4座)", "Prop", [1.90, 0.50, 0.86], "seat height 0.45 m, brushed stainless shells on beam + 2 plate legs")
    return ob


def kit_bin():
    mb = G.MB("KIT_Bin_Stainless")
    mb.cylinder(0, 0, 0.0, 0.78, 0.19, 12, M["steel_b"])
    mb.cylinder(0, 0, 0.78, 0.84, 0.20, 12, M["steel"], cap_top=True)
    mb.box(-0.10, -0.205, 0.66, 0.10, -0.19, 0.74, M["steel_d"])
    return master(mb, "KIT_Bin_Stainless", "不锈钢垃圾桶", "Prop", [0.40, 0.40, 0.84], "")


def canopy_under(y):
    """Ground variant: Z of the canopy underside at world Y (deck slopes from 4.73 at the ridge to 4.43 at the eaves), +2 cm embed."""
    return 4.85 - 0.12 - 0.30 * min(abs(y), 6.9) / 6.9 + 0.02


def sign_box(mb, w, h, d, front_m, back_m, zc, axis="x", top=None):
    """Double-sided hanging light box centred at origin (Z=zc); faces normal -X (front) / +X (back).
    top: hanger top Z, a number or a function of local Y (default: suspended ceiling Z_CEIL)."""
    x0, x1 = -d / 2, d / 2
    y0, y1 = -w / 2, w / 2
    z0, z1 = zc - h / 2, zc + h / 2
    mb.box(x0, y0 - 0.03, z0 - 0.03, x1, y1 + 0.03, z1 + 0.03, M["signbox"], faces={"-y", "+y", "-z", "+z"})
    # front (normal -X): u along -Y ; back (normal +X): u along +Y
    mb.quad_uv((x0 - 0.002, y1, z0), (x0 - 0.002, y0, z0), (x0 - 0.002, y0, z1), (x0 - 0.002, y1, z1), front_m)
    mb.quad_uv((x1 + 0.002, y0, z0), (x1 + 0.002, y1, z0), (x1 + 0.002, y1, z1), (x1 + 0.002, y0, z1), back_m)
    for yy in (y0 + 0.25, y1 - 0.25):                                # hangers
        zt = top(yy) if callable(top) else (top if top is not None else Z_CEIL)
        mb.box(-0.015, yy - 0.015, z1 + 0.03, 0.015, yy + 0.015, zt, M["steel"], faces={"-x", "+x", "-y", "+y"})


def kit_signs():
    out = {}
    W, H = 2.60, 0.40
    # on the ground variant hangers must reach the sloping canopy, which depends on where the kit is placed (world Y)
    hang = (lambda yp: (lambda yy: canopy_under(yp + yy))) if GROUND else (lambda yp: None)
    for nm, f, b, zh, yp in (("SM_SignDir_ToGZEast", "dir_AR", "dir_AL", "吊挂导向牌-往广州东站", -4.45), ("SM_SignDir_ToXilang", "dir_BL", "dir_BR", "吊挂导向牌-往西塱", 4.45)):
        mb = G.MB(nm); sign_box(mb, W, H, 0.12, M[f], M[b], 2.62, top=hang(yp))
        out[nm] = master(mb, nm, zh, "Signage", [0.12, W, H], "double-sided light box, bottom at Z=2.42 (>2.2 m clearance)")
    mb = G.MB("SM_SignExit"); sign_box(mb, W, H, 0.12, M["exit"], M["exit"], 2.62, top=hang(0.0))
    out["exit"] = master(mb, "SM_SignExit", "吊挂出口导向牌", "Signage", [0.12, W, H], "")
    mb = G.MB("SM_PIS_Screen")
    sign_box(mb, 1.20, 0.30, 0.10, M["pis"], M["pis"], 2.55, top=hang(0.0))
    out["pis"] = master(mb, "SM_PIS_Screen", "PIS乘客信息屏(双面)", "Signage", [0.10, 1.2, 0.3], "")
    # wall light boxes (normal -Y local, mounted on +Y wall)
    mb = G.MB("SM_Wall_StationName")
    w, h = 3.2, 0.8
    mb.box(-w / 2 - 0.04, -0.08, 1.2 - 0.04, w / 2 + 0.04, 0.0, 1.2 + h + 0.04, M["signbox"], faces={"-x", "+x", "-z", "+z"})
    mb.quad_uv((-w / 2, -0.082, 1.2), (w / 2, -0.082, 1.2), (w / 2, -0.082, 1.2 + h), (-w / 2, -0.082, 1.2 + h), M["name"])
    out["name"] = master(mb, "SM_Wall_StationName", "轨行区侧墙站名灯箱", "Signage", [3.28, 0.08, 0.88], "readable through PSD glass")
    ads = []
    for i, am in enumerate(M["ads"]):
        nm = f"SM_Wall_AdBox_{i+1}"
        mb = G.MB(nm)
        w, h = 4.0, 1.5
        mb.box(-w / 2 - 0.05, -0.10, 0.75 - 0.05, w / 2 + 0.05, 0.0, 0.75 + h + 0.05, M["signbox"], faces={"-x", "+x", "-z", "+z", "-y"})
        mb.quad_uv((-w / 2, -0.102, 0.75), (w / 2, -0.102, 0.75), (w / 2, -0.102, 0.75 + h), (-w / 2, -0.102, 0.75 + h), am)
        ads.append(master(mb, nm, f"轨行区侧墙灯箱广告位{i+1}(公益)", "Signage", [4.1, 0.1, 1.6], "placeholder PSA poster"))
    out["ads"] = ads
    mb = G.MB("SM_PSD_LineMapPoster")
    mb.quad_uv((-0.43, -0.046, 0.55), (0.43, -0.046, 0.55), (0.43, -0.046, 1.84), (-0.43, -0.046, 1.84), M["map"])
    mb.box(-0.45, -0.044, 0.53, 0.45, -0.034, 1.86, M["signbox"], faces={"-y"})
    out["map"] = master(mb, "SM_PSD_LineMapPoster", "屏蔽门固定门线路图", "Signage", [0.9, 0.012, 1.33], "")
    if GROUND:
        # no trackside wall and no PSD header at an at-grade station: the name hangs under the canopy, placed rotated
        # 90 deg so the faces look at the tracks (front -Y, back +Y); hangers reach the canopy at |Y| = GROUND_NAME_Y
        mb = G.MB("SM_Hang_StationName")
        sign_box(mb, 3.2, 0.8, 0.12, M["name"], M["name"], 2.95, top=canopy_under(GROUND_NAME_Y))
        out["hang_name"] = master(mb, "SM_Hang_StationName", "雨棚下吊挂站名灯箱(双面)", "Signage", [0.12, 3.26, 0.86], "bottom at Z=2.52; place with rot_z=pi/2")
        # freestanding double-sided line map board (the PSD-mounted poster has nowhere to go behind half-height doors)
        mb = G.MB("SM_LineMap_Stand")
        for sx in (-1, 1):
            mb.box(sx * 0.46 - 0.02, -0.025, 0.0, sx * 0.46 + 0.02, 0.025, 1.98, M["steel"])
            mb.box(sx * 0.46 - 0.06, -0.24, 0.0, sx * 0.46 + 0.06, 0.24, 0.03, M["steel"])
        mb.box(-0.45, -0.02, 0.50, 0.45, 0.02, 1.90, M["signbox"])
        mb.quad_uv((-0.43, -0.022, 0.55), (0.43, -0.022, 0.55), (0.43, -0.022, 1.84), (-0.43, -0.022, 1.84), M["map"])
        mb.quad_uv((0.43, 0.022, 0.55), (-0.43, 0.022, 0.55), (-0.43, 0.022, 1.84), (0.43, 0.022, 1.84), M["map"])
        out["map_stand"] = master(mb, "SM_LineMap_Stand", "站台落地线路图立牌(双面)", "Signage", [1.04, 0.48, 1.98], "faces -Y/+Y")
    return out


# ================================================================== stair / escalator group (unique, whitebox)
def build_stair_group():
    c = C["07_Stair_Escalator"]
    Z_UP = 5.2
    ang = math.radians(30.0)
    xb0, xb1 = -4.8, -4.8 + Z_UP / math.tan(ang)          # incline start/end (4.207)
    def zs(x):
        return max(0.0, min(Z_UP, (x - xb0) * math.tan(ang)))
    objs = []
    for nm, ya, yb in (("SM_Escalator_Up", -2.25, -0.65), ("SM_Escalator_Down", 0.65, 2.25)):
        mb = G.MB(nm)
        s0, s1 = ya + 0.30, yb - 0.30                        # step band 1.0 m
        # steps surface (bottom landing, incline, top landing)
        xs = [-7.0, xb0 - 0.8, xb0, xb1, xb1 + 1.2, 7.4]
        for i in range(len(xs) - 1):
            p, q = xs[i], xs[i + 1]
            mb.face([(p, s0, zs(p) + 0.02), (q, s0, zs(q) + 0.02), (q, s1, zs(q) + 0.02), (p, s1, zs(p) + 0.02)], M["step"] if i in (2,) else M["steel"])
        # skirt + balustrade (glass) + handrail on both sides
        for yb_, sgn in ((s0, -1), (s1, 1)):
            yo = yb_ + sgn * 0.30
            for i in range(len(xs) - 1):
                p, q = xs[i], xs[i + 1]
                zp, zq = zs(p), zs(q)
                # inner skirt panel
                pts = [(p, yb_, zp + 0.02), (q, yb_, zq + 0.02), (q, yb_, zq + 0.12), (p, yb_, zp + 0.12)]
                mb.face(pts if sgn > 0 else pts[::-1], M["steel"])
                # deck (top of balustrade base)
                mb.face([(p, yb_, zp + 0.12), (q, yb_, zq + 0.12), (q, yo, zq + 0.12), (p, yo, zp + 0.12)][:: (-1 if sgn < 0 else 1)], M["steel_b"])
                # outer cladding to floor / truss bottom
                zb_p = max(0.0, zp - 1.1) if p > xb0 else 0.0
                zb_q = max(0.0, zq - 1.1) if q > xb0 else 0.0
                pts = [(p, yo, zb_p), (q, yo, zb_q), (q, yo, zq + 0.12), (p, yo, zp + 0.12)]
                mb.face(pts[::-1] if sgn > 0 else pts, M["steel_b"])
                # glass balustrade
                ym = (yb_ + yo) / 2
                mb.face([(p, ym, zp + 0.12), (q, ym, zq + 0.12), (q, ym, zq + 1.0), (p, ym, zp + 1.0)], M["glass"])
                # handrail
                hr = [(ym - 0.04, 0.98), (ym + 0.04, 0.98), (ym + 0.04, 1.06), (ym - 0.04, 1.06)]
                mb.face([(p, hr[0][0], zp + 1.0), (q, hr[0][0], zq + 1.0), (q, hr[0][0], zq + 1.08), (p, hr[0][0], zp + 1.08)], M["rubber"])
                mb.face([(p, hr[1][0], zp + 1.08), (q, hr[1][0], zq + 1.08), (q, hr[1][0], zq + 1.0), (p, hr[1][0], zp + 1.0)], M["rubber"])
                mb.face([(p, hr[0][0], zp + 1.08), (q, hr[0][0], zq + 1.08), (q, hr[1][0], zq + 1.08), (p, hr[1][0], zp + 1.08)], M["rubber"])
            # newel end (rounded handrail return approximated)
            mb.box(-7.0, min(yb_, yo), 0.0, -6.9, max(yb_, yo), 1.08, M["steel_b"])
        # truss underside
        mb.face([(xb0, s1 + 0.3, 0.0), (xb1, s1 + 0.3, Z_UP - 1.1), (xb1, s0 - 0.3, Z_UP - 1.1), (xb0, s0 - 0.3, 0.0)], M["steel_d"])
        ob = mb.build(c)
        G.tag(ob, asset_id=nm, name_zh="自动扶梯(上行)" if "Up" in nm else "自动扶梯(下行)", category="Stair", dims_m=[14.4, 1.6, Z_UP + 1.1])
        INFO[nm] = dict(zh=ob["name_zh"], cat="Stair", dims=[14.4, 1.6, Z_UP + 1.1], notes="30 deg, rise 5.2 m to concourse, 1.0 m step width")
        objs.append(ob)
    # fixed stair (26.57 deg, 150/300) with mid landing
    mb = G.MB("SM_Stair_Fixed")
    y0, y1 = -0.62, 0.62
    x = -6.0; z = 0.0
    seq = [18, "L", 17]
    for part in seq:
        if part == "L":
            mb.face([(x, y0, z), (x + 1.5, y0, z), (x + 1.5, y1, z), (x, y1, z)], M["stairs"])
            x += 1.5
            continue
        for i in range(part):
            mb.face([(x, y1, z), (x, y0, z), (x, y0, z + 0.15), (x, y1, z + 0.15)], M["stairs"])
            z += 0.15
            mb.face([(x, y0, z), (x + 0.30, y0, z), (x + 0.30, y1, z), (x, y1, z)], M["stairs"])
            x += 0.30
    # side stringers
    for yy, fl in ((y0 - 0.03, False), (y1 + 0.03, True)):
        pts = [(-6.0, yy, 0.0), (x, yy, z - 0.3), (x, yy, z + 0.05), (-6.0, yy, 0.15)]
        mb.face(pts[::-1] if fl else pts, M["steel_d"])
    ob = mb.build(c)
    G.tag(ob, asset_id="SM_Stair_Fixed", name_zh="楼梯(150/300, 中间休息平台)", category="Stair", dims_m=[round(x + 6.0, 2), 1.24, 5.25])
    INFO["SM_Stair_Fixed"] = dict(zh="楼梯(150/300, 中间休息平台)", cat="Stair", dims=[round(x + 6.0, 2), 1.24, 5.25], notes="35 risers")
    objs.append(ob)
    # concourse slab + bright concourse ceiling seen through the void
    mb = G.MB("SM_Concourse_Slab")
    vx0, vx1, vy0, vy1 = -1.2, 7.5, -2.3, 2.3
    zt, zb = Z_UP, Z_UP - 0.8
    for zz, up in ((zt, True), (zb, False)):
        outer = [(-12.0, -10.0), (12.0, -10.0), (12.0, 10.0), (-12.0, 10.0)]
        hole = [(vx0, vy0), (vx0, vy1), (vx1, vy1), (vx1, vy0)]
        mb.cap(outer, zz, M["floor"] if up else M["soffit"], up=up, holes=[hole])
    for (a, b) in (((vx0, vy0), (vx1, vy0)), ((vx1, vy0), (vx1, vy1)), ((vx1, vy1), (vx0, vy1)), ((vx0, vy1), (vx0, vy0))):
        mb.face([(a[0], a[1], zb), (b[0], b[1], zb), (b[0], b[1], zt), (a[0], a[1], zt)], M["paint"])
    mb.face([(-12, -10, Z_UP + 3.4), (-12, 10, Z_UP + 3.4), (12, 10, Z_UP + 3.4), (12, -10, Z_UP + 3.4)], M["concourse"])
    ob = mb.build(C["01_Structure"])
    G.tag(ob, asset_id="SM_Concourse_Slab", name_zh="站厅层楼板(示意)", category="Structure")
    INFO["SM_Concourse_Slab"] = dict(zh="站厅层楼板(示意)", cat="Structure", dims=[24, 20, 4.2], notes="context only, light source through void")
    return objs


# ================================================================== end walls
def build_end_walls():
    for sx, nm in ((-1, "SM_EndWall_West"), (1, "SM_EndWall_East")):
        mb = G.MB(nm)
        x = sx * X_END
        pts = [(x, -PL_HW, 0), (x, PL_HW, 0), (x, PL_HW, Z_CEIL), (x, -PL_HW, Z_CEIL)]
        mb.face(pts[::-1] if sx > 0 else pts, M["wall"])
        # staff door + fire cabinet blocks
        d0, d1 = -0.6, 0.6
        xx = x - sx * 0.02
        pts = [(xx, d0, 0), (xx, d1, 0), (xx, d1, 2.2), (xx, d0, 2.2)]
        mb.face(pts[::-1] if sx > 0 else pts, M["door_steel"])
        mb.box(min(x, x - sx * 0.25), 2.6, 0.8, max(x, x - sx * 0.25), 3.4, 2.0, M["paint"])
        # trackway tunnel portal frame (dark) beyond the PSD line on both tracks
        ob = mb.build(C["01_Structure"])
        G.tag(ob, asset_id=nm, name_zh="站台端墙(设备区门)", category="Structure", dims_m=[0.25, 12.0, Z_CEIL])
    INFO["SM_EndWall_West"] = INFO["SM_EndWall_East"] = dict(zh="站台端墙(设备区门)", cat="Structure", dims=[0.25, 12.0, 3.2], notes="")


# ================================================================== build kits
k_slab = kit_platform_bay()
k_ceil, ceil_void = kit_ceiling()
k_track = kit_trackway()
k_col = kit_column()
k_door = {s: kit_psd_door(s) for s in ("A", "B")}
k_leaf = kit_psd_leaf()
k_fix = {w: kit_psd_fixed(w) for w in (2.2, 2.4, 2.7)}
k_emg = kit_psd_fixed(2.4, emergency=True)
k_end = kit_psd_enddoor()
if GROUND:
    k_pe_door, k_pe_leaf, k_pe_fix = kit_pedge()
    k_track_g = kit_trackway_ground()
    k_canopy = kit_canopy()
    k_post = kit_canopy_post()
k_bench = kit_bench()
k_bin = kit_bin()
k_sign = kit_signs()

# ================================================================== placement
inst = G.instance
for i in range(N_BAYS):
    xc = -X_END + BAY / 2 + i * BAY
    inst(k_slab, f"Platform_Bay_{i+1:02d}", (xc, 0, 0), c=C["01_Structure"])
    if not (-BAY <= xc <= BAY) and not GROUND:
        inst(k_ceil, f"Ceiling_Bay_{i+1:02d}", (xc, 0, 0), c=C["01_Structure"])
    if GROUND and abs(xc) > 12.0:
        inst(k_canopy, f"Canopy_Bay_{i+1:02d}", (xc, 0, 0), c=C["01_Structure"])
# trackway extends 3 bays into each tunnel mouth
for i in range(-3, N_BAYS + 3):
    xc = -X_END + BAY / 2 + i * BAY
    kt = k_track_g if GROUND else k_track
    inst(kt, f"Trackway_N_{i+4:02d}", (xc, TRACK_Y, 0), c=C["04_Track"])
    inst(kt, f"Trackway_S_{i+4:02d}", (xc, -TRACK_Y, 0), rot_z=math.pi, c=C["04_Track"])
# columns
ci = 0
for i in range(N_BAYS):
    xc = -X_END + BAY / 2 + i * BAY
    for sy in (-1, 1):
        ci += 1
        if GROUND:
            if abs(xc) > 12.0 and sy > 0:
                inst(k_post, f"Column_C_{i+1:02d}", (xc - BAY / 2 + 0.2, 0.0, 0), c=C["02_Columns"])
        else:
            inst(k_col, f"Column_{'S' if sy < 0 else 'N'}_{i+1:02d}", (xc, sy * COL_Y, 0), c=C["02_Columns"])

# PSD: +Y side (N, trains to 西塱, header B) no rotation; -Y side (S, to 广州东站, header A) rotated pi
psd_objs = []
def place_psd(side):
    sy = 1 if side == "N" else -1
    rz = 0.0 if side == "N" else math.pi
    hdr = "B" if side == "N" else "A"
    y = sy * PSD_Y
    for di, dx in enumerate(DOORS):
        psd_objs.append(inst(k_door[hdr], f"PSD_{side}_Door_{di//5+1}-{di%5+1}", (dx, y, 0), rot_z=rz, c=C["03_PSD"]))
        op = 0.98 if (WITH_TRAIN and side == "S") else 0.0
        for lr, sx in (("L", -1), ("R", 1)):
            psd_objs.append(inst(k_leaf, f"PSD_{side}_Door_{di//5+1}-{di%5+1}_{lr}", (dx + sx * (0.5 + op), y, 0), rot_z=rz, c=C["03_PSD"]))
    for di in range(len(DOORS) - 1):
        a, b = DOORS[di], DOORS[di + 1]
        w = round(b - a - 2.2, 3)
        xc = (a + b) / 2
        car, pos = di // 5, di % 5
        if pos == 1:
            k = k_emg
        else:
            k = k_fix[2.4 if abs(w - 2.4) < 0.01 else 2.2]
        psd_objs.append(inst(k, f"PSD_{side}_Panel_{di+1:02d}", (xc, y, 0), rot_z=rz, c=C["03_PSD"]))
        if pos == 2:
            # line map poster on platform side of this fixed panel
            inst(k_sign["map"], f"Sign_{side}_LineMap_{car+1}", (xc + 0.6 * (1 if side == 'N' else -1), y, 0), rot_z=rz, c=C["06_Signage"])
    for sx in (-1, 1):
        first = DOORS[0] if sx < 0 else DOORS[-1]
        edge = first + sx * 1.1
        xc = (edge + sx * EFF_HALF) / 2
        psd_objs.append(inst(k_fix[2.7], f"PSD_{side}_EndPanel_{'W' if sx < 0 else 'E'}", (xc, y, 0), rot_z=rz, c=C["03_PSD"]))
        psd_objs.append(inst(k_end, f"PSD_{side}_EndDoor_{'W' if sx < 0 else 'E'}", (sx * (EFF_HALF + 1.0), y, 0), rot_z=rz, c=C["03_PSD"]))

def place_pedge(side):
    sy = 1 if side == "N" else -1
    rz = 0.0 if side == "N" else math.pi
    y = sy * (PL_HW - 0.25)
    for di, dx in enumerate(DOORS):
        psd_objs.append(inst(k_pe_door, f"PSD_{side}_Door_{di//5+1}-{di%5+1}", (dx, y, 0), rot_z=rz, c=C["03_PSD"]))
        op = 0.98 if (WITH_TRAIN and side == "S") else 0.0
        for lr, sx in (("L", -1), ("R", 1)):
            psd_objs.append(inst(k_pe_leaf, f"PSD_{side}_Door_{di//5+1}-{di%5+1}_{lr}", (dx + sx * (0.5 + op), y, 0), rot_z=rz, c=C["03_PSD"]))
    edges = [-EFF_HALF] + [v for dx in DOORS for v in (dx - 1.12, dx + 1.12)] + [EFF_HALF]
    for k in range(0, len(edges), 2):
        a, b = edges[k], edges[k + 1]
        if b - a > 0.05:
            psd_objs.append(inst(k_pe_fix, f"PSD_{side}_Panel_{k//2+1:02d}", ((a + b) / 2, y, 0), rot_z=rz, c=C["03_PSD"], scale=(b - a, 1, 1)))


if GROUND:
    place_pedge("N"); place_pedge("S")
else:
    place_psd("N"); place_psd("S")

# floor door markings (decals) in front of each sliding door
mb = G.MB("SM_Floor_DoorMarkings")
for sy in (-1, 1):
    for dx in DOORS:
        y_in, y_out = sy * 3.95, sy * 5.15
        if sy > 0:
            mb.quad_uv((dx - 1.2, y_in, 0.004), (dx + 1.2, y_in, 0.004), (dx + 1.2, y_out, 0.004), (dx - 1.2, y_out, 0.004), M["decal"])
        else:
            mb.quad_uv((dx + 1.2, y_in, 0.004), (dx - 1.2, y_in, 0.004), (dx - 1.2, y_out, 0.004), (dx + 1.2, y_out, 0.004), M["decal"],
                       uv=((0, 0), (1, 0), (1, 1), (0, 1)))
dm = mb.build(C["06_Signage"])
# flip winding for -Y set so normals face up
bm = bmesh.new(); bm.from_mesh(dm.data)
for f in bm.faces:
    if f.normal.z < 0:
        f.normal_flip()
bm.to_mesh(dm.data); bm.free()
G.tag(dm, asset_id="SM_Floor_DoorMarkings", name_zh="候车地面导向标线(先下后上)", category="Signage")
INFO["SM_Floor_DoorMarkings"] = dict(zh="候车地面导向标线(先下后上)", cat="Signage", dims=[2.4, 1.2, 0.0], notes="60 decal quads, z+4 mm")

# trackside wall signage: station name every 18 m, ad boxes between (on both walls)
for i in (range(N_BAYS) if not GROUND else []):
    xc = -X_END + BAY / 2 + i * BAY
    for side, sy, rz in (("N", 1, 0.0), ("S", -1, math.pi)):
        if i % 2 == 0:
            inst(k_sign["name"], f"Sign_{side}_WallName_{i+1:02d}", (xc, sy * WALL_Y, 0), rot_z=rz, c=C["06_Signage"])
        else:
            inst(k_sign["ads"][(i // 2 + (0 if side == 'N' else 2)) % 5], f"Sign_{side}_AdBox_{i+1:02d}", (xc, sy * WALL_Y, 0), rot_z=rz, c=C["06_Signage"])
# hanging direction signs over the side passages, exit signs & PIS over the centre zone
for x in (-40.5, -13.0, 13.0, 40.5):
    inst(k_sign["SM_SignDir_ToGZEast"], f"Sign_Dir_ToGZEast_{x:+.0f}", (x, -4.45, 0), c=C["06_Signage"])
    inst(k_sign["SM_SignDir_ToXilang"], f"Sign_Dir_ToXilang_{x:+.0f}", (x, 4.45, 0), c=C["06_Signage"])
for x in (-12.0, 12.0, -49.5, 49.5):
    inst(k_sign["exit"], f"Sign_Exit_{x:+.0f}", (x, 0, 0), c=C["06_Signage"])
for x in (-27.0, 27.0, -58.5, 58.5):
    inst(k_sign["pis"], f"Sign_PIS_{x:+.0f}", (x, 0.0, 0), c=C["06_Signage"])
if GROUND:
    for x in GROUND_NAME_X:
        for side, sy in (("N", 1), ("S", -1)):
            inst(k_sign["hang_name"], f"Sign_{side}_HangName_{x:+.0f}", (x, sy * GROUND_NAME_Y, 0), rot_z=math.pi / 2, c=C["06_Signage"])
    for x in GROUND_MAP_X:
        inst(k_sign["map_stand"], f"Sign_LineMapStand_{x:+.0f}", (x, 0.0, 0), c=C["06_Signage"])

# benches back-to-back on the centre line, bins beside columns
for x in (-58.5, -40.5, -22.5, 22.5, 40.5, 58.5):
    inst(k_bench, f"Bench_S_{x:+.0f}", (x, -0.30, 0), rot_z=0.0, c=C["05_Props"])
    inst(k_bench, f"Bench_N_{x:+.0f}", (x, 0.30, 0), rot_z=math.pi, c=C["05_Props"])
for x in (-31.5, 31.5, -49.5, 49.5):
    for sy in (-1, 1):
        inst(k_bin, f"Bin_{'S' if sy < 0 else 'N'}_{x:+.0f}", (x + 0.75, sy * COL_Y, 0), c=C["05_Props"])

stair_objs = build_stair_group()
if not GROUND:
    build_end_walls()

# ================================================================== people (scale reference, far from cameras)
people_m = []
specs = [("A", 1.76, 1.05, "stand", "cloth_d", "denim", True), ("B", 1.63, 0.92, "walk", "cloth_l", "cloth_d", False),
         ("C", 1.70, 1.0, "walk2", "cloth_m", "cloth_d", True), ("D", 1.58, 0.9, "stand", "cloth_d", "cloth_m", False),
         ("E", 1.81, 1.08, "walk", "denim", "cloth_d", False), ("F", 1.67, 0.95, "stand", "cloth_l", "denim", True)]
for nm, h, b, pose, cl, pa, bag in specs:
    mb = G.human_mesh(f"KIT_Human_{nm}", h, b, pose, M[cl], M[pa], M["skin"], M["hair"], bag)
    people_m.append(master(mb, f"KIT_Human_{nm}", f"尺度参照人物{nm}({h:.2f}m)", "People", [0.45, 0.35, h], "low-poly scale reference only"))
people = [  # (variant, x, y, facing dx, dy)
    (0, 30.0, 4.6, 0, 1), (1, 36.5, 3.6, 1, 0), (2, 46.0, 4.9, -1, 0.2), (3, 52.0, 4.4, 0, 1), (4, 63.0, 3.8, -1, 0),
    (5, 24.0, -4.7, 0, -1), (0, 33.0, -3.9, -1, 0), (2, 44.5, -4.6, 1, 0), (1, 18.5, 1.3, 1, 0.1), (3, 22.0, -0.95, 0, -1),
    (4, -24.0, 4.2, 1, 0), (5, -35.0, -4.5, 0, -1), (0, -46.0, 4.8, 0, 1), (2, -52.0, -3.8, 1, 0), (1, -16.0, -4.1, -1, 0),
    (3, 58.0, -4.6, 0, -1), (4, 67.0, 0.5, -1, 0), (5, -60.0, 1.0, 1, 0)]
CAM_XY = [(-27.0, 4.35), (-8.2, 1.6), (15.5, -1.9), (-7.4, -3.4), (-11.4, -7.1), (-30.0, -1.2)]
people = [pp for pp in people if min(math.dist((pp[1], pp[2]), c) for c in CAM_XY) > 14.0]
for k, (v, x, y, dx, dy) in enumerate(people):
    inst(people_m[v], f"Human_{k+1:02d}", (x, y, 0), rot_z=math.atan2(dx, -dy), c=C["08_People_ScaleRef"])

# ================================================================== lighting / world
world = bpy.data.worlds.new("W_Underground")
scn.world = world
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Color"].default_value = (0.012, 0.012, 0.013, 1.0); bg.inputs["Strength"].default_value = 1.0
if GROUND:
    nt = world.node_tree
    sky = nt.nodes.new("ShaderNodeTexSky")
    for attr, val in (("sun_elevation", math.radians(38)), ("sun_rotation", math.radians(210)), ("altitude", 30.0),
                      ("air_density", 2.2), ("dust_density", 4.0), ("ozone_density", 1.0)):
        try:
            setattr(sky, attr, val)
        except Exception:
            pass
    nt.links.new(sky.outputs[0], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.22
    sund = bpy.data.lights.new("L_Sun", "SUN"); sund.energy = 2.6; sund.angle = math.radians(1.2); sund.color = (1.0, 0.96, 0.9)
    suno = bpy.data.objects.new("L_Sun", sund); suno.rotation_euler = (math.radians(52), 0, math.radians(210)); C["09_Lighting"].objects.link(suno)
    gm = G.MB("SM_Ground_Context")
    gm.box(-260, -120, Z_BED - 0.2, 260, -TRACK_Y - 3.6, Z_BED - 0.05, M["ground"], faces={"+z"})
    gm.box(-260, TRACK_Y + 3.6, Z_BED - 0.2, 260, 120, Z_BED - 0.05, M["ground"], faces={"+z"})
    gm.box(-150, 30, Z_BED, 60, 110, Z_BED + 10.0, M["roof"])            # depot maintenance shed (context)
    gm.box(-60, -95, Z_BED, 40, -60, Z_BED + 22.0, M["conc"])
    gm.box(60, -110, Z_BED, 140, -70, Z_BED + 40.0, M["conc"])
    for i in range(-6, 7):                                                 # catenary masts + cantilevers
        x = i * 27.0
        for sy in (-1, 1):
            gm.box(x - 0.15, sy * (TRACK_Y + 2.4) - 0.15, Z_BED, x + 0.15, sy * (TRACK_Y + 2.4) + 0.15, Z_RAIL + 7.0, M["steel_d"])
            ya, yb = sorted((sy * (TRACK_Y + 2.4), sy * (TRACK_Y - 0.5)))
            gm.box(x - 0.05, ya, Z_RAIL + 6.2, x + 0.05, yb, Z_RAIL + 6.35, M["steel_d"])
    gm.build(C["01_Structure"])
# fill area lights under each ceiling trough segment group (render helpers, not exported)
for y in ((-4.2, 0.0, 4.2) if not GROUND else ()):
    for i in range(8):
        x = -X_END + 9.0 + i * 18.0
        if abs(x) < 9 and abs(y) < 1:
            continue
        ld = bpy.data.lights.new(f"L_Fill_{y:+.1f}_{i}", "AREA")
        ld.shape = "RECTANGLE"; ld.size = 16.0; ld.size_y = 0.3; ld.energy = 260.0
        ld.color = (1.0, 0.97, 0.92)
        lo = bpy.data.objects.new(ld.name, ld); lo.location = (x, y, Z_CEIL - 0.02)
        try:
            lo.visible_camera = False; lo.visible_glossy = False
        except Exception:
            pass
        C["09_Lighting"].objects.link(lo)

# ================================================================== cameras (first person, eye 1.60 m)
EYE = 1.60
cams = {
    "CAM_P01_AlongPlatform": dict(loc=(-27.0, 4.35, EYE), look=(10.0, 3.1, EYE - 0.05), lens=22),
    "CAM_P02_PSD_Oblique": dict(loc=(-8.2, 1.6, EYE), look=(-17.0, 5.9, EYE + 0.12), lens=24),
    "CAM_P03_Bench_Column": dict(loc=(15.5, -1.9, EYE), look=(32.0, -5.2, EYE - 0.15), lens=24),
    "CAM_P04_StairLanding": dict(loc=(-7.4, -3.4, EYE), look=(-40.0, -1.0, EYE - 0.02), lens=22),
}
for nm, cd in cams.items():
    cam = G.camera(nm, cd["loc"], look_at=cd["look"], lens=cd["lens"], c=C["10_Cameras"])
scn.camera = bpy.data.objects["CAM_P01_AlongPlatform"]

G.set_cycles(scn, samples=160, w=1920, h=1080, threshold=0.015, look="AgX - Medium Low Contrast", exposure=0.0)
G.setup_grade(scn, saturation=0.82)

# ================================================================== anchors for the web (docs/ASSETS.md section 4)
C["ANCH"] = G.coll("11_Anchors_Web")
def anchor(name, loc, facing=(0.0, 1.0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SINGLE_ARROW"; e.empty_display_size = 0.6
    e.location = loc
    e.rotation_euler = (0.0, 0.0, math.atan2(-facing[0], facing[1]))   # local +Y = facing
    C["ANCH"].objects.link(e)
    return e
CAR3_DOOR3 = DOORS[2 * 5 + 2]
anchor("SPAWN_TrainDoor_S", (CAR3_DOOR3, -TRACK_Y + 0.55, 0.05), (0, 1))
anchor("ANCHOR_ExitBoard", (-8.9, 0.0, 0.0), (1, 0))
anchor("ANCHOR_Escalator", (-7.9, -1.45, 0.0), (-1, 0))
anchor("ANCHOR_Board_S", (DOORS[17], -PSD_Y + 0.8, 0.0), (0, -1))
anchor("ANCHOR_Board_N", (DOORS[12], PSD_Y - 0.8, 0.0), (0, 1))
anchor("TRAIN_S", (0.0, -TRACK_Y, Z_RAIL), (1, 0))
anchor("TRAIN_N", (0.0, TRACK_Y, Z_RAIL), (-1, 0))
anchor("NPC_Staff_01", (-10.6, 1.9, 0.0), (1, -0.4))
for k, (v, x, y, dx, dy) in enumerate(people):
    anchor(f"PED_{k+1:02d}", (x, y, 0.0), (dx, dy))

if WITH_TRAIN:
    import train_lib as T
    importlib.reload(T)
    C["TRAIN"] = G.coll("12_Train")
    C["TRAIN_KIT"] = G.coll("98_Train_KIT", exclude=True, hide_render=True)
    tr = T.build_train(C["TRAIN"], C["TRAIN_KIT"], prefix="Train_S", interior_car=2, open_doors=1.0, station_key=STATION)
    tr.location = (0.0, -TRACK_Y, Z_RAIL)
    # interior lights for the stills (car 3)
    for x in (-17.0, -11.4, -5.8):
        ld = bpy.data.lights.new(f"L_Train_{x}", "AREA"); ld.shape = "RECTANGLE"; ld.size = 4.5; ld.size_y = 0.2; ld.energy = 90.0
        ld.color = (0.97, 0.98, 1.0)
        lo = bpy.data.objects.new(ld.name, ld); lo.location = (x, -TRACK_Y, Z_RAIL + 1.13 + 2.05)
        try:
            lo.visible_camera = False; lo.visible_glossy = False
        except Exception:
            pass
        C["09_Lighting"].objects.link(lo)
    G.camera("CAM_P05_InTrain_ToPlatform", (CAR3_DOOR3 + 1.9, -TRACK_Y - 0.35, 1.13 + Z_RAIL + 1.60), look_at=(CAR3_DOOR3 - 0.6, -1.5, 1.40), lens=24, c=C["10_Cameras"])
    # extra interior fill so the car reads as lit (stills only)
    for x in (-15.0, -8.0):
        pl = bpy.data.lights.new(f"L_TrainFill_{x}", "POINT"); pl.energy = 60; pl.shadow_soft_size = 0.5
        po = bpy.data.objects.new(pl.name, pl); po.location = (x, -TRACK_Y, Z_RAIL + 1.13 + 1.9)
        C["09_Lighting"].objects.link(po)
    G.camera("CAM_P06_TrainBehindPSD", (-30.0, -1.2, EYE), look_at=(-19.0, -6.4, EYE + 0.05), lens=26, c=C["10_Cameras"])

# ================================================================== collision proxies (+ JSON)
col_items = []
def col_box(name, x0, y0, z0, x1, y1, z1, kind="block"):
    mb = G.MB(name); mb.box(x0, y0, z0, x1, y1, z1, M["closure"])
    ob = mb.build(C["COL"])
    ob.display_type = "WIRE"; ob.hide_render = True
    ob["collision"] = kind
    col_items.append(dict(name=name, kind=kind, shape="box", min=[round(x0, 3), round(y0, 3), round(z0, 3)], max=[round(x1, 3), round(y1, 3), round(z1, 3)]))
    return ob

col_box("COL_Floor_Walkable", -X_END, -5.76, -0.10, X_END, 5.76, 0.0, "walkable")
col_box("COL_PSD_N", -X_END, PSD_Y - 0.12, 0.0, X_END, PSD_Y + 0.12, Z_CEIL, "wall")
col_box("COL_PSD_S", -X_END, -PSD_Y - 0.12, 0.0, X_END, -PSD_Y + 0.12, Z_CEIL, "wall")
col_box("COL_EndWall_W", -X_END - 0.3, -PL_HW, 0.0, -X_END, PL_HW, Z_CEIL, "wall")
col_box("COL_EndWall_E", X_END, -PL_HW, 0.0, X_END + 0.3, PL_HW, Z_CEIL, "wall")
col_box("COL_Ceiling", -X_END, -PL_HW, Z_CEIL, X_END, PL_HW, Z_CEIL + 0.1, "ceiling")
col_box("COL_StairEscalatorGroup", -7.05, -2.30, 0.0, 7.4, 2.30, 5.2, "block")
for ob in list(C["02_Columns"].objects):
    x, y = ob.location.x, ob.location.y
    col_items.append(dict(name="COL_" + ob.name, kind="block", shape="cylinder", center=[round(x, 3), round(y, 3), 0.0], radius=COL_R + 0.02, height=Z_CEIL))
for ob in list(C["05_Props"].objects):
    x, y = ob.location.x, ob.location.y
    if ob.name.startswith("Bench"):
        col_items.append(dict(name="COL_" + ob.name, kind="block", shape="box", min=[round(x - 0.97, 3), round(y - 0.26, 3), 0.0], max=[round(x + 0.97, 3), round(y + 0.26, 3), 0.9]))
    else:
        col_items.append(dict(name="COL_" + ob.name, kind="block", shape="cylinder", center=[round(x, 3), round(y, 3), 0.0], radius=0.21, height=0.84))
for ob in list(C["06_Signage"].objects):
    if ob.name.startswith("Sign_LineMapStand"):
        x, y = ob.location.x, ob.location.y
        col_items.append(dict(name="COL_" + ob.name, kind="block", shape="box", min=[round(x - 0.53, 3), round(y - 0.25, 3), 0.0], max=[round(x + 0.53, 3), round(y + 0.25, 3), 2.0]))
# a merged low-poly collision mesh for engines that want one mesh (columns as 8-gons, benches as boxes)
mb = G.MB("COL_Props_Merged")
for it in col_items:
    if it["shape"] == "cylinder":
        cx, cy, _ = it["center"]
        mb.cylinder(cx, cy, 0.0, it["height"], it["radius"], 8, M["closure"], cap_top=True)
    elif it["name"].startswith(("COL_Bench", "COL_Sign_LineMapStand")):
        mb.box(*it["min"], *it["max"], M["closure"])
cm = mb.build(C["COL"]); cm.display_type = "WIRE"; cm.hide_render = True; cm["collision"] = "block"
for ob in C["COL"].objects:
    ob.visible_camera = False; ob.visible_shadow = False

coll_json = dict(
    scene="GZL1_Platform", station=STATION, units="metre",
    axes_blender="X along platform (+X to 广州东站), Y across, Z up; floor Z=0",
    axes_threejs="glTF/three.js: x = X, y = Z, z = -Y",
    player=dict(eye_height=EYE, capsule_radius=0.30, capsule_height=1.75, step_height=0.20),
    walkable_polygon_xy=[[-X_END + 0.3, -5.76 + 0.05], [X_END - 0.3, -5.76 + 0.05], [X_END - 0.3, 5.76 - 0.05], [-X_END + 0.3, 5.76 - 0.05]],
    colliders=col_items,
)
os.makedirs(os.path.join(G.ROOT, "docs"), exist_ok=True)
json.dump(coll_json, open(os.path.join(G.ROOT, "docs", "collision_platform.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)

# ================================================================== stats + save
def stats():
    tot = uniq = 0
    seen = set()
    for ob in scn.objects:
        if ob.type != "MESH" or ob.name.startswith("COL_"):
            continue
        if any(c.name == "99_KIT_Masters" for c in ob.users_collection):
            continue
        t = G.tri_count(ob)
        tot += t
        if ob.data.name not in seen:
            seen.add(ob.data.name); uniq += t
    return tot, uniq
tot, uniq = stats()
scn["tris_scene"] = tot; scn["tris_unique"] = uniq
json.dump(INFO, open(os.path.join(G.ROOT, "docs", "_platform_assets_info.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
print(f"@@STATS platform objects={len(scn.objects)} tris_scene={tot} tris_unique={uniq} doors={len(DOORS)} materials={len(bpy.data.materials)}")
if EXPORT:
    for o in scn.objects:
        o.select_set(False)
    skip = {"09_Lighting", "10_Cameras", "99_KIT_Masters", "12_Train", "98_Train_KIT"}
    for o in scn.objects:
        if any(c.name in skip for c in o.users_collection):
            continue
        o.select_set(True)
    os.makedirs(os.path.dirname(EXPORT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=EXPORT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_lights=False, export_cameras=False, export_extras=False)
    print("@@EXPORT", EXPORT, os.path.getsize(EXPORT))
if not NO_SAVE:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True, relative_remap=True)
    print("@@SAVED", OUT)
