
import bpy, bmesh, math, json, os
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/.dream-loop/"
SCENE = "Guangxiao"

def ensure_scene():
    sc = bpy.data.scenes.get(SCENE)
    if sc is None:
        sc = bpy.data.scenes.new(SCENE)
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    w = bpy.data.worlds.get("GX_World") or bpy.data.worlds.new("GX_World")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.82, 0.80, 0.76, 1)
    bg.inputs[1].default_value = 1.1
    sc.world = w
    if bpy.context.window:
        bpy.context.window.scene = sc
    return sc

def mat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m

def mesh_obj(sc, name, verts, faces, m=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(verbose=False)
    me.update()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    if m:
        ob.data.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob

def box(sc, name, size, loc, m):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]; v.co.y *= size[1]; v.co.z *= size[2]
        v.co += Vector(loc)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    ob.data.materials.append(m)
    return ob

def rect_ring(W, D, step):
    c = [Vector((-W/2, -D/2, 0)), Vector((W/2, -D/2, 0)), Vector((W/2, D/2, 0)), Vector((-W/2, D/2, 0))]
    pts = []
    for i in range(4):
        a, b = c[i], c[(i+1) % 4]
        n = max(1, int(round((b-a).length / step)))
        for k in range(n):
            pts.append(a.lerp(b, k/n))
    return pts

def project(p, W, D):
    tx = (W/2)/abs(p.x) if abs(p.x) > 1e-9 else 1e9
    ty = (D/2)/abs(p.y) if abs(p.y) > 1e-9 else 1e9
    t = min(tx, ty)
    return Vector((p.x*t, p.y*t, 0))

def corner_weight(p, We, De):
    corners = [Vector((-We/2,-De/2,0)), Vector((We/2,-De/2,0)), Vector((We/2,De/2,0)), Vector((-We/2,De/2,0))]
    d = min((p-c).length for c in corners)
    d0 = 0.34 * min(We, De)
    return max(0.0, 1.0 - d/d0) ** 2.2

def skirt(sc, name, We, De, Wt, Dt, z0, z1, lift, m, rows=4, step=0.34, x0=0.0):
    outer = rect_ring(We, De, step)
    inner = [project(p, Wt, Dt) for p in outer]
    wgt = [corner_weight(p, We, De) for p in outer]
    N = len(outer)
    verts, faces = [], []
    for j in range(rows+1):
        v = j/rows
        for i in range(N):
            p = outer[i].lerp(inner[i], v)
            z = z0 + (z1-z0)*v + lift*wgt[i]*(1-v)**2
            verts.append((p.x + x0, p.y, z))
    for j in range(rows):
        for i in range(N):
            a = j*N+i; b = j*N+(i+1) % N; c = (j+1)*N+(i+1) % N; d = (j+1)*N+i
            faces.append((a, b, c, d))
    return mesh_obj(sc, name, verts, faces, m), outer, inner, wgt

def gable_roof(sc, name, Wg, Dg, zs, zr, m, rows=3, step=0.42, x0=0.0):
    nx = max(2, int(round(Wg/step)))
    xs = [x0 - Wg/2 + Wg*k/nx for k in range(nx+1)]
    verts, faces = [], []
    for s in (-1, 1):
        base = len(verts)
        for j in range(rows+1):
            t = j/rows
            y = s*(Dg/2)*(1-t)
            z = zs + (zr-zs)*(t**0.85)
            for x in xs:
                verts.append((x, y, z))
        for j in range(rows):
            for k in range(nx):
                a = base + j*(nx+1)+k; b = a+1; c = a+(nx+1)+1; d = a+(nx+1)
                faces.append((a, b, c, d))
    return mesh_obj(sc, name, verts, faces, m)

def gable_end(sc, name, Wg, Dg, zs, zr, m, sgn, x0=0.0):
    x = x0 + sgn*Wg/2
    verts = [(x, -Dg/2, zs), (x, Dg/2, zs), (x, 0, zr)]
    return mesh_obj(sc, name, verts, [(0, 1, 2)], m)

