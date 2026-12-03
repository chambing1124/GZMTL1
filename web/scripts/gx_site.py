
import bpy, math, json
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

SCENE = "GX_SITE"
sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
for ob in list(sc.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for nm in list(bpy.data.materials.keys()):
    if nm.startswith(("M3_", "M4_", "M5_", "GX_", "S_")):
        bpy.data.materials.remove(bpy.data.materials[nm])
w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.52, 0.58, 0.64, 1)
bg.inputs[1].default_value = 0.75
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
        j = bpy.context.view_layer.objects.active
        j.name = prefix + "_" + mn

def place(prefix, cx, cy, rot_deg):
    objs = [o for o in sc.objects if o.name.startswith(prefix)]
    if not objs:
        return 0
    e = bpy.data.objects.new("GRP_"+prefix, None); sc.collection.objects.link(e)
    e.location = (cx, cy, 0)
    e.rotation_euler = (0, 0, math.radians(rot_deg))
    for o in objs:
        o.parent = e
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.data.objects.remove(e, do_unlink=True)
    return len(objs)

def hall(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, over=4.2, lr=1.6):
    gP["podium"](sc, tag+"P", 0.0, W+1.4, D+1.4, h=pod_h, steps=max(2, int(round(pod_h/0.17))))
    dz = (pod_h + 0.09) - 0.36
    gF["frame"](sc, tag+"F", 0.0, W, D, bays, hcol)
    ct = 0.22 + hcol
    gW["facade"](sc, tag+"W", 0.0, W, bays, D, doors, label, top=ct-0.58, y=-D/2+0.6+0.46)
    wmat = bpy.data.materials.get("M5_Wall"); stone = bpy.data.materials.get("M5_Stone")
    wood = bpy.data.materials.get("M5_Wood"); glass = bpy.data.materials.get("M5_Glass_grid")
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
    return eave


# --- materials ---
grass = gF["mat"]("S_Grass", (0.42, 0.47, 0.33), 0.95)
lawn  = gF["mat"]("S_Lawn", (0.50, 0.58, 0.38), 0.95)
pave  = gF["mat"]("S_Pave", (0.72, 0.69, 0.62), 0.92)
road  = gF["mat"]("S_Road", (0.47, 0.28, 0.20), 0.95)
wstone = gF["mat"]("S_WallStone", (0.70, 0.69, 0.66), 0.92)
wtile  = gF["mat"]("S_WallTile", (0.26, 0.27, 0.28), 0.88)

gF["box"](sc, "S_Ground", (240, 200, 0.3), (0, 0, -0.15), grass)
gF["box"](sc, "S_Court", (86, 58, 0.16), (0, 0, -0.04), pave)

HX, HY, WH, WT = 42.0, 28.0, 3.4, 1.0

def wall(tag, size, loc, h=WH):
    gF["box"](sc, tag, (size[0], size[1], h), (loc[0], loc[1], h/2), wstone)
    gF["box"](sc, tag+"_Cap", (size[0]+0.36, size[1]+0.36, 0.26), (loc[0], loc[1], h+0.13), wtile)
    gF["box"](sc, tag+"_Cap2", (size[0]+0.12, size[1]+0.12, 0.16), (loc[0], loc[1], h+0.34), wtile)

# outer walls with a gate opening on the south (x -13..1)
wall("S_WallN", (2*HX+WT, WT, WH), (0, HY, 0))
wall("S_WallE", (WT, 2*HY+WT, WH), (HX, 0, 0))
wall("S_WallW", (WT, 2*HY+WT, WH), (-HX, 0, 0))
wall("S_WallS1", (24.0, WT, WH), (-30.0, -HY, 0))
wall("S_WallS2", (40.0, WT, WH), (22.0, -HY, 0))
# inner walls: transverse at y=-9 and y=+11, longitudinal at x=+15
wall("S_WallT1a", (26.0, 0.7, 2.9), (-23.0, -9.0, 0), 2.9)
wall("S_WallT1b", (14.0, 0.7, 2.9), (25.0, -9.0, 0), 2.9)
wall("S_WallT2a", (22.0, 0.7, 2.9), (-25.0, 11.0, 0), 2.9)
wall("S_WallT2b", (30.0, 0.7, 2.9), (18.0, 11.0, 0), 2.9)
wall("S_WallL1", (0.7, 20.0, 2.9), (15.0, 1.0, 0), 2.9)


# --- paths ---
gF["box"](sc, "S_RoadAxis", (6.5, 52.0, 0.09), (0, 1.0, 0.05), road)
gF["box"](sc, "S_RoadS", (32.0, 5.0, 0.09), (-14.0, -8.0, 0.05), road)
gF["box"](sc, "S_RoadN", (70.0, 5.0, 0.09), (0, 17.0, 0.05), road)
gF["box"](sc, "S_RoadW", (5.0, 26.0, 0.09), (-30.0, -4.0, 0.05), road)
gF["box"](sc, "S_RoadE", (5.0, 26.0, 0.09), (30.0, -4.0, 0.05), road)

