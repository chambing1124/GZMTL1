
import bpy, bmesh, math, json
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
SCENE = "GX_M5"

def ensure_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for nm in ("M5_Wall", "M5_Door", "M5_Wood", "M5_Stone", "M5_Ground", "M5_Glass", "M5_Slab"):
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
    return sc

def mat(name, rgb, rough=0.85):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m

def lattice_mat(name, w=256, h=256, style="grid"):
    import numpy as np
    img = bpy.data.images.new(name+"_tex", w, h)
    arr = np.zeros((h, w, 4), dtype=np.float32)
    xs = np.arange(w)[None, :]
    ys = np.arange(h)[:, None]
    if style == "grid":
        bar = ((xs % 32) < 5) | ((ys % 48) < 5) | ((xs % 128) < 7) | ((ys % 192) < 7)
    else:
        s1 = (xs + ys) % 44
        s2 = (xs - ys) % 44
        bar = (s1 < 5) | (s2 < 5) | ((xs % 128) < 7) | ((ys % 192) < 7)
    arr[..., 0] = np.where(bar, 0.10, 0.46)
    arr[..., 1] = np.where(bar, 0.075, 0.36)
    arr[..., 2] = np.where(bar, 0.05, 0.24)
    arr[..., 3] = 1.0
    img.pixels.foreach_set(arr.ravel())
    img.update()
    img.pack()
    m = mat(name, (1,1,1), 0.8)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    img.colorspace_settings.name = "sRGB"
    nt.links.new(t.outputs[0], b.inputs["Base Color"])
    return m


def panel(sc, name, w, h, loc, m):
    me = bpy.data.meshes.new(name)
    vs = [(loc[0]-w/2, loc[1], loc[2]-h/2), (loc[0]+w/2, loc[1], loc[2]-h/2),
          (loc[0]+w/2, loc[1], loc[2]+h/2), (loc[0]-w/2, loc[1], loc[2]+h/2)]
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    me.update()
    uv = me.uv_layers.new(name="UVMap")
    for i, co in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = co
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m); return ob

def box(sc, name, size, loc, m):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
        v.co += Vector(loc)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m); return ob


def plaque_text(sc, name, txt, size, loc, m, font_path="C:/Windows/Fonts/simhei.ttf"):
    cu = bpy.data.curves.new(name, type="FONT")
    cu.body = txt
    cu.size = size
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.002
    cu.resolution_u = 1
    try:
        cu.font = bpy.data.fonts.load(font_path, check_existing=True)
    except Exception as e:
        print("font load failed:", e)
    ob = bpy.data.objects.new(name, cu)
    sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (math.pi/2, 0, 0)
    ob.data.materials.append(m)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.object

def plaster_mat(name, w=256, h=256):
    import numpy as np
    img = bpy.data.images.new(name+"_tex", w, h)
    rng = np.random.default_rng(7)
    base = 0.84 + 0.10*rng.random((h, w))
    ys = np.arange(h)[:, None]
    base = np.where((ys % 128) < 5, base*0.80, base)
    arr = np.zeros((h, w, 4), dtype=np.float32)
    arr[..., 0] = base*0.99; arr[..., 1] = base*0.97; arr[..., 2] = base*0.92; arr[..., 3] = 1.0
    img.pixels.foreach_set(arr.ravel()); img.update(); img.pack()
    m = mat(name, (1,1,1), 0.92)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
    img.colorspace_settings.name = "sRGB"
    nt.links.new(t.outputs[0], b.inputs["Base Color"])
    return m