def ridge(sc, name, a, b, w, h, m):
    a, b = Vector(a), Vector(b)
    d = b-a
    if d.length < 1e-6:
        return None
    dz = d.normalized()
    up = Vector((0, 0, 1))
    side = dz.cross(up)
    if side.length < 1e-6:
        side = Vector((1, 0, 0))
    side.normalize()
    up2 = side.cross(dz).normalized()
    verts = []
    for p in (a, b):
        for sx in (-1, 1):
            for sz in (0, 1):
                verts.append(p + side*(sx*w/2) + up2*(sz*h))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh_obj(sc, name, verts, faces, m)

def tile_ribs(sc, name, outer, inner, z0, z1, lift, wgt, m, frac=0.42, width=0.075, up=0.045, x0=0.0):
    verts, faces = [], []
    for i in range(len(outer)):
        for v0, v1 in ((0.03, 0.20), (0.20, frac)):
            a = outer[i].lerp(inner[i], v0); b = outer[i].lerp(inner[i], v1)
            za = z0 + (z1-z0)*v0 + lift*wgt[i]*(1-v0)**2 + up
            zb = z0 + (z1-z0)*v1 + lift*wgt[i]*(1-v1)**2 + up
            dirv = (Vector((b.x, b.y, zb)) - Vector((a.x, a.y, za)))
            side = dirv.cross(Vector((0, 0, 1)))
            if side.length < 1e-6:
                continue
            side = side.normalized()*(width/2)
            base = len(verts)
            verts += [(x0+a.x-side.x, a.y-side.y, za), (x0+a.x+side.x, a.y+side.y, za),
                      (x0+b.x+side.x, b.y+side.y, zb), (x0+b.x-side.x, b.y-side.y, zb)]
            faces.append((base, base+1, base+2, base+3))
    return mesh_obj(sc, name, verts, faces, m)


def eave_trim(sc, name, outer, z0, lift, wgt, m1, m2, x0=0.0, h1=0.30, h2=0.13):
    N = len(outer)
    v1, f1, v2, f2 = [], [], [], []
    for i in range(N):
        p, q = outer[i], outer[(i+1) % N]
        z = z0 + lift*wgt[i]
        zq = z0 + lift*wgt[(i+1) % N]
        b = len(v1)
        v1 += [(x0+p.x, p.y, z), (x0+q.x, q.y, zq), (x0+q.x, q.y, zq-h1), (x0+p.x, p.y, z-h1)]
        f1.append((b, b+1, b+2, b+3))
        c = len(v2)
        v2 += [(x0+p.x, p.y, z-h1), (x0+q.x, q.y, zq-h1), (x0+q.x, q.y, zq-h1-h2), (x0+p.x, p.y, z-h1-h2)]
        f2.append((c, c+1, c+2, c+3))
    mesh_obj(sc, name+"_Fascia", v1, f1, m1)
    mesh_obj(sc, name+"_Rafter", v2, f2, m2)


def gable_ribs(sc, name, Wg, Dg, zs, zr, m, x0=0.0, spacing=0.34, width=0.10, up=0.05, rows=4):
    n = max(2, int(round(Wg / spacing)))
    verts, faces = [], []
    for sgn in (-1, 1):
        for k in range(1, n):
            x = x0 - Wg/2 + Wg*k/n
            base = len(verts)
            for j in range(rows+1):
                t = 0.02 + 0.96*j/rows
                y = sgn*(Dg/2)*(1-t)
                z = zs + (zr-zs)*(t**0.85) + up
                verts += [(x-width/2, y, z), (x+width/2, y, z)]
            for j in range(rows):
                a = base + j*2
                faces.append((a, a+1, a+3, a+2))
    return mesh_obj(sc, name, verts, faces, m)


def crest_ridge(sc, name, x0, L, y, z, m, h=0.52, w0=0.56, w1=0.34, rise=0.34, segs=14):
    verts, faces = [], []
    for i in range(segs+1):
        t = -1 + 2*i/segs
        x = x0 + t*L/2
        zc = z + rise*(abs(t)**2.4)
        verts += [(x, y-w0/2, zc), (x, y+w0/2, zc), (x, y-w1/2, zc+h), (x, y+w1/2, zc+h)]
    for i in range(segs):
        a = i*4
        faces += [(a+2, a+6, a+7, a+3), (a, a+1, a+5, a+4),
                  (a, a+4, a+6, a+2), (a+1, a+3, a+7, a+5)]
    faces.append((0, 1, 3, 2))
    b = segs*4
    faces.append((b, b+2, b+3, b+1))
    return mesh_obj(sc, name, verts, faces, m)


