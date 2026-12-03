
import bpy, math, json
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
F1 = r"C:/Users/18312/GZL1_Project/web/scripts/gx_frame.py"
F2 = r"C:/Users/18312/GZL1_Project/web/scripts/gx_wall.py"

src1 = open(F1, encoding="utf-8").read().split('print("@@JSON@@')[0]
g1 = {"__name__": "m4lib"}
exec(compile(src1, F1, "exec"), g1)
src2 = open(F2, encoding="utf-8").read().split('print("@@JSON@@')[0]
g2 = {"__name__": "m5lib"}
exec(compile(src2, F2, "exec"), g2)

sc = bpy.data.scenes.get("GX_M45") or bpy.data.scenes.new("GX_M45")
for ob in list(sc.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for nm in list(bpy.data.materials.keys()):
    if nm.startswith(("M4_", "M5_")):
        mm = bpy.data.materials.get(nm)
        if mm:
            bpy.data.materials.remove(mm)
w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.55, 0.58, 0.62, 1)
bg.inputs[1].default_value = 0.6
sc.world = w
if bpy.context.window:
    bpy.context.window.scene = sc

g1["box"](sc, "M45_Ground", (300, 300, 0.2), (0, 0, -0.1), g1["mat"]("M4_Ground", (0.30, 0.30, 0.29), 0.95))
g1["box"](sc, "M45_Slab", (15.4, 11.4, 0.36), (0, 0, 0.18), g1["mat"]("M4_Slab", (0.42, 0.40, 0.37), 0.9))
g1["frame"](sc, "H1F", 0.0, 14.0, 9.0, 3, 4.0)
g2["facade"](sc, "H1W", 0.0, 14.0, 3, 9.0, [1], "光孝寺", top=3.64, y=-3.44)

cam_d = bpy.data.cameras.new("M45_Cam"); cam_d.type = "ORTHO"; cam_d.ortho_scale = 19.0
cam = bpy.data.objects.new("M45_Cam", cam_d); sc.collection.objects.link(cam)
sc.camera = cam
sun_d = bpy.data.lights.new("M45_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
sun = bpy.data.objects.new("M45_Sun", sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), 0, math.radians(35))
fill_d = bpy.data.lights.new("M45_Fill", "SUN"); fill_d.energy = 0.5
fill = bpy.data.objects.new("M45_Fill", fill_d); sc.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(-140))

r = sc.render
r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.2
r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
r.image_settings.file_format = "PNG"; r.film_transparent = False

def shot(name, target, dirv, scale, res=(1600, 900)):
    cam.data.ortho_scale = scale
    cam.location = Vector(target) + Vector(dirv).normalized()*90
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = res
    r.filepath = OUT + name
    bpy.ops.render.render(write_still=True)

shot("gx_m45_front.png", (0, -3.0, 2.4), (0.05, -1.0, 0.10), 19.0)
shot("gx_m45_three.png", (0, -2.0, 2.6), (0.85, -1.0, 0.35), 21.0)
print("@@JSON@@" + json.dumps({"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH")}))
