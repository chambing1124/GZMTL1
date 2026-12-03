
import bpy, math
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
BASE = r"C:/Users/18312/GZL1_Project/web/scripts/"

def load(fn, name):
    src = open(BASE+fn, encoding="utf-8").read().split('print("@@JSON@@')[0]
    g = {"__name__": name}
    exec(compile(src, BASE+fn, "exec"), g)
    return g

gP = load("gx_podium.py", "pod")
gF = load("gx_frame.py", "frm")
gW = load("gx_wall.py", "wal")
gR = load("gx_roof.py", "oof")

sc = None
M = {}

def init(clear=True, scene="GX_SITE"):
    global sc, M
    sc = bpy.data.scenes.get(scene) or bpy.data.scenes.new(scene)
    if clear:
        for ob in list(sc.objects):
            bpy.data.objects.remove(ob, do_unlink=True)
        for nm in list(bpy.data.materials.keys()):
            if nm.startswith(("M3_", "M4_", "M5_", "GX_", "S_")):
                bpy.data.materials.remove(bpy.data.materials[nm])
    w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.52, 0.58, 0.64, 1)
    bg.inputs[1].default_value = 0.8
    sc.world = w
    if bpy.context.window:
        bpy.context.window.scene = sc
    M = {
        "tile": gR["mat"]("GX_Tile", (0.16, 0.17, 0.18), 0.85),
        "rib": gR["mat"]("GX_TileRib", (0.11, 0.12, 0.13), 0.9),
        "ridge": gR["mat"]("GX_Ridge", (0.07, 0.075, 0.08), 0.8),
        "red": gR["mat"]("GX_Red", (0.32, 0.045, 0.035), 0.6),
        "wall": gR["mat"]("GX_Wall", (0.82, 0.78, 0.68), 0.85),
        "stone": gR["mat"]("GX_Stone", (0.55, 0.53, 0.49), 0.9),
        "beam": gR["mat"]("GX_Beam", (0.10, 0.07, 0.05), 0.75),
        "rim": gR["mat"]("GX_Rim", (0.24, 0.10, 0.06), 0.7),
    }

def hall(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, over=4.2, lr=1.6, apron=None):
    gP["podium"](sc, tag+"P", 0.0, W+1.4, D+1.4, h=pod_h, steps=max(2, int(round(pod_h/0.17))), apron=apron)
    dz = (pod_h + 0.09) - 0.36
    gF["frame"](sc, tag+"F", 0.0, W, D, bays, hcol)
    ct = 0.22 + hcol
    gW["facade"](sc, tag+"W", 0.0, W, bays, D, doors, label, top=ct-0.58, y=-D/2+0.6+0.46)
    wmat = bpy.data.materials.get("M5_Wall"); stone = bpy.data.materials.get("M5_Stone")
    tf, tw = 0.36, ct-0.58
    gW["box"](sc, tag+"W_back", (W-1.2, 0.26, tw-tf), (0, D/2-1.06, (tf+tw)/2), wmat)
    for sgn in (-1, 1):
        gW["box"](sc, tag+"W_side%d" % sgn, (0.26, D-1.4, tw-tf), (sgn*(W/2-0.14), 0, (tf+tw)/2), wmat)
        gW["box"](sc, tag+"W_sdado%d" % sgn, (0.12, D-1.6, 0.34), (sgn*(W/2+0.02), 0, tf+0.17), stone)
    for ob in sc.objects:
        if ob.type == "MESH" and ob.name.startswith((tag+"F", tag+"W")):
            ob.location.z += dz
    eave = ct + 1.00 + dz
    gR["hall"](sc, tag+"R", 0.0, W, D, double, M, roof_only=True, eave_z=eave,
               gable_inset=gable, eave_drop=drop, eave_over=over, lower_rise=lr)

def join_hall(prefix):
    objs = [o for o in sc.objects if o.name.startswith(prefix) and o.type == "MESH"]
    groups = {}
    for o in objs:
        mn = o.data.materials[0].name if o.data.materials else "none"
        groups.setdefault(mn, []).append(o)
    for mn, grp in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in grp:
            o.select_set(True)
        bpy.context.view_layer.objects.active = grp[0]
        if len(grp) > 1:
            bpy.ops.object.join()
        bpy.context.view_layer.objects.active.name = prefix + "_" + mn

def place(prefix, cx, cy, rot_deg):
    objs = [o for o in sc.objects if o.name.startswith(prefix) and o.type == "MESH"]
    if not objs:
        return 0
    for o in objs:
        o.rotation_euler = (0, 0, math.radians(rot_deg))
    bpy.context.view_layer.update()
    pts = []
    for o in objs:
        for c in o.bound_box:
            pts.append(o.matrix_world @ Vector(c))
    mnx = min(p.x for p in pts); mxx = max(p.x for p in pts)
    mny = min(p.y for p in pts); mxy = max(p.y for p in pts)
    c0x, c0y = (mnx+mxx)/2.0, (mny+mxy)/2.0
    for o in objs:
        o.location.x += cx - c0x
        o.location.y += cy - c0y
    return len(objs)

def build(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, cx, cy, rot, over=4.2, lr=1.6, apron=None):
    hall(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, over=over, lr=lr, apron=apron)
    join_hall(tag)
    place(tag, cx, cy, rot)

def wall(tag, size, loc, h=3.6):
    wstone = bpy.data.materials.get("S_WallStone"); wtile = bpy.data.materials.get("S_WallTile")
    gF["box"](sc, tag, (size[0], size[1], h), (loc[0], loc[1], h/2), wstone)
    gF["box"](sc, tag+"_Cap", (size[0]+0.40, size[1]+0.40, 0.28), (loc[0], loc[1], h+0.14), wtile)
    gF["box"](sc, tag+"_Cap2", (size[0]+0.14, size[1]+0.14, 0.18), (loc[0], loc[1], h+0.36), wtile)