def curved_tip(sc, name, base, sgn, m, out1=0.32, up1=0.55, back=0.12, up2=0.42, w=0.34, h=0.28):
    p0 = Vector(base)
    p1 = p0 + Vector((sgn*out1, 0, up1))
    p2 = p1 + Vector((-sgn*back, 0, up2))
    ridge(sc, name+"_a", p0, p1, w, h, m)
    ridge(sc, name+"_b", p1, p2, w*0.78, h*0.78, m)


def corner_tiles(sc, name, We, De, z0, lift, m, x0=0.0):
    for sx in (-1, 1):
        for sy in (-1, 1):
            for k, (out, up, w) in enumerate(((0.34, 0.10, 0.20), (0.52, 0.26, 0.18), (0.66, 0.46, 0.15))):
                p0 = (x0 + sx*(We/2-0.12), sy*(De/2-0.12), z0 + lift - 0.02)
                p1 = (x0 + sx*(We/2+out), sy*(De/2+out), z0 + lift + up)
                ridge(sc, name+"_%d%d_%d" % (sx, sy, k), p0, p1, w, 0.12, m)


def gable_ornament(sc, name, x0, sgn, Wg, Dg, zs, zr, m):
    x = x0 + sgn*(Wg/2 + 0.03)
    zw = zr - 0.80
    hw, hh, th = 0.30, 0.72, 0.055
    verts = []
    for dx in (-th, th):
        verts += [(x+dx, 0, zw+hh), (x+dx, hw, zw), (x+dx, 0, zw-hh), (x+dx, -hw, zw)]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    mesh_obj(sc, name+"_Xuanyu", verts, faces, m)
    ridge(sc, name+"_Seat", (x, -0.34, zw+hh-0.02), (x, 0.34, zw+hh-0.02), 0.07, 0.09, m)
    ridge(sc, name+"_Stem", (x, 0, zw+hh), (x, 0, zr-0.08), 0.07, 0.09, m)
    for sy in (-1, 1):
        ridge(sc, name+"_ReCao%d" % sy, (x, sy*(Dg/2-0.22), zs+0.95), (x, sy*(Dg/2-0.62), zs+0.52), 0.07, 0.11, m)