# --- lawns ---
for i, (cx, cy, w, d) in enumerate((
    (-20.0, -18.0, 18.0, 12.0), (20.0, -18.0, 18.0, 12.0),
    (-20.0, 4.0, 16.0, 14.0), (20.0, 4.0, 16.0, 14.0),
    (-14.0, 22.0, 12.0, 6.0), (14.0, 22.0, 12.0, 6.0))):
    gF["box"](sc, "S_Lawn%d" % i, (w, d, 0.12), (cx, cy, 0.02), lawn)

# --- halls (each footprint checked against its eave envelope) ---
def build(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, cx, cy, rot, over=4.2, lr=1.6):
    hall(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, over=over, lr=lr)
    place(tag, cx, cy, rot)

build("A1", 14.0, 9.0, 3, 4.0, 0.95, [1], "光孝寺", False, 1.8, 0.45, 0.0, -24.0, 0)
build("A2", 24.0, 14.0, 5, 5.68, 1.20, [1, 2, 3], "大雄宝殿", True, 2.6, 0.85, 0.0, 4.0, 0, over=3.6, lr=2.3)
build("A3", 12.0, 8.0, 3, 3.8, 0.85, [1], "钟楼", False, 1.8, 0.45, -30.0, -16.0, -90)
build("A4", 12.0, 8.0, 3, 3.8, 0.85, [1], "鼓楼", False, 1.8, 0.45, -30.0, -2.0, -90)
build("A5", 11.0, 7.0, 3, 3.6, 0.75, [1], "观音殿", False, 1.8, 0.45, 30.0, -16.0, 90)
build("A6", 11.0, 7.0, 3, 3.6, 0.75, [1], "地藏殿", False, 1.8, 0.45, 30.0, -2.0, 90)
build("A7", 10.0, 6.5, 3, 3.4, 0.65, [1], "藏经阁", False, 1.8, 0.45, -30.0, 22.0, 0)
build("A8", 10.0, 6.5, 3, 3.4, 0.65, [1], "法堂", False, 1.8, 0.45, -10.0, 22.0, 0)
build("A9", 10.0, 6.5, 3, 3.4, 0.65, [1], "方丈室", False, 1.8, 0.45, 10.0, 22.0, 0)
build("A10", 10.0, 6.5, 3, 3.4, 0.65, [1], "客堂", False, 1.8, 0.45, 30.0, 22.0, 0)

# inner walls (clear of all halls)
wall("S_WallT1a", (16.0, 0.7, 2.9), (-34.0, -8.0, 0), 2.9)
wall("S_WallT1b", (16.0, 0.7, 2.9), (34.0, -8.0, 0), 2.9)
wall("S_WallT2a", (16.0, 0.7, 2.9), (-34.0, 16.0, 0), 2.9)
wall("S_WallT2b", (16.0, 0.7, 2.9), (34.0, 16.0, 0), 2.9)

