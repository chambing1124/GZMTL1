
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

SCENE = "GX_M2"
W, D = 24.0, 14.0
BAYS = 5
HCOL = 5.68
POD_H = 1.2

sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
for ob in list(sc.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for nm in list(bpy.data.materials.keys()):
    if nm.startswith(("M3_", "M4_", "M5_", "GX_")):
        bpy.data.materials.remove(bpy.data.materials[nm])
w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.55, 0.58, 0.62, 1)
bg.inputs[1].default_value = 0.6
sc.world = w
if bpy.context.window:
    bpy.context.window.scene = sc

gF["box"](sc, "M2_Ground", (400, 400, 0.2), (0, 0, -0.1), gF["mat"]("M4_Ground", (0.30, 0.30, 0.29), 0.95))

gP["podium"](sc, "M2P", 0.0, 25.4, 15.4, h=POD_H, steps=7, apron=(12.0, 4.6))
DZ = (POD_H + 0.09) - 0.36
gF["frame"](sc, "M2F", 0.0, W, D, BAYS, HCOL)
CT = 0.22 + HCOL
gW["facade"](sc, "M2W", 0.0, W, BAYS, D, [1, 2, 3], "大雄宝殿",
             top=CT-0.58, y=-D/2+0.6+0.46, glass_style="diamond")

# shell: back + sides
wmat = bpy.data.materials.get("M5_Wall")
stone = bpy.data.materials.get("M5_Stone")
wood = bpy.data.materials.get("M5_Wood")
glass = bpy.data.materials.get("M5_Glass_diamond")
TF, TW = 0.36, CT-0.58
gW["box"](sc, "M2W_back", (W-1.2, 0.26, TW-TF), (0, D/2-1.06, (TF+TW)/2), wmat)
for sgn in (-1, 1):
    xw = sgn*(W/2 - 0.14)
    gW["box"](sc, "M2W_side%d" % sgn, (0.26, D-1.4, TW-TF), (xw, 0, (TF+TW)/2), wmat)
    gW["box"](sc, "M2W_sdado%d" % sgn, (0.12, D-1.6, 0.34), (sgn*(W/2+0.02), 0, TF+0.17), stone)
    for k, yy in enumerate((-4.4, 0.0, 4.4)):
        tag = "M2W_sw%d_%d" % (sgn, k)
        me = bpy.data.meshes.new(tag+"_gl")
        xp = sgn*(W/2+0.04)
        vs = [(xp, yy-0.78, TF+0.85), (xp, yy+0.78, TF+0.85), (xp, yy+0.78, TF+2.15), (xp, yy-0.78, TF+2.15)]
        me.from_pydata(vs, [], [(0, 1, 2, 3)]); me.update()
        uv = me.uv_layers.new(name="UVMap")
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            uv.data[i].uv = co
        ob = bpy.data.objects.new(tag+"_gl", me); sc.collection.objects.link(ob)
        ob.data.materials.append(glass)
        gW["box"](sc, tag+"_fz", (0.10, 1.90, 0.14), (sgn*(W/2+0.03), yy, TF+2.22), wood)
        gW["box"](sc, tag+"_fb", (0.10, 1.90, 0.14), (sgn*(W/2+0.03), yy, TF+0.78), wood)

for sgn in (-1, 1):
    gW["box"](sc, "M2W_GongYanFB%d" % sgn, (W-1.0, 0.18, 0.80), (0, sgn*(D/2-0.6), CT+0.40), wmat)
    gW["box"](sc, "M2W_GongYanLR%d" % sgn, (0.18, D-1.0, 0.80), (sgn*(W/2-0.6), 0, CT+0.40), wmat)

for ob in sc.objects:
    if ob.type == "MESH" and ob.name.startswith(("M2F", "M2W")):
        ob.location.z += DZ

EAVE = 6.90 + DZ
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
gR["hall"](sc, "M2R", 0.0, W, D, True, M, roof_only=True, eave_z=EAVE, gable_inset=2.6, eave_over=3.6, lower_rise=2.3)

