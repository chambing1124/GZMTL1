# -*- coding: utf-8 -*-
"""
gzlib - shared Blender helpers for the GZ Metro Line 1 roaming project (Blender 5.3).
Conventions
  * 1 unit = 1 m, Z-up (glTF export converts to Y-up).
  * Object / mesh / material names are ASCII (web/GLB safe); Chinese names live in custom props ("name_zh").
  * Repeated modules are linked duplicates of a master mesh (shared mesh data -> one glTF mesh, many nodes).
  * UVs are written in "texture tiles": material["tile_m"] = (u_size_m, v_size_m) -> no Mapping nodes needed
    (keeps materials glTF-exportable without KHR_texture_transform).
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

ROOT = os.environ.get("GZL1_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, "textures")


# ------------------------------------------------------------------ scene / collections
def reset_file():
    """Fresh empty data (only used by the headless build scripts on a new file)."""
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights,
                 bpy.data.curves, bpy.data.node_groups, bpy.data.worlds, bpy.data.texts):
        for d in list(coll):
            try:
                coll.remove(d)
            except Exception:
                pass
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


def coll(name, parent=None, exclude=False, hide_render=False, color=None):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    par = parent if parent is not None else bpy.context.scene.collection
    if c.name not in [x.name for x in par.children]:
        par.children.link(c)
    c.hide_render = hide_render
    if color:
        c.color_tag = color
    if exclude:
        lc = find_layer_coll(bpy.context.view_layer.layer_collection, c.name)
        if lc:
            lc.exclude = True
    return c


def find_layer_coll(lc, name):
    if lc.collection.name == name:
        return lc
    for ch in lc.children:
        r = find_layer_coll(ch, name)
        if r:
            return r
    return None


def link(ob, c):
    for uc in list(ob.users_collection):
        uc.objects.unlink(ob)
    c.objects.link(ob)
    return ob


# ------------------------------------------------------------------ images / materials
_IMG = {}


def img(rel, non_color=False):
    path = os.path.join(TEX, rel)
    key = (path, non_color)
    if key in _IMG:
        return _IMG[key]
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    _IMG[key] = im
    return im


def _principled(m):
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    p = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if p is None:
        p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    if out is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
    if not out.inputs["Surface"].is_linked:
        nt.links.new(p.outputs["BSDF"], out.inputs["Surface"])
    p.location = (0, 0); out.location = (350, 0)
    return nt, p


def srgb_to_lin(c):
    def f(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255.0) if x > 1.0 else f(x) for x in c)


def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, tex=None, rough_tex=None, tile=(1.0, 1.0),
        emit=None, emit_strength=0.0, emit_tex=False, alpha_tex=False, alpha=1.0, transmission=0.0,
        ior=1.45, thin=False, spec=0.5, desc="", srgb=True):
    """Principled material, glTF-compatible graph. color in sRGB 0-1 (or 0-255)."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    nt, p = _principled(m)
    lin = srgb_to_lin(color) if srgb else tuple(color)
    p.inputs["Base Color"].default_value = (*lin[:3], 1.0)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["IOR"].default_value = ior
    p.inputs["Specular IOR Level"].default_value = spec
    m.diffuse_color = (*lin[:3], 1.0)
    m.roughness = rough; m.metallic = metal
    if tex:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img(tex); t.location = (-450, 200)
        t.interpolation = "Linear"
        nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
        if emit_tex:
            nt.links.new(t.outputs["Color"], p.inputs["Emission Color"])
        if alpha_tex:
            nt.links.new(t.outputs["Alpha"], p.inputs["Alpha"])
            m.surface_render_method = "BLENDED"
            try:
                m.use_transparency_overlap = False
            except Exception:
                pass
    if rough_tex:
        r = nt.nodes.new("ShaderNodeTexImage"); r.image = img(rough_tex, non_color=True); r.location = (-450, -100)
        nt.links.new(r.outputs["Color"], p.inputs["Roughness"])
    if emit is not None or emit_tex:
        if emit is not None and not emit_tex:
            el = srgb_to_lin(emit)
            p.inputs["Emission Color"].default_value = (*el[:3], 1.0)
        p.inputs["Emission Strength"].default_value = emit_strength
    if transmission > 0:
        p.inputs["Transmission Weight"].default_value = transmission
        if thin and "Thin Wall" in p.inputs:
            p.inputs["Thin Wall"].default_value = True
    if alpha < 1.0:
        p.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    m["tile_m"] = list(tile)
    if desc:
        m["desc"] = desc
    return m


def tile_of(m):
    t = m.get("tile_m") if m else None
    return (float(t[0]), float(t[1])) if t else (1.0, 1.0)


