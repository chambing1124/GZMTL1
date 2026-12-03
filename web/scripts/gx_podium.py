
import bpy, bmesh, math, json
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
SCENE = "GX_M3"

def ensure_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.55, 0.58, 0.62, 1)
    bg.inputs[1].default_value = 0.55
    sc.world = w
    if bpy.context.window:
        bpy.context.window.scene = sc
    return sc

def mat(name, rgb, rough=0.9):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m

def mesh_obj(sc, name, verts, faces, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(verbose=False); me.update()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m)
    return ob

def box(sc, name, size, loc, m):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
        v.co += Vector(loc)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m)
    return ob

def loft(sc, name, x0, W, D, rings, m, zscale=1.0, m2=None, band=None):
    verts, faces = [], []
    for (z, off) in rings:
        z = z*zscale
        hw, hd = W/2 + off, D/2 + off
        verts += [(x0-hw, -hd, z), (x0+hw, -hd, z), (x0+hw, hd, z), (x0-hw, hd, z)]
    n = len(rings)
    for i in range(n-1):
        a, b = i*4, (i+1)*4
        for k in range(4):
            k2 = (k+1) % 4
            faces.append((a+k, a+k2, b+k2, b+k))
    faces.append((0, 1, 2, 3))
    b = (n-1)*4
    faces.append((b, b+3, b+2, b+1))
    ob = mesh_obj(sc, name, verts, faces, m)
    if m2 and band:
        ob.data.materials.append(m2)
        for poly in ob.data.polygons:
            zc = sum(ob.data.vertices[i].co.z for i in poly.vertices) / len(poly.vertices)
            if band[0] <= zc <= band[1]:
                poly.material_index = 1
    return ob

# 须弥座 profile: (height, outward offset)
PROFILE = [(0.00, 0.32), (0.10, 0.32), (0.10, 0.26), (0.24, 0.26), (0.24, 0.06),
           (0.58, 0.06), (0.58, 0.18), (0.70, 0.18), (0.70, 0.28), (0.84, 0.28),
           (0.84, 0.22), (1.00, 0.22)]


def wedge(sc, name, x0, xoff, w, y0, y1, z0, z1, m):
    verts = []
    for dx in (-w/2, w/2):
        verts += [(x0+xoff+dx, y0, z0), (x0+xoff+dx, y1, z1), (x0+xoff+dx, y1, 0.0), (x0+xoff+dx, y0, 0.0)]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    return mesh_obj(sc, name, verts, faces, m)


def cheek(sc, name, x0, xoff, w, top, m):
    verts, faces = [], []
    for i in range(len(top)-1):
        (y0, z0), (y1, z1) = top[i], top[i+1]
        base = len(verts)
        for dx in (-w/2, w/2):
            verts += [(x0+xoff+dx, y0, z0), (x0+xoff+dx, y1, z1), (x0+xoff+dx, y1, 0.0), (x0+xoff+dx, y0, 0.0)]
        faces += [(base, base+1, base+2, base+3), (base+4, base+7, base+6, base+5),
                  (base, base+4, base+5, base+1), (base+1, base+5, base+6, base+2),
                  (base+2, base+6, base+7, base+3), (base+3, base+7, base+4, base)]
    return mesh_obj(sc, name, verts, faces, m)


def drum_stone(sc, name, x, y, m):
    box(sc, name+"_Base", (0.62, 0.78, 0.30), (x, y, 0.15), m)
    me = bpy.data.meshes.new(name+"_Drum")
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=0.34, radius2=0.34, depth=0.26)
    for v in bm.verts:
        v.co.y, v.co.z = -v.co.z, v.co.y
        v.co += Vector((x, y, 0.62))
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name+"_Drum", me); sc.collection.objects.link(ob)
    ob.data.materials.append(m)