def hall(sc, tag, x0, W, D, double, M, roof_only=False, eave_z=None, gable_inset=3.2, eave_drop=0.85, eave_over=4.2, lower_rise=1.6):
    z = 1.0
    body_h = 4.6 if not double else 5.0
    if not roof_only:
        # podium
        box(sc, tag+"_Podium", (W+3.2, D+3.2, 1.0), (x0, 0, 0.5), M["stone"])
        for i in range(3):
            box(sc, tag+"_Step%d" % i, (6.0-i*0.8, 0.9, 0.34), (x0, -(D+3.2)/2-0.45-i*0.9, 0.17+i*0.34), M["stone"])
        z = 1.0
        body_h = 4.6 if not double else 5.0
        box(sc, tag+"_Body", (W-1.6, D-1.6, body_h), (x0, 0, z+body_h/2), M["wall"])
        # columns along the south face
        n = 6 if W > 20 else 5
        for k in range(n):
            cx = x0 - W/2 + 1.4 + (W-2.8)*k/(n-1)
            me = bpy.data.meshes.new(tag+"_Col%d" % k)
            bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=0.22, radius2=0.22, depth=body_h)
            for v in bm.verts: v.co += Vector((cx, -(D-1.6)/2-0.55, z+body_h/2))
            bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(tag+"_Col%d" % k, me); sc.collection.objects.link(ob)
            ob.data.materials.append(M["red"])
        box(sc, tag+"_Arch", (W-1.2, 0.5, 0.55), (x0, -(D-1.6)/2-0.55, z+body_h-0.2), M["beam"])
        box(sc, tag+"_Door", (3.2, 0.16, 3.2), (x0, -(D-1.6)/2-0.02, z+1.6), M["red"])
    eave = eave_z if eave_z is not None else z + body_h
    if not double:
        We, De = W+3.6, D+3.6
        Wg, Dg = We-2*gable_inset, De*0.56
        skirt_ob, outer, inner, wgt = skirt(sc, tag+"_Skirt", We, De, Wg, Dg, eave, eave+2.0, eave_drop, M["tile"], x0=x0)
        eave_trim(sc, tag+"_Eave", outer, eave, eave_drop, wgt, M["tile"], M["beam"], x0=x0)
        gable_roof(sc, tag+"_Gable", Wg, Dg, eave+2.0, eave+2.0+2.5, M["tile"], x0=x0)
        gable_ribs(sc, tag+"_GableRibs", Wg, Dg, eave+2.0, eave+4.5, M["rib"], x0=x0)
        for s in (-1, 1):
            gable_end(sc, tag+"_GableEnd%d" % s, Wg, Dg, eave+2.0, eave+4.5, M["wall"], s, x0=x0)
            ridge(sc, tag+"_GableBase%d" % s, (x0+s*Wg/2, -Dg/2, eave+2.0), (x0+s*Wg/2, Dg/2, eave+2.0), 0.24, 0.22, M["ridge"])
            gable_ornament(sc, tag+"_Orn%d" % s, x0, s, Wg, Dg, eave+2.0, eave+4.5, M["rim"])
            ridge(sc, tag+"_Barge%d%d" % (s, 1), (x0+s*Wg/2, -Dg/2, eave+2.0), (x0+s*Wg/2, 0, eave+4.5), 0.26, 0.24, M["ridge"])
            ridge(sc, tag+"_Barge%d%d" % (s, -1), (x0+s*Wg/2, Dg/2, eave+2.0), (x0+s*Wg/2, 0, eave+4.5), 0.26, 0.24, M["ridge"])
        tile_ribs(sc, tag+"_Ribs", outer, inner, eave, eave+2.0, eave_drop, wgt, M["rib"], frac=0.55, width=0.11, x0=x0)
        crest_ridge(sc, tag+"_Crest", x0, Wg+0.9, 0, eave+4.46, M["ridge"])
        for s in (-1, 1):
            curved_tip(sc, tag+"_CrestTip%d" % s, (x0+s*(Wg/2+0.30), 0, eave+4.58), s, M["ridge"])
        corner_tiles(sc, tag+"_CornerTile", We, De, eave, eave_drop, M["tile"], x0=x0)
        for sx in (-1, 1):
            for sy in (-1, 1):
                ridge(sc, tag+"_Hip%d%d" % (sx, sy), (x0+sx*We/2, sy*De/2, eave+0.1),
                      (x0+sx*Wg/2, sy*Dg/2, eave+2.0), 0.3, 0.26, M["ridge"])
    else:
        # lower eave ring
        We, De = W+eave_over, D+eave_over
        _, outerL, _, wgtL = skirt(sc, tag+"_LowerSkirt", We, De, W+0.4, D+0.4, eave, eave+lower_rise, 0.9, M["tile"], x0=x0)
        eave_trim(sc, tag+"_LowerEave", outerL, eave, 0.9, wgtL, M["tile"], M["beam"], x0=x0)
        box(sc, tag+"_Attic", (W-4.4, D-4.4, 2.7), (x0, 0, eave+lower_rise+1.35), M["wall"])
        e2 = eave+lower_rise+2.7
        We2, De2 = (W-4.4)+3.4, (D-4.4)+3.4
        Wg, Dg = We2-2*2.8, De2*0.56
        _, outer2, inner2, wgt2 = skirt(sc, tag+"_UpperSkirt", We2, De2, Wg, Dg, e2, e2+1.3, 0.7, M["tile"], x0=x0)
        eave_trim(sc, tag+"_UpperEave", outer2, e2, 0.7, wgt2, M["tile"], M["beam"], x0=x0)
        gable_roof(sc, tag+"_UpperGable", Wg, Dg, e2+1.3, e2+1.3+2.2, M["tile"], x0=x0)
        gable_ribs(sc, tag+"_UpperGableRibs", Wg, Dg, e2+1.3, e2+3.5, M["rib"], x0=x0)
        for s in (-1, 1):
            gable_end(sc, tag+"_GableEnd%d" % s, Wg, Dg, e2+1.3, e2+3.5, M["wall"], s, x0=x0)
            ridge(sc, tag+"_GableBase%d" % s, (x0+s*Wg/2, -Dg/2, e2+1.3), (x0+s*Wg/2, Dg/2, e2+1.3), 0.24, 0.22, M["ridge"])
            gable_ornament(sc, tag+"_Orn%d" % s, x0, s, Wg, Dg, e2+1.3, e2+3.5, M["rim"])
        crest_ridge(sc, tag+"_Crest", x0, Wg+0.9, 0, e2+3.46, M["ridge"])
        for s in (-1, 1):
            curved_tip(sc, tag+"_CrestTip%d" % s, (x0+s*(Wg/2+0.30), 0, e2+3.58), s, M["ridge"])
        corner_tiles(sc, tag+"_UpperCornerTile", We2, De2, e2, 0.7, M["tile"], x0=x0)
        corner_tiles(sc, tag+"_LowerCornerTile", We, De, eave, 0.9, M["tile"], x0=x0)
        for sx in (-1, 1):
            for sy in (-1, 1):
                ridge(sc, tag+"_Hip%d%d" % (sx, sy), (x0+sx*We/2, sy*De/2, eave+0.1),
                      (x0+sx*(W+0.4)/2, sy*(D+0.4)/2, eave+1.5), 0.32, 0.28, M["ridge"])
                ridge(sc, tag+"_UpperHip%d%d" % (sx, sy), (x0+sx*We2/2, sy*De2/2, e2+0.1),
                      (x0+sx*Wg/2, sy*Dg/2, e2+1.1), 0.26, 0.24, M["ridge"])
                ridge(sc, tag+"_Barge%d%d" % (sx, sy), (x0+sx*Wg/2, sy*Dg/2, e2+1.1),
                      (x0+sx*Wg/2, 0, e2+3.5), 0.24, 0.22, M["ridge"])