def facade(sc, tag, x0, W, bays, D, door_bays, label="光孝寺", floor=0.36, top=3.95, glass_style="grid", y=None):
    wall = plaster_mat("M5_Wall")
    door = mat("M5_Door", (0.32, 0.05, 0.04), 0.62)
    wood = mat("M5_Wood", (0.13, 0.085, 0.055), 0.72)
    stone = mat("M5_Stone", (0.42, 0.41, 0.38), 0.9)
    glass = lattice_mat("M5_Glass_"+glass_style, style=glass_style)
    gold = mat("M5_Gold", (0.52, 0.36, 0.12), 0.55)
    y = (-D/2 + 0.6) if y is None else y
    xs = [x0 - W/2 + W*k/bays for k in range(bays+1)]
    for i in range(bays):
        xa, xb = xs[i], xs[i+1]
        cx, bw = (xa+xb)/2, xb-xa
        box(sc, tag+"_dado%d" % i, (bw-0.02, 0.30, 0.34), (cx, y, floor+0.17), stone)
        box(sc, tag+"_pil%d" % i, (0.26, 0.32, top-floor), (xa, y, (floor+top)/2), wood)
        if i in door_bays:
            dw, dh = min(2.6, bw-1.0), 2.55
            for sgn in (-1, 1):
                box(sc, tag+"_wallL%d_%d" % (i, sgn), ((bw-dw)/2-0.02, 0.26, top-floor),
                    (cx + sgn*(dw/2+(bw-dw)/4), y, (floor+top)/2), wall)
            box(sc, tag+"_lintel%d" % i, (dw+0.5, 0.30, top-floor-dh), (cx, y, floor+dh+(top-floor-dh)/2), wall)
            box(sc, tag+"_frame%d" % i, (dw+0.24, 0.34, 0.26), (cx, y, floor+dh+0.05), wood)
            for k, (ww2, hh2) in enumerate(((dw+0.62, 0.10), (dw+0.46, 0.12), (dw+0.30, 0.10))):
                box(sc, tag+"_hood%d_%d" % (i, k), (ww2, 0.40, hh2), (cx, y-0.03, floor+dh+0.24+k*0.10), wood)
            for sgn in (-1, 1):
                box(sc, tag+"_jamb%d_%d" % (i, sgn), (0.18, 0.30, dh), (cx+sgn*(dw/2+0.09), y, floor+dh/2), wood)
                box(sc, tag+"_zhen%d_%d" % (i, sgn), (0.16, 0.20, 0.16), (cx+sgn*0.55, y-0.12, floor+dh+0.18), wood)
            if i == bays//2:
                box(sc, tag+"_plaque%d" % i, (1.62, 0.10, 0.52), (cx, y-0.14, floor+dh+0.44), wood)
                box(sc, tag+"_plaqueIn%d" % i, (1.34, 0.05, 0.34), (cx, y-0.21, floor+dh+0.44), gold)
                plaque_text(sc, tag+"_plqTxt%d" % i, label, 0.28, (cx, y-0.245, floor+dh+0.44), wood)
            box(sc, tag+"_sill%d" % i, (dw+0.36, 0.42, 0.18), (cx, y, floor+0.09), stone)
            for sgn in (-1, 1):
                box(sc, tag+"_leaf%d_%d" % (i, sgn), (dw/2-0.04, 0.10, dh-0.12),
                    (cx + sgn*dw/4, y-0.06, floor+dh/2), door)
                box(sc, tag+"_stud%d_%d" % (i, sgn), (0.16, 0.14, 0.16), (cx + sgn*0.22, y-0.14, floor+1.45), wood)
        else:
            sill = 1.05
            box(sc, tag+"_lower%d" % i, (bw-0.04, 0.26, sill-floor), (cx, y, (floor+sill)/2), wall)
            ww, wh = min(1.9, bw-1.0), 1.55
            panel(sc, tag+"_win%d" % i, ww, wh, (cx, y-0.08, sill+wh/2), glass)
            for k in range(1, 4):
                box(sc, tag+"_mull%d_%d" % (i, k), (0.05, 0.10, wh), (cx-ww/2+ww*k/4, y-0.10, sill+wh/2), wood)
            box(sc, tag+"_wframe%d" % i, (ww+0.64, 0.34, 0.16), (cx, y-0.02, sill+wh+0.08), wood)
            box(sc, tag+"_wframe%d_b" % i, (ww+0.64, 0.34, 0.16), (cx, y-0.02, sill-0.08), wood)
            for sgn in (-1, 1):
                box(sc, tag+"_wcase%d_%d" % (i, sgn), (0.16, 0.34, wh+0.34), (cx+sgn*(ww/2+0.16), y-0.02, sill+wh/2), wood)
                fill = bw/2 - ww/2 - 0.24
                if fill > 0.04:
                    box(sc, tag+"_wside%d_%d" % (i, sgn), (fill, 0.26, wh+0.32),
                        (cx+sgn*(ww/2+0.24+fill/2), y, sill+wh/2), wall)
            box(sc, tag+"_upper%d" % i, (bw-0.04, 0.26, top-(sill+wh)), (cx, y, (sill+wh+top)/2), wall)
            for sgn in (-1, 1):
                box(sc, tag+"_wjamb%d_%d" % (i, sgn), (0.12, 0.24, wh+0.2), (cx+sgn*(ww/2+0.06), y, sill+wh/2), wood)

def main():
    sc = ensure_scene()
    gnd = mat("M5_Ground", (0.30, 0.30, 0.29), 0.95)
    box(sc, "M5_GroundPlane", (300, 300, 0.2), (0, 0, -0.1), gnd)
    slab = mat("M5_Slab", (0.42, 0.40, 0.37), 0.9)
    box(sc, "M5_SlabA", (15.4, 4.6, 0.36), (-19.0, 0, 0.18), slab)
    box(sc, "M5_SlabB", (25.4, 4.6, 0.36), (17.0, 0, 0.18), slab)
    facade(sc, "M5_Three", -19.0, 14.0, 3, 9.0, [1], "光孝寺")
    facade(sc, "M5_Five", 17.0, 24.0, 5, 14.0, [2], "大雄宝殿", glass_style="diamond")
    cam_d = bpy.data.cameras.new("M5_Cam"); cam_d.type = "ORTHO"; cam_d.ortho_scale = 58.0
    cam = bpy.data.objects.new("M5_Cam", cam_d); sc.collection.objects.link(cam)
    target = Vector((0, 0, 2.4))
    dirv = Vector((0.72, -1.0, 0.30)).normalized()
    cam.location = target + dirv*90
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sun_d = bpy.data.lights.new("M5_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
    sun = bpy.data.objects.new("M5_Sun", sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0, math.radians(35))
    fill_d = bpy.data.lights.new("M5_Fill", "SUN"); fill_d.energy = 0.5
    fill = bpy.data.objects.new("M5_Fill", fill_d); sc.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
    r = sc.render
    r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.2
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
    r.image_settings.file_format = "PNG"; r.film_transparent = False
    r.filepath = OUT + "gx_m5_facade.png"
    bpy.ops.render.render(write_still=True)
    cam.data.ortho_scale = 8.0
    t2 = Vector((17.0, -6.0, 2.0))
    d2 = Vector((0.55, -1.0, 0.18)).normalized()
    cam.location = t2 + d2*45
    cam.rotation_euler = (t2 - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = 1100, 800
    r.filepath = OUT + "gx_m5_detail.png"
    bpy.ops.render.render(write_still=True)
    return {"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH")}

print("@@JSON@@" + json.dumps(main()))
