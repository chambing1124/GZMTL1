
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

ROOF = True
SCENE = "GX_H1"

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

gnd = gF["mat"]("M4_Ground", (0.30, 0.30, 0.29), 0.95)
gF["box"](sc, "H1_Ground", (300, 300, 0.2), (0, 0, -0.1), gnd)

POD_H = 0.95
gP["podium"](sc, "H1P", 0.0, 15.4, 10.4, h=POD_H, steps=3)
DZ = (POD_H + 0.09) - 0.36
gF["frame"](sc, "H1F", 0.0, 14.0, 9.0, 3, 4.0)
gW["facade"](sc, "H1W", 0.0, 14.0, 3, 9.0, [1], "光孝寺", top=3.64, y=-3.44)

def yz_panel(sc, name, hh, ww, loc, m):
    me = bpy.data.meshes.new(name)
    x, y, z = loc
    vs = [(x, y-ww/2, z-hh/2), (x, y+ww/2, z-hh/2), (x, y+ww/2, z+hh/2), (x, y-ww/2, z+hh/2)]
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = co
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m); return ob

def side_detail(sc, sgn):
    stone = bpy.data.materials.get("M5_Stone")
    wood = bpy.data.materials.get("M5_Wood")
    glass = bpy.data.materials.get("M5_Glass_grid")
    gW["box"](sc, "H1W_sdado%d" % sgn, (0.12, 7.4, 0.34), (sgn*7.02, 0, 1.04+0.17), stone)
    for k, yy in enumerate((-2.2, 0.0, 2.2)):
        tag = "H1W_swin%d_%d" % (sgn, k)
        yz_panel(sc, tag+"_gl", 1.30, 1.55, (sgn*7.04, yy, 1.04+1.55), glass)
        gW["box"](sc, tag+"_fz", (0.10, 1.90, 0.14), (sgn*7.03, yy, 1.04+1.55+0.72), wood)
        gW["box"](sc, tag+"_fb", (0.10, 1.90, 0.14), (sgn*7.03, yy, 1.04+1.55-0.72), wood)
        for ss in (-1, 1):
            gW["box"](sc, tag+"_fs%d" % ss, (0.10, 0.14, 1.58), (sgn*7.03, yy+ss*0.88, 1.04+1.55), wood)

wmat = bpy.data.materials.get("M5_Wall")
TW, TF = 3.64, 0.36
gW["box"](sc, "H1W_back", (13.2, 0.26, TW-TF), (0, 3.44, (TF+TW)/2), wmat)
for sgn in (-1, 1):
    gW["box"](sc, "H1W_side%d" % sgn, (0.26, 7.6, TW-TF), (sgn*6.86, 0, (TF+TW)/2), wmat)
    side_detail(sc, sgn)

for ob in sc.objects:
    if ob.type == "MESH" and ob.name.startswith(("H1F", "H1W")):
        ob.location.z += DZ

EAVE = 5.22 + DZ
if ROOF:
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
    gR["hall"](sc, "H1R", 0.0, 14.0, 9.0, False, M, roof_only=True, eave_z=EAVE, gable_inset=1.8, eave_drop=0.45)

cam_d = bpy.data.cameras.new("H1_Cam"); cam_d.type = "ORTHO"
cam = bpy.data.objects.new("H1_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
sun_d = bpy.data.lights.new("H1_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("H1_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), 0, math.radians(35))
fill_d = bpy.data.lights.new("H1_Fill", "SUN"); fill_d.energy = 0.5
fill = bpy.data.objects.new("H1_Fill", fill_d); sc.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(-140))

r = sc.render
r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.2
r.image_settings.file_format = "PNG"; r.film_transparent = False

def shot(name, target, dirv, scale, res=(1600, 900)):
    cam.data.ortho_scale = scale
    cam.location = Vector(target) + Vector(dirv).normalized()*100
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = res
    r.filepath = OUT + name
    bpy.ops.render.render(write_still=True)

suffix = "roof" if ROOF else "noroof"
shot("gx_h1_%s_front.png" % suffix, (0, -3.0, 2.8), (0.04, -1.0, 0.10), 22.0)
shot("gx_h1_%s_three.png" % suffix, (0, -2.0, 3.0), (0.85, -1.0, 0.34), 26.0)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"), "dz": round(DZ, 2), "eave": round(EAVE, 2)}))