def main():
    sc = ensure_scene()
    M = {
        "tile": mat("GX_Tile", (0.16, 0.17, 0.18), 0.85),
        "rib": mat("GX_TileRib", (0.11, 0.12, 0.13), 0.9),
        "ridge": mat("GX_Ridge", (0.07, 0.075, 0.08), 0.8),
        "red": mat("GX_Red", (0.32, 0.045, 0.035), 0.6),
        "wall": mat("GX_Wall", (0.82, 0.78, 0.68), 0.85),
        "stone": mat("GX_Stone", (0.55, 0.53, 0.49), 0.9),
        "beam": mat("GX_Beam", (0.10, 0.07, 0.05), 0.75),
        "rim": mat("GX_Rim", (0.24, 0.10, 0.06), 0.7),
    }
    hall(sc, "GX_Single", -19.0, 18.0, 11.0, False, M)
    hall(sc, "GX_Double", 19.0, 24.0, 13.0, True, M)
    cam_d = bpy.data.cameras.new("GX_Cam"); cam_d.type = "ORTHO"; cam_d.ortho_scale = 62.0
    cam = bpy.data.objects.new("GX_Cam", cam_d); sc.collection.objects.link(cam)
    target = Vector((0, 0, 4.0))
    dirv = Vector((0.92, -1.0, 0.60)).normalized()
    cam.location = target + dirv*90
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sun_d = bpy.data.lights.new("GX_Sun", "SUN"); sun_d.energy = 3.4; sun_d.angle = math.radians(4)
    sun = bpy.data.objects.new("GX_Sun", sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0, math.radians(35))
    fill_d = bpy.data.lights.new("GX_Fill", "SUN"); fill_d.energy = 0.8
    fill = bpy.data.objects.new("GX_Fill", fill_d); sc.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(65), 0, math.radians(-140))
    r = sc.render
    r.engine = "BLENDER_EEVEE"
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1600, 900, 100
    r.image_settings.file_format = "PNG"
    r.filepath = OUT + "gx_r1_roof.png"
    r.film_transparent = False
    bpy.ops.render.render(write_still=True)
    tris = sum(len(ob.data.polygons) for ob in sc.objects if ob.type == "MESH")
    dims = [tuple(round(v, 2) for v in ob.dimensions) for ob in sc.objects if ob.name.startswith(("GX_Single_Skirt", "GX_Double_LowerSkirt"))]
    return {"objects": len(sc.objects), "faces": tris, "skirt_dims": dims, "file": r.filepath}

__r = main()
print("@@JSON@@" + json.dumps(__r))