# ------------------------------------------------------------------ mesh building
class MB:
    """Tiny mesh builder: collect verts/faces/uvs/material slots then emit a mesh object."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m, uvs=None, auto_uv=True, flip=False):
        pts = [Vector(p) for p in pts]
        if flip:
            pts = pts[::-1]
            if uvs:
                uvs = uvs[::-1]
        vs = [self.bm.verts.new(p) for p in pts]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.mi(m)
        if uvs:
            for lp, uv in zip(f.loops, uvs):
                lp[self.uv].uv = uv
        elif auto_uv:
            self._proj(f, m)
        return f

    def _proj(self, f, m, origin=(0, 0, 0)):
        tu, tv = tile_of(m)
        n = f.normal if f.normal.length > 0 else Vector((0, 0, 1))
        ax = max(range(3), key=lambda i: abs(n[i]))
        for lp in f.loops:
            co = lp.vert.co
            if ax == 2:
                u, v = co.x, co.y if n.z > 0 else -co.y
            elif ax == 0:
                u, v = (co.y if n.x > 0 else -co.y), co.z
            else:
                u, v = (-co.x if n.y > 0 else co.x), co.z
            lp[self.uv].uv = (u / tu, v / tv)

    def box(self, x0, y0, z0, x1, y1, z1, m, faces="all", mats=None):
        """Axis aligned box. faces: 'all' or a set of '+x','-x','+y','-y','+z','-z'. mats: per-face overrides."""
        P = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        F = {"-z": (0, 3, 2, 1), "+z": (4, 5, 6, 7), "-y": (0, 1, 5, 4), "+y": (2, 3, 7, 6), "-x": (3, 0, 4, 7), "+x": (1, 2, 6, 5)}
        out = []
        for k, idx in F.items():
            if faces != "all" and k not in faces:
                continue
            mm = (mats or {}).get(k, m)
            out.append(self.face([P[i] for i in idx], mm))
        return out

    def quad_uv(self, p0, p1, p2, p3, m, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        """Explicit UV quad (for texture-mapped signs). Points CCW seen from the front."""
        return self.face([p0, p1, p2, p3], m, uvs=list(uv))

    def prism(self, poly, z0, z1, m_side, m_top=None, m_bot=None, side_uv="perim", cap_top=True, cap_bot=False):
        """Extrude a CCW 2D polygon. Side UVs follow the perimeter (u=distance, v=z)."""
        n = len(poly)
        tu, tv = tile_of(m_side)
        acc = 0.0
        for i in range(n):
            a = poly[i]; b = poly[(i + 1) % n]
            L = math.dist(a, b)
            if L < 1e-6:
                continue
            uv = [(acc / tu, z0 / tv), ((acc + L) / tu, z0 / tv), ((acc + L) / tu, z1 / tv), (acc / tu, z1 / tv)]
            self.face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], m_side, uvs=uv)
            acc += L
        if cap_top:
            self.cap(poly, z1, m_top or m_side, up=True)
        if cap_bot:
            self.cap(poly, z0, m_bot or m_side, up=False)

    def cap(self, poly, z, m, up=True, holes=None):
        """Triangulated cap (supports holes) via mathutils.geometry.tessellate_polygon."""
        from mathutils.geometry import tessellate_polygon
        rings = [[Vector((p[0], p[1], z)) for p in poly]] + [[Vector((p[0], p[1], z)) for p in h] for h in (holes or [])]
        flat = [v for r in rings for v in r]
        tris = tessellate_polygon(rings)
        tu, tv = tile_of(m)
        for t in tris:
            pts = [flat[i] for i in t]
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            if (nrm.z > 0) != up:
                pts = pts[::-1]
            self.face(pts, m, uvs=[(p.x / tu, p.y / tv) for p in pts])

    def cylinder(self, cx, cy, z0, z1, r, seg, m, cap_top=False, cap_bot=False, r_top=None):
        r_top = r if r_top is None else r_top
        tu, tv = tile_of(m)
        circ = 2 * math.pi * r
        for i in range(seg):
            a0 = 2 * math.pi * i / seg; a1 = 2 * math.pi * (i + 1) / seg
            p0 = (cx + r * math.cos(a0), cy + r * math.sin(a0), z0); p1 = (cx + r * math.cos(a1), cy + r * math.sin(a1), z0)
            p2 = (cx + r_top * math.cos(a1), cy + r_top * math.sin(a1), z1); p3 = (cx + r_top * math.cos(a0), cy + r_top * math.sin(a0), z1)
            u0 = circ * i / seg / tu; u1 = circ * (i + 1) / seg / tu
            self.face([p0, p1, p2, p3], m, uvs=[(u0, z0 / tv), (u1, z0 / tv), (u1, z1 / tv), (u0, z1 / tv)])
        if cap_top:
            self.face([(cx + r_top * math.cos(2 * math.pi * i / seg), cy + r_top * math.sin(2 * math.pi * i / seg), z1) for i in range(seg)], m)
        if cap_bot:
            self.face([(cx + r * math.cos(2 * math.pi * i / seg), cy + r * math.sin(2 * math.pi * i / seg), z0) for i in range(seg)][::-1], m)

    def tube_x(self, profile_yz, x0, x1, m, cap=True, v_scale=1.0):
        """Extrude a closed YZ profile along X (rails, conductor rail, handrails)."""
        n = len(profile_yz)
        tu, tv = tile_of(m)
        acc = 0.0
        for i in range(n):
            a = profile_yz[i]; b = profile_yz[(i + 1) % n]
            L = math.dist(a, b)
            self.face([(x0, a[0], a[1]), (x0, b[0], b[1]), (x1, b[0], b[1]), (x1, a[0], a[1])], m,
                      uvs=[(acc / tv, x0 / tu), ((acc + L) / tv, x0 / tu), ((acc + L) / tv, x1 / tu), (acc / tv, x1 / tu)])
            acc += L
        if cap:
            self.face([(x0, p[0], p[1]) for p in profile_yz][::-1], m)
            self.face([(x1, p[0], p[1]) for p in profile_yz], m)

    def transform(self, mat4):
        bmesh.ops.transform(self.bm, matrix=mat4, verts=self.bm.verts)

    def build(self, c=None, smooth_angle=None, merge=0.0005):
        if merge:
            bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=merge)
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        (c or bpy.context.scene.collection).objects.link(ob)
        if smooth_angle is not None:
            try:
                me.shade_smooth()
                with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
                    bpy.ops.object.shade_auto_smooth(angle=math.radians(smooth_angle))
            except Exception:
                pass
        return ob


def instance(master, name, loc=(0, 0, 0), rot_z=0.0, c=None, scale=(1, 1, 1), rot=None):
    ob = bpy.data.objects.new(name, master.data)
    ob.location = loc
    ob.rotation_euler = rot if rot is not None else (0, 0, rot_z)
    ob.scale = scale
    for k in master.keys():
        if k not in ("_RNA_UI",):
            try:
                ob[k] = master[k]
            except Exception:
                pass
    ob["master"] = master.name
    (c or bpy.context.scene.collection).objects.link(ob)
    return ob


def tag(ob, **kw):
    for k, v in kw.items():
        ob[k] = v
    return ob


def mark_asset(ob, desc="", tags=()):
    try:
        ob.asset_mark()
        ob.asset_data.description = desc
        for t in tags:
            ob.asset_data.tags.new(t, skip_if_exists=True)
    except Exception as e:
        print("asset mark failed", ob.name, e)


def tri_count(ob):
    me = ob.data
    if not hasattr(me, "polygons"):
        return 0
    return sum(len(p.vertices) - 2 for p in me.polygons)


# ------------------------------------------------------------------ people (scale reference)
def human_mesh(name, height=1.72, build=1.0, pose="stand", m_cloth=None, m_pants=None, m_skin=None, m_hair=None, bag=False):
    """Low-poly mannequin (~300 tris). Origin at feet centre, front faces -Y. Scale reference only.
    To face a 2D direction (dx, dy): rot_z = atan2(dx, -dy)."""
    mb = MB(name)
    s = height / 1.72
    swing = {"stand": (0.0, 0.0), "walk": (0.30, -0.26), "walk2": (-0.26, 0.30)}[pose]
    hip = 0.86
    for side, sw in ((-1, swing[0]), (1, swing[1])):
        lg = MB("tmp")
        lg.box(-0.065, -0.075, 0.0, 0.065, 0.075, hip, m_pants)
        lg.box(-0.058, -0.16, 0.0, 0.058, 0.07, 0.075, m_hair or m_pants)          # shoe, toe to -Y
        lg.transform(Matrix.Translation((0, 0, -hip)))
        lg.transform(Matrix.Rotation(sw, 4, "X"))
        lg.transform(Matrix.Translation((side * 0.088 * build, 0, hip)))
        _merge(mb, lg)
    mb.box(-0.165 * build, -0.10, 0.84, 0.165 * build, 0.11, 1.38, m_cloth)       # torso
    mb.box(-0.19 * build, -0.09, 1.28, 0.19 * build, 0.10, 1.44, m_cloth)         # shoulders
    mb.box(-0.045, -0.04, 1.43, 0.045, 0.05, 1.50, m_skin)                         # neck
    hc = Vector((0, 0.0, 1.605)); rx, ry, rz = 0.085, 0.10, 0.115
    rings, seg = 5, 8
    pts = [[hc + Vector((rx * math.sin(math.pi * i / rings) * math.cos(2 * math.pi * j / seg),
                         ry * math.sin(math.pi * i / rings) * math.sin(2 * math.pi * j / seg),
                         rz * math.cos(math.pi * i / rings))) for j in range(seg)] for i in range(rings + 1)]
    for i in range(rings):
        for j in range(seg):
            a_, b_, c_, d_ = pts[i][j], pts[i][(j + 1) % seg], pts[i + 1][(j + 1) % seg], pts[i + 1][j]
            mm = m_hair if (i <= 1 or (i == 2 and a_.y > 0.02)) else m_skin
            if i == 0:
                mb.face([a_, d_, c_], mm)
            elif i == rings - 1:
                mb.face([a_, d_, b_], mm)
            else:
                mb.face([a_, d_, c_, b_], mm)
    for side, sw in ((-1, -swing[0] * 0.7), (1, -swing[1] * 0.7)):
        am = MB("tmp")
        am.box(-0.045, -0.05, -0.60, 0.045, 0.05, 0.0, m_cloth)
        am.box(-0.04, -0.045, -0.74, 0.04, 0.045, -0.60, m_skin)
        am.transform(Matrix.Rotation(sw, 4, "X"))
        am.transform(Matrix.Translation((side * 0.215 * build, 0, 1.42)))
        _merge(mb, am)
    if bag:
        mb.box(-0.14, 0.11, 0.95, 0.14, 0.25, 1.36, m_hair or m_pants)
    if abs(s - 1.0) > 1e-4:
        mb.transform(Matrix.Scale(s, 4))
    return mb


def _merge(dst, src):
    """Append src MB geometry into dst MB (materials remapped)."""
    remap = {i: dst.mi(m) for i, m in enumerate(src.mats)}
    vmap = {}
    for v in src.bm.verts:
        vmap[v] = dst.bm.verts.new(v.co)
    for f in src.bm.faces:
        nf = dst.bm.faces.new([vmap[v] for v in f.verts])
        nf.material_index = remap.get(f.material_index, 0)
        for l_src, l_dst in zip(f.loops, nf.loops):
            l_dst[dst.uv].uv = l_src[src.uv].uv
    src.bm.free()


# ------------------------------------------------------------------ render helpers
def set_cycles(scene, samples=128, w=1920, h=1080, threshold=0.02, look="AgX - Medium Low Contrast", exposure=0.0):
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        print(e)
    cy = scene.cycles
    cy.device = "CPU"
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = threshold
    cy.use_denoising = True
    try:
        cy.denoiser = "OPENIMAGEDENOISE"
    except TypeError:
        pass
    cy.max_bounces = 8; cy.diffuse_bounces = 3; cy.glossy_bounces = 3
    cy.transmission_bounces = 8; cy.transparent_max_bounces = 8; cy.volume_bounces = 0
    cy.caustics_reflective = False; cy.caustics_refractive = False
    cy.blur_glossy = 1.0
    try:
        cy.use_light_tree = True
    except Exception:
        pass
    scene.render.resolution_x = w; scene.render.resolution_y = h; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = look
    except TypeError as e:
        print("look", e)
    scene.view_settings.exposure = exposure
    scene.render.use_persistent_data = True


def setup_grade(scene, saturation=0.82, contrast=0.0, name="GZL1_Grade"):
    """Low-saturation grade in the compositor (5.x node-group compositor)."""
    try:
        ng = bpy.data.node_groups.get(name) or bpy.data.node_groups.new(name, "CompositorNodeTree")
        for n in list(ng.nodes):
            ng.nodes.remove(n)
        if not any(i.name == "Image" for i in ng.interface.items_tree if getattr(i, "in_out", "") == "OUTPUT"):
            ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        rl = ng.nodes.new("CompositorNodeRLayers"); rl.location = (-500, 0)
        hs = ng.nodes.new("CompositorNodeHueSat"); hs.location = (-150, 0)
        out = ng.nodes.new("NodeGroupOutput"); out.location = (200, 0)
        # inputs by name (5.x: Hue/Saturation/Value/Fac sockets)
        for inp in hs.inputs:
            if inp.name == "Saturation":
                inp.default_value = saturation
        ng.links.new(rl.outputs["Image"], hs.inputs["Image"])
        ng.links.new(hs.outputs["Image"], out.inputs[0])
        scene.compositing_node_group = ng
        scene.render.use_compositing = True
        return True
    except Exception as e:
        print("grade setup failed:", e)
        return False


def camera(name, loc, look_at=None, rot=None, lens=24.0, c=None, sensor=36.0, shift_y=0.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens; cd.sensor_width = sensor; cd.shift_y = shift_y
    cd.clip_start = 0.05; cd.clip_end = 3000
    ob = bpy.data.objects.new(name, cd)
    ob.location = loc
    if look_at is not None:
        d = Vector(look_at) - Vector(loc)
        ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    elif rot is not None:
        ob.rotation_euler = [math.radians(a) for a in rot]
    (c or bpy.context.scene.collection).objects.link(ob)
    return ob