cam_d = bpy.data.cameras.new("S_Cam"); cam_d.type = "ORTHO"
cam = bpy.data.objects.new("S_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
cam_d.ortho_scale = 132.0
tg = Vector((0, 0, 4))
cam.location = tg + Vector((0.62, -1.0, 0.80)).normalized()*300
cam.rotation_euler = (tg - cam.location).to_track_quat("-Z", "Y").to_euler()
sun_d = bpy.data.lights.new("S_Sun", "SUN"); sun_d.energy = 3.0; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("S_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(48), 0, math.radians(40))
fill_d = bpy.data.lights.new("S_Fill", "SUN"); fill_d.energy = 0.55
fill = bpy.data.objects.new("S_Fill", fill_d); sc.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
r = sc.render
r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.15
r.resolution_x, r.resolution_y = 1900, 1050
r.image_settings.file_format = "PNG"; r.film_transparent = False
r.filepath = OUT + "gx_site_aerial.png"
bpy.ops.render.render(write_still=True)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH")}))

grass = gF["mat"]("S_Grass", (0.44, 0.48, 0.34), 0.95)
lawn  = gF["mat"]("S_Lawn", (0.53, 0.60, 0.40), 0.95)
pave  = gF["mat"]("S_Pave", (0.74, 0.71, 0.64), 0.92)
road  = gF["mat"]("S_Road", (0.47, 0.28, 0.20), 0.95)
wstone = gF["mat"]("S_WallStone", (0.72, 0.71, 0.68), 0.92)
wtile  = gF["mat"]("S_WallTile", (0.26, 0.27, 0.28), 0.88)

HX, HY, WH, WT = 55.0, 37.0, 3.6, 1.1
gF["box"](sc, "S_Ground", (340, 280, 0.3), (0, 0, -0.15), grass)
gF["box"](sc, "S_Court", (114, 78, 0.16), (0, 0, -0.04), pave)

def wall(tag, size, loc, h=WH):
    gF["box"](sc, tag, (size[0], size[1], h), (loc[0], loc[1], h/2), wstone)
    gF["box"](sc, tag+"_Cap", (size[0]+0.40, size[1]+0.40, 0.28), (loc[0], loc[1], h+0.14), wtile)
    gF["box"](sc, tag+"_Cap2", (size[0]+0.14, size[1]+0.14, 0.18), (loc[0], loc[1], h+0.36), wtile)

wall("S_WallN", (2*HX+WT, WT, WH), (0, HY, 0))
wall("S_WallE", (WT, 2*HY+WT, WH), (HX, 0, 0))
wall("S_WallW", (WT, 2*HY+WT, WH), (-HX, 0, 0))
wall("S_WallS1", (46.0, WT, WH), (-32.0, -HY, 0))
wall("S_WallS2", (46.0, WT, WH), (32.0, -HY, 0))
wall("S_WallT_a", (34.0, 0.8, 3.0), (-38.0, 17.0, 0), 3.0)
wall("S_WallT_b", (34.0, 0.8, 3.0), (38.0, 17.0, 0), 3.0)

gF["box"](sc, "S_RoadAxis", (7.0, 48.0, 0.09), (0, -8.0, 0.05), road)
gF["box"](sc, "S_RoadCross", (94.0, 5.0, 0.09), (0, -12.0, 0.05), road)
gF["box"](sc, "S_RoadNorth", (94.0, 5.0, 0.09), (0, 21.0, 0.05), road)
gF["box"](sc, "S_RoadW", (5.0, 52.0, 0.09), (-24.0, -6.0, 0.05), road)
gF["box"](sc, "S_RoadE", (5.0, 52.0, 0.09), (24.0, -6.0, 0.05), road)

for i, (cx, cy, w, d) in enumerate((
    (-24.0, -22.0, 16.0, 10.0), (24.0, -22.0, 16.0, 10.0),
    (-24.0, 4.0, 14.0, 12.0), (24.0, 4.0, 14.0, 12.0),
    (-24.0, 28.0, 12.0, 6.0), (24.0, 28.0, 12.0, 6.0))):
    gF["box"](sc, "S_Lawn%d" % i, (w, d, 0.12), (cx, cy, 0.02), lawn)

def build(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, cx, cy, rot, over=4.2, lr=1.6):
    hall(tag, W, D, bays, hcol, pod_h, doors, label, double, gable, drop, over=over, lr=lr)
    join_hall(tag)
    place(tag, cx, cy, rot)

build("A1", 14.0, 9.0, 3, 4.0, 0.95, [1], "光孝寺", False, 1.8, 0.45, 0.0, -36.0, 0)
build("A2", 24.0, 14.0, 5, 5.68, 1.20, [1, 2, 3], "大雄宝殿", True, 2.6, 0.85, 0.0, 6.0, 0, over=3.6, lr=2.3)
build("A3", 12.0, 9.0, 3, 3.8, 0.85, [1], "钟楼", True, 2.0, 0.7, -34.0, -18.0, -90, over=3.4, lr=1.9)
build("A4", 12.0, 9.0, 3, 3.8, 0.85, [1], "鼓楼", True, 2.0, 0.7, -34.0, 2.0, -90, over=3.4, lr=1.9)
build("A5", 12.0, 8.0, 3, 3.8, 0.85, [1], "观音殿", False, 1.8, 0.45, 34.0, -18.0, 90)
build("A6", 12.0, 8.0, 3, 3.8, 0.85, [1], "地藏殿", False, 1.8, 0.45, 34.0, 2.0, 90)
build("A7", 12.0, 8.0, 3, 3.8, 0.85, [1], "藏经阁", False, 1.8, 0.45, -32.0, 28.0, 0)
build("A8", 12.0, 8.0, 3, 3.8, 0.85, [1], "法堂", False, 1.8, 0.45, -10.0, 28.0, 0)
build("A9", 12.0, 8.0, 3, 3.8, 0.85, [1], "方丈室", False, 1.8, 0.45, 12.0, 28.0, 0)
build("A10", 12.0, 8.0, 3, 3.8, 0.85, [1], "客堂", False, 1.8, 0.45, 34.0, 28.0, 0)
build("A11", 10.0, 7.0, 3, 3.6, 0.75, [1], "祖师殿", False, 1.8, 0.45, -46.0, -8.0, -90)
build("A12", 10.0, 7.0, 3, 3.6, 0.75, [1], "斋堂", False, 1.8, 0.45, 46.0, -8.0, 90)

cam_d = bpy.data.cameras.new("S_Cam"); cam_d.type = "ORTHO"
cam = bpy.data.objects.new("S_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
cam_d.ortho_scale = 150.0
tg = Vector((0, 0, 5))
cam.location = tg + Vector((0.60, -1.0, 0.80)).normalized()*340
cam.rotation_euler = (tg - cam.location).to_track_quat("-Z", "Y").to_euler()
sun_d = bpy.data.lights.new("S_Sun", "SUN"); sun_d.energy = 3.0; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("S_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(46), 0, math.radians(42))
fill_d = bpy.data.lights.new("S_Fill", "SUN"); fill_d.energy = 0.55
fill = bpy.data.objects.new("S_Fill", fill_d); sc.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
r = sc.render
r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.1
r.resolution_x, r.resolution_y = 1900, 1050
r.image_settings.file_format = "PNG"; r.film_transparent = False
r.filepath = OUT + "gx_site_aerial.png"
bpy.ops.render.render(write_still=True)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH")}))