# ---- upper storey: architrave + bracket row under the upper eave ----
AW, AD = W-4.4, D-4.4
LR = 2.3
EZ2 = EAVE + LR + 2.7
beam_m = bpy.data.materials.get("M4_Beam")
wood_m = bpy.data.materials.get("M4_Wood")
for sgn in (-1, 1):
    gF["box"](sc, "M2A_ArchFB%d" % sgn, (AW+0.9, 0.34, 0.46), (0, sgn*AD/2, EZ2-1.28), beam_m)
    gF["box"](sc, "M2A_PlateFB%d" % sgn, (AW+1.1, 0.50, 0.14), (0, sgn*AD/2, EZ2-0.98), beam_m)
    gF["box"](sc, "M2A_ArchLR%d" % sgn, (0.34, AD+0.9, 0.46), (sgn*AW/2, 0, EZ2-1.28), beam_m)
    gF["box"](sc, "M2A_PlateLR%d" % sgn, (0.50, AD+1.1, 0.14), (sgn*AW/2, 0, EZ2-0.98), beam_m)
nb = 7
for k in range(nb):
    xx = -AW/2 + AW*k/(nb-1)
    for sgn in (-1, 1):
        gF["bracket"](sc, "M2A_Bracket%d_%d" % (k, sgn), xx, sgn*AD/2, EZ2-1.10, wood_m, arm=0.95)
nb2 = 4
for k in range(nb2):
    yy = -AD/2 + AD*k/(nb2-1)
    for sgn in (-1, 1):
        gF["bracket"](sc, "M2A_BracketS%d_%d" % (k, sgn), sgn*AW/2, yy, EZ2-1.10, wood_m, arm=0.95)

# small windows on the attic band
glass2 = bpy.data.materials.get("M5_Glass_diamond")
AZ0 = EAVE + LR
def yz_gl(name, x, y, zc, ww, hh):
    me = bpy.data.meshes.new(name)
    vs = [(x, y-ww/2, zc-hh/2), (x, y+ww/2, zc-hh/2), (x, y+ww/2, zc+hh/2), (x, y-ww/2, zc+hh/2)]
    me.from_pydata(vs, [], [(0, 1, 2, 3)]); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = co
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(glass2)
for k in range(5):
    xx = -AW/2 + AW*(k+0.5)/5
    for sgn in (-1, 1):
        gW["box"](sc, "M2A_WinF%d_%d_f" % (k, sgn), (1.24, 0.10, 0.92), (xx, sgn*(AD/2+0.03), AZ0+0.72), wood_m)
        me = bpy.data.meshes.new("M2A_WinF%d_%d_g" % (k, sgn))
        yq = sgn*(AD/2+0.09)
        vs = [(xx-0.55, yq, AZ0+0.30), (xx+0.55, yq, AZ0+0.30), (xx+0.55, yq, AZ0+1.14), (xx-0.55, yq, AZ0+1.14)]
        me.from_pydata(vs, [], [(0,1,2,3) if sgn > 0 else (3,2,1,0)]); me.update()
        uv = me.uv_layers.new(name="UVMap")
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            uv.data[i].uv = co
        ob = bpy.data.objects.new("M2A_WinF%d_%d_g" % (k, sgn), me); sc.collection.objects.link(ob)
        ob.data.materials.append(glass2)
for k in range(3):
    yy = -AD/2 + AD*(k+0.5)/3
    for sgn in (-1, 1):
        gW["box"](sc, "M2A_WinS%d_%d_f" % (k, sgn), (0.10, 1.24, 0.92), (sgn*(AW/2+0.03), yy, AZ0+0.72), wood_m)
        yz_gl("M2A_WinS%d_%d_g" % (k, sgn), sgn*(AW/2+0.09), yy, AZ0+0.72, 1.10, 0.84)

cam_d = bpy.data.cameras.new("M2_Cam"); cam_d.type = "ORTHO"
cam = bpy.data.objects.new("M2_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
sun_d = bpy.data.lights.new("M2_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("M2_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), 0, math.radians(35))
fill_d = bpy.data.lights.new("M2_Fill", "SUN"); fill_d.energy = 0.5
fill = bpy.data.objects.new("M2_Fill", fill_d); sc.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(-140))

r = sc.render
r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.2
r.image_settings.file_format = "PNG"; r.film_transparent = False

def shot(name, target, dirv, scale, res=(1600, 900)):
    cam.data.ortho_scale = scale
    cam.location = Vector(target) + Vector(dirv).normalized()*140
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = res
    r.filepath = OUT + name
    bpy.ops.render.render(write_still=True)

shot("gx_m2_front.png", (0, -4.5, 6.0), (0.03, -1.0, 0.28), 42.0)
shot("gx_m2_three.png", (0, -3.0, 5.0), (0.85, -1.0, 0.34), 44.0)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"), "dz": round(DZ,2), "eave": round(EAVE,2)}))
