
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

SCENE = "GX_M3"
W, D, BAYS, HCOL, POD_H = 13.0, 8.0, 3, 4.0, 0.85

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

gF["box"](sc, "M3_Ground", (300, 300, 0.2), (0, 0, -0.1), gF["mat"]("M4_Ground", (0.30, 0.30, 0.29), 0.95))
gP["podium"](sc, "M3P", 0.0, W+1.4, D+1.4, h=POD_H, steps=5)
DZ = (POD_H + 0.09) - 0.36
gF["frame"](sc, "M3F", 0.0, W, D, BAYS, HCOL)
CT = 0.22 + HCOL
gW["facade"](sc, "M3W", 0.0, W, BAYS, D, [1], "观音殿", top=CT-0.58, y=-D/2+0.6+0.46)

wmat = bpy.data.materials.get("M5_Wall")
stone = bpy.data.materials.get("M5_Stone")
wood = bpy.data.materials.get("M5_Wood")
glass = bpy.data.materials.get("M5_Glass_grid")
TF, TW = 0.36, CT-0.58
gW["box"](sc, "M3W_back", (W-1.2, 0.26, TW-TF), (0, D/2-1.06, (TF+TW)/2), wmat)
for sgn in (-1, 1):
    xw = sgn*(W/2 - 0.14)
    gW["box"](sc, "M3W_side%d" % sgn, (0.26, D-1.4, TW-TF), (xw, 0, (TF+TW)/2), wmat)
    gW["box"](sc, "M3W_sdado%d" % sgn, (0.12, D-1.6, 0.34), (sgn*(W/2+0.02), 0, TF+0.17), stone)
    for k, yy in enumerate((-2.2, 2.2)):
        tag = "M3W_sw%d_%d" % (sgn, k)
        xp = sgn*(W/2+0.04)
        me = bpy.data.meshes.new(tag+"_gl")
        vs = [(xp, yy-0.70, TF+0.85), (xp, yy+0.70, TF+0.85), (xp, yy+0.70, TF+2.05), (xp, yy-0.70, TF+2.05)]
        me.from_pydata(vs, [], [(0, 1, 2, 3)]); me.update()
        uv = me.uv_layers.new(name="UVMap")
        for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            uv.data[i].uv = co
        ob = bpy.data.objects.new(tag+"_gl", me); sc.collection.objects.link(ob)
        ob.data.materials.append(glass)
        gW["box"](sc, tag+"_fz", (0.10, 1.74, 0.14), (sgn*(W/2+0.03), yy, TF+2.12), wood)
        gW["box"](sc, tag+"_fb", (0.10, 1.74, 0.14), (sgn*(W/2+0.03), yy, TF+0.78), wood)

for ob in sc.objects:
    if ob.type == "MESH" and ob.name.startswith(("M3F", "M3W")):
        ob.location.z += DZ

EAVE = 5.22 + DZ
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
gR["hall"](sc, "M3R", 0.0, W, D, False, M, roof_only=True, eave_z=EAVE, gable_inset=1.8, eave_drop=0.45)

cam_d = bpy.data.cameras.new("M3_Cam"); cam_d.type = "ORTHO"
cam = bpy.data.objects.new("M3_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
sun_d = bpy.data.lights.new("M3_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("M3_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), 0, math.radians(35))
fill_d = bpy.data.lights.new("M3_Fill", "SUN"); fill_d.energy = 0.5
fill = bpy.data.objects.new("M3_Fill", fill_d); sc.collection.objects.link(fill)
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

shot("gx_m3_front.png", (0, -3.0, 3.2), (0.04, -1.0, 0.16), 20.0)
shot("gx_m3_three.png", (0, -2.0, 3.4), (0.85, -1.0, 0.34), 24.0)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"), "dz": round(DZ,2), "eave": round(EAVE,2)}))