def podium(sc, tag, x0, W, D, h=1.0, steps=4, apron=None):
    stone = bpy.data.materials.get("M3_Stone") or mat("M3_Stone", (0.46, 0.44, 0.41), 0.9)
    stone2 = bpy.data.materials.get("M3_Stone2") or mat("M3_Stone2", (0.36, 0.35, 0.33), 0.92)
    waist = bpy.data.materials.get("M3_Waist") or mat("M3_Waist", (0.30, 0.29, 0.27), 0.95)
    loft(sc, tag+"_Sumi", x0, W, D, PROFILE, stone, zscale=h/1.0, m2=waist, band=(0.24*h, 0.58*h))
    box(sc, tag+"_Top", (W+0.44, D+0.44, 0.09), (x0, 0, h+0.045), stone2)
    sw = min(7.0, W*0.38)
    tread = 0.32
    ah = h*0.55 if apron else 0.0
    y0 = -(D/2+0.22)
    n1 = max(2, int(round((h-ah)/0.17)))
    rise1 = (h-ah)/n1
    for i in range(n1):
        box(sc, tag+"_Step%d" % i, (sw, tread+0.05, rise1), (x0, y0 - tread*(i+0.5) - 0.025, h - rise1*i - rise1/2), stone)
    yend = y0 - tread*n1
    if apron:
        aw, ad = apron
        box(sc, tag+"_Apron", (aw, ad, ah), (x0, yend - ad/2, ah/2), stone2)
        box(sc, tag+"_ApronTop", (aw+0.30, ad+0.30, 0.07), (x0, yend - ad/2, ah+0.035), stone)
        n2 = max(2, int(round(ah/0.17)))
        sw = min(7.0, W*0.38)
        rise2 = ah/n2
        for i in range(n2):
            box(sc, tag+"_AStep%d" % i, (sw, tread+0.05, rise2), (x0, yend - ad - tread*(i+0.5) - 0.025, ah - rise2*i - rise2/2), stone)
        yend = yend - ad - tread*n2
    # solid cheek walls: one continuous polyline per side (flight -> landing -> lower flight)
    ya0 = y0
    ya1 = y0 - tread*n1
    top = [(ya0, h + 0.42), (ya1, (ah if apron else 0.0) + 0.42)]
    if apron:
        yb0 = ya1 - ad
        yb1 = yb0 - tread*n2
        top += [(yb0, ah + 0.42), (yb1, 0.42)]
    for sgn in (-1, 1):
        cheek(sc, tag+"_Cheek%d" % sgn, x0, sgn*(sw/2 + 0.15), 0.30, top, stone2)
        drum_stone(sc, tag+"_Drum%d" % sgn, x0 + sgn*(sw/2 + 0.15), top[-1][0] + 0.05, stone2)


def main():
    sc = ensure_scene()
    gnd = mat("M3_Ground", (0.30, 0.30, 0.29), 0.95)
    box(sc, "M3_GroundPlane", (300, 300, 0.2), (0, 0, -0.1), gnd)
    podium(sc, "M3_Gate", -24.0, 14.0, 9.0, h=0.95, steps=3)
    podium(sc, "M3_Main", 0.0, 24.0, 14.0, h=1.20, steps=5, apron=(11.0, 4.2))
    podium(sc, "M3_Side", 24.0, 12.0, 8.0, h=0.80, steps=2)
    cam_d = bpy.data.cameras.new("M3_Cam"); cam_d.type = "ORTHO"; cam_d.ortho_scale = 78.0
    cam = bpy.data.objects.new("M3_Cam", cam_d); sc.collection.objects.link(cam)
    target = Vector((0, 0, 0.8))
    dirv = Vector((0.92, -1.0, 0.62)).normalized()
    cam.location = target + dirv*90
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sun_d = bpy.data.lights.new("M3_Sun", "SUN"); sun_d.energy = 2.6; sun_d.angle = math.radians(4)
    sun = bpy.data.objects.new("M3_Sun", sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0, math.radians(35))
    fill_d = bpy.data.lights.new("M3_Fill", "SUN"); fill_d.energy = 0.45
    fill = bpy.data.objects.new("M3_Fill", fill_d); sc.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
    r = sc.render
    r.engine = "BLENDER_EEVEE"
    sc.view_settings.exposure = -0.2; r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
    r.image_settings.file_format = "PNG"; r.film_transparent = False
    r.filepath = OUT + "gx_m3_podium.png"
    bpy.ops.render.render(write_still=True)
    cam.data.ortho_scale = 34.0
    t2 = Vector((0.0, -8.6, 0.7))
    d2 = Vector((0.70, -1.0, 0.30)).normalized()
    cam.location = t2 + d2*70
    cam.rotation_euler = (t2 - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = 1200, 800
    r.filepath = OUT + "gx_m3_detail.png"
    bpy.ops.render.render(write_still=True)
    return {"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"), "file": r.filepath}

print("@@JSON@@" + json.dumps(main()))
