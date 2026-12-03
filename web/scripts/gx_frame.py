
import bpy, bmesh, math, json
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
SCENE = "GX_M4"

def ensure_scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for nm in ("M4_Red", "M4_Beam", "M4_Stone", "M4_Wood", "M4_Ground", "M4_Slab"):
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

def mat(name, rgb, rough=0.8):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    m.diffuse_color = (*rgb, 1)
    return m

def mesh_obj(sc, name, verts, faces, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(verbose=False); me.update()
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

def cyl(sc, name, x, y, z0, h, r, m, seg=16, r2=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=(r if r2 is None else r2), depth=h)
    for v in bm.verts: v.co += Vector((x, y, z0 + h/2))
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    ob.data.materials.append(m); return ob


def bar(sc, name, a, b, w, h, m):
    a, b = Vector(a), Vector(b)
    d = b - a
    if d.length < 1e-6:
        return
    dz = d.normalized()
    up = Vector((0, 0, 1))
    side = dz.cross(up)
    if side.length < 1e-6:
        side = Vector((1, 0, 0))
    side.normalize()
    up2 = side.cross(dz).normalized()
    verts = []
    for pt in (a, b):
        for sx in (-1, 1):
            for sz in (0, 1):
                verts.append(pt + side*(sx*w/2) + up2*(sz*h))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh_obj(sc, name, verts, faces, m)

def bracket(sc, tag, x, y, z, m, arm=1.35):
    box(sc, tag+"_ludou", (0.50, 0.50, 0.22), (x, y, z+0.11), m)
    box(sc, tag+"_nidao", (arm, 0.21, 0.13), (x, y, z+0.36), m)
    for sgn in (-1, 1):
        box(sc, tag+"_sandou%d" % sgn, (0.20, 0.20, 0.11), (x+sgn*(arm/2-0.08), y, z+0.30), m)
    box(sc, tag+"_huagong", (0.21, 0.88, 0.13), (x, y, z+0.62), m)
    box(sc, tag+"_tiao2", (arm*0.70, 0.20, 0.12), (x, y, z+0.88), m)
    for sgn in (-1, 1):
        box(sc, tag+"_sandou2%d" % sgn, (0.19, 0.19, 0.10), (x+sgn*(arm*0.35-0.07), y, z+0.82), m)
    box(sc, tag+"_top", (0.34, 0.34, 0.13), (x, y, z+1.01), m)

def column(sc, tag, x, y, top, r, red, stone, bracket_arm=None):
    box(sc, tag+"_plinth", (r*2.8, r*2.8, 0.16), (x, y, 0.30), stone)
    cyl(sc, tag+"_bowl", x, y, 0.38, 0.24, r*1.42, stone, r2=r*1.04)
    cyl(sc, tag+"_shaft", x, y, 0.62, top-0.62, r*1.04, red, r2=r*0.88)

def frame(sc, tag, x0, W, D, bays, h):
    red = bpy.data.materials.get("M4_Red") or mat("M4_Red", (0.34, 0.05, 0.04), 0.62)
    beam = bpy.data.materials.get("M4_Beam") or mat("M4_Beam", (0.11, 0.075, 0.05), 0.72)
    stone = bpy.data.materials.get("M4_Stone") or mat("M4_Stone", (0.30, 0.29, 0.27), 0.92)
    wood = bpy.data.materials.get("M4_Wood") or mat("M4_Wood", (0.22, 0.13, 0.07), 0.7)
    halfW, halfD = W/2, D/2
    cr = 0.20 + W*0.004
    ct = 0.22 + h
    xs = [x0 - halfW + W*k/bays for k in range(bays+1)]
    yF, yB = -halfD + 0.6, halfD - 0.6
    for y in (yF, yB):
        for i, x in enumerate(xs):
            side = 0 if y < 0 else 1
            column(sc, tag+"_C%d_%d" % (side, i), x, y, ct, cr, red, stone)
            bracket(sc, tag+"_Br%d_%d" % (side, i), x, y, ct, wood)
            dy = -1 if y < 0 else 1
            bar(sc, tag+"_Ang%d_%d" % (side, i), (x, y+dy*0.18, ct+1.08), (x, y+dy*1.25, ct+0.78), 0.18, 0.15, wood)
    for x in (x0 - halfW + 0.6, x0 + halfW - 0.6):
        column(sc, tag+"_SC%.0f" % x, x, 0, ct, cr, red, stone)
        bracket(sc, tag+"_SBr%.0f" % x, x, 0, ct, wood, arm=1.1)
        dx = -1 if x < x0 else 1
        bar(sc, tag+"_SAng%.0f" % x, (x+dx*0.18, 0, ct+1.08), (x+dx*1.25, 0, ct+0.78), 0.18, 0.15, wood)
    # 金柱 (wide halls): two rows under the cross beams
    if W >= 20:
        for y in (-D/6, D/6):
            for x in (xs[1], xs[bays//2], xs[-2]):
                column(sc, tag+"_J%.0f_%.0f" % (x, y), x, y, ct-0.02, cr*0.96, red, stone)
            span = xs[-2] - xs[1]
            for zt in (1.9, 3.2):
                box(sc, tag+"_JChuan%.2f_%.0f" % (zt, y), (span, 0.20, 0.26), ((xs[1]+xs[-2])/2, y, zt), beam)
    # 中柱 (gate halls): one row across the middle, tied by 穿枋
    if W < 20:
        for x in xs:
            column(sc, tag+"_Z%.0f" % x, x, 0, ct-0.02, cr*0.96, red, stone)
        for zt in (1.55, 2.85):
            box(sc, tag+"_Chuan%.2f" % zt, (W-1.15, 0.22, 0.28), (x0, 0, zt), beam)
        box(sc, tag+"_Difu", (W-1.15, 0.26, 0.18), (x0, 0, 0.72), beam)
    for y in (yF, yB):
        box(sc, tag+"_Arch%.0f" % y, (W-1.1, 0.34, 0.58), (x0, y, ct-0.29), beam)
        box(sc, tag+"_Plate%.0f" % y, (W-0.9, 0.52, 0.16), (x0, y, ct+0.06), beam)
    for x in (x0 - halfW + 0.6, x0 + halfW - 0.6):
        box(sc, tag+"_SideArch%.0f" % x, (0.34, D-1.2, 0.58), (x, 0, ct-0.29), beam)
        box(sc, tag+"_SidePlate%.0f" % x, (0.52, D-1.0, 0.16), (x, 0, ct+0.06), beam)
    # 梁架: cross beams on column axes, purlins above
    for xi in ([xs[1], xs[bays//2], xs[-2]] if bays >= 3 else [xs[0], xs[-1]]):
        box(sc, tag+"_Liang%.1f" % xi, (0.32, D-1.2, 0.55), (xi, 0, ct+0.28), beam)
    for yi in (-D/4, 0.0, D/4):
        box(sc, tag+"_Lin%.1f" % yi, (W-1.2, 0.26, 0.24), (x0, yi, ct+0.62), beam)
    # 撩檐枋 on the 昂 tips
    ez = ct + 0.80
    box(sc, tag+"_LiaoF", (W-0.9, 0.22, 0.20), (x0, yF-1.20, ez), beam)
    box(sc, tag+"_LiaoB", (W-0.9, 0.22, 0.20), (x0, yB+1.20, ez), beam)
    box(sc, tag+"_LiaoW", (0.22, D-0.9, 0.20), (x0-halfW+0.6-1.20, 0, ez), beam)
    box(sc, tag+"_LiaoE", (0.22, D-0.9, 0.20), (x0+halfW-0.6+1.20, 0, ez), beam)

def main():
    sc = ensure_scene()
    gnd = bpy.data.materials.get("M4_Ground") or mat("M4_Ground", (0.30, 0.30, 0.29), 0.95)
    box(sc, "M4_GroundPlane", (300, 300, 0.2), (0, 0, -0.1), gnd)
    slab = bpy.data.materials.get("M4_Slab") or mat("M4_Slab", (0.42, 0.40, 0.37), 0.9)
    box(sc, "M4_SlabA", (15.4, 10.4, 0.36), (-19.0, 0, 0.18), slab)
    box(sc, "M4_SlabB", (25.4, 15.4, 0.36), (17.0, 0, 0.18), slab)
    frame(sc, "M4_Three", -19.0, 14.0, 9.0, 3, 4.0)
    frame(sc, "M4_Five", 17.0, 24.0, 14.0, 5, 5.2)
    cam_d = bpy.data.cameras.new("M4_Cam"); cam_d.type = "ORTHO"; cam_d.ortho_scale = 62.0
    cam = bpy.data.objects.new("M4_Cam", cam_d); sc.collection.objects.link(cam)
    target = Vector((0, 0, 3.0))
    dirv = Vector((0.92, -1.0, 0.55)).normalized()
    cam.location = target + dirv*90
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sun_d = bpy.data.lights.new("M4_Sun", "SUN"); sun_d.energy = 2.8; sun_d.angle = math.radians(4)
    sun = bpy.data.objects.new("M4_Sun", sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0, math.radians(35))
    fill_d = bpy.data.lights.new("M4_Fill", "SUN"); fill_d.energy = 0.5
    fill = bpy.data.objects.new("M4_Fill", fill_d); sc.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
    r = sc.render
    r.engine = "BLENDER_EEVEE"; sc.view_settings.exposure = -0.2
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
    r.image_settings.file_format = "PNG"; r.film_transparent = False
    r.filepath = OUT + "gx_m4_frame.png"
    bpy.ops.render.render(write_still=True)
    cam.data.ortho_scale = 9.0
    t2 = Vector((-12.8, -3.4, 2.6))
    d2 = Vector((0.80, -1.0, 0.22)).normalized()
    cam.location = t2 + d2*40
    cam.rotation_euler = (t2 - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = 1100, 800
    r.filepath = OUT + "gx_m4_detail.png"
    bpy.ops.render.render(write_still=True)
    return {"objects": len(sc.objects), "faces": sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"),
            "eave_three": round(0.22 + 4.0 + 1.00, 2), "eave_five": round(0.22 + 5.2 + 1.00, 2)}

print("@@JSON@@" + json.dumps(main()))
