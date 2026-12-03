# -*- coding: utf-8 -*-
"""
Chen Clan Academy (陈家祠) - import the owner's preliminary model (assets/export/raw/chen_hall_user_v0.glb),
inspect, refine and export for the web.
  blender -b --factory-startup -P scripts/20_chen_hall.py -- --inspect          (renders review views only)
  blender -b --factory-startup -P scripts/20_chen_hall.py -- --build [--preview] (refine + export)
Web placement: data/content/stations/CJC.json landmark CJC-L1 (tile coords, front faces south).
"""
import bpy, bmesh, os, sys, math, importlib
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gzlib as G
importlib.reload(G)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SRC = os.path.join(G.ROOT, "assets", "export", "raw", "chen_hall_user_v0.glb")
PREV = os.path.join(G.ROOT, ".tmp", "prev")
os.makedirs(PREV, exist_ok=True)

G.reset_file()
scn = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=SRC)
objs = [o for o in scn.objects if o.type == "MESH"]
mn = Vector((1e9, 1e9, 1e9)); mx = -mn
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
print("@@BOUNDS", tuple(round(v, 2) for v in mn), tuple(round(v, 2) for v in mx), "objects", len(objs))
groups = {}
for o in objs:
    k = o.name.split("_")[0] + "_" + (o.name.split("_")[1] if "_" in o.name else "")
    groups[k] = groups.get(k, 0) + 1
print("@@GROUPS", sorted(groups.items(), key=lambda kv: -kv[1])[:40])
mats = {}
for o in objs:
    for s in o.material_slots:
        if s.material:
            mats[s.material.name] = mats.get(s.material.name, 0) + 1
print("@@MATS", mats)


def review(prefix, spp=20):
    w = bpy.data.worlds.new("W"); scn.world = w
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.62, 0.65, 0.68, 1); bg.inputs["Strength"].default_value = 0.8
    sd = bpy.data.lights.new("Sun", "SUN"); sd.energy = 3.0
    so = bpy.data.objects.new("Sun", sd); so.rotation_euler = (math.radians(48), 0, math.radians(150)); scn.collection.objects.link(so)
    g = G.MB("Ground"); g.box(-80, -80, -0.02, 80, 80, 0.0, G.mat("M_Ground", (150, 146, 138), rough=0.9)); g.build()
    G.set_cycles(scn, samples=spp, w=1280, h=720, threshold=0.08)
    c = (mn + mx) / 2
    R = (mx - mn).length
    # Blender frame after glTF import: front of the hall faces -Y (glTF +Z)
    views = {"front34": (c + Vector((R * 0.45, -R * 0.75, R * 0.22)), c + Vector((0, 0, 3))),
             "front_eye": (Vector((0, mn.y - 14, 1.6)), Vector((0, 0, 5.5))),
             "top": (c + Vector((0.01, -R * 0.3, R * 1.0)), c),
             "court": (Vector((6, mn.y + 18, 1.6)), Vector((-2, mn.y + 40, 4.0)))}
    for nm, (loc, look) in views.items():
        cam = G.camera("CAM_" + nm, tuple(loc), look_at=tuple(look), lens=24 if nm != "top" else 30)
        scn.camera = cam
        scn.render.filepath = os.path.join(PREV, f"{prefix}_{nm}.png")
        bpy.ops.render.render(write_still=True)
        print("@@RENDER", scn.render.filepath)


if "--inspect" in argv:
    review("chen_in")

# =============================================================================== build / refine
if "--build" in argv:
    import json
    U = "surfaces/"
    SCALE = 1.25                    # model 67 x 64 m -> ~84 x 80 m, the documented 80 m x 80 m main compound
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
    # 1) remove paving joint strips and the blocky ridge stand-ins (replaced by textures / crest cards)
    removed = 0
    ridges = []
    for o in list(scn.objects):
        if o.type != "MESH":
            continue
        n = o.name
        if n.startswith("Joint_") or "_ridge_f" in n:
            bpy.data.objects.remove(o, do_unlink=True); removed += 1
        elif n.endswith("_ridge") or "_ridge." in n:
            ridges.append(o)
    print("@@REMOVED", removed, "ridges", [r.name for r in ridges])
    # 2) materials (low saturation, Lingnan palette)
    M = dict(
        brick=G.mat("M_Chen_QingBrick", (150, 154, 154), 0.85, tex=U + "T_Brick_Qing.png", tile=(1.2, 0.6)),
        granite=G.mat("M_Chen_Granite", (190, 186, 178), 0.7, tex=U + "T_Granite_Court.png", tile=(2.4, 2.4)),
        roof=G.mat("M_Chen_RoofTile", (128, 132, 128), 0.75, tex=U + "T_Roof_GreyTile.png", tile=(1.2, 1.2)),
        crest=G.mat("M_Chen_RidgeCrest", (255, 255, 255), 0.5, tex=U + "T_ChenRidge_Crest.png", alpha_tex=True),
    )
    M["crest"].use_backface_culling = False
    try:
        M["crest"].surface_render_method = "DITHERED"
        M["crest"].blend_method = "CLIP"
    except Exception:
        pass
    remap = {"C_White": M["brick"], "C_Brick": M["brick"], "C_Stone": M["granite"], "C_Tile": M["roof"]}
    def tint(name, rgb):
        m = bpy.data.materials.get(name)
        if not m:
            return
        p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        p.inputs["Base Color"].default_value = (*G.srgb_to_lin(rgb), 1.0)
    tint("C_Wood", (84, 62, 48)); tint("C_Red", (118, 52, 42)); tint("C_Gold", (156, 128, 72)); tint("C_Green", (62, 86, 72)); tint("C_Ridge", (78, 96, 86))
    # 3) metric box-projected UVs for re-textured faces; flat dark ground pieces become granite
    big_flat = []
    for o in scn.objects:
        if o.type != "MESH":
            continue
        for s in o.material_slots:
            if s.material and s.material.name in remap:
                s.material = remap[s.material.name]
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        dx = max(v.x for v in bb) - min(v.x for v in bb); dy = max(v.y for v in bb) - min(v.y for v in bb); dz = max(v.z for v in bb) - min(v.z for v in bb)
        if dx * dy > 60 and dz < 0.4 and max(v.z for v in bb) < 0.5:
            big_flat.append(o)
            for s in o.material_slots:
                s.material = M["granite"]
        me = o.data
        if not me.uv_layers:
            me.uv_layers.new(name="UVMap")
        bm = bmesh.new(); bm.from_mesh(me)
        uvl = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")
        mw = o.matrix_world
        for f in bm.faces:
            mat = o.material_slots[f.material_index].material if f.material_index < len(o.material_slots) else None
            if mat not in (M["brick"], M["granite"], M["roof"]):
                continue
            tu, tv = G.tile_of(mat)
            nrm = (mw.to_3x3() @ f.normal).normalized()
            ax = max(range(3), key=lambda i: abs(nrm[i]))
            for lp in f.loops:
                w = mw @ lp.vert.co
                if ax == 2:
                    u, v = w.x, w.y
                elif ax == 1:
                    u, v = w.x, w.z
                else:
                    u, v = w.y, w.z
                lp[uvl].uv = (u / tu, v / tv)
        bm.to_mesh(me); bm.free()
    print("@@GROUND_PIECES", [o.name for o in big_flat][:12])
    # 4) ridge crest cards (ceramic figure ridges): the central hall (聚贤堂) gets the tallest crest
    for r in ridges:
        bb = [r.matrix_world @ Vector(c) for c in r.bound_box]
        x0, x1 = min(v.x for v in bb), max(v.x for v in bb)
        ytop = sum(v.y for v in bb) / 8
        ztop = max(v.z for v in bb)
        hgt = 2.4 if "Mid" in r.name else 1.7
        mb = G.MB(f"SM_ChenHall_Crest_{r.name}")
        mb.quad_uv((x0, ytop, ztop - 0.05), (x1, ytop, ztop - 0.05), (x1, ytop, ztop + hgt), (x0, ytop, ztop + hgt), M["crest"])
        mb.build()
    # 5) collision footprints (local, after recentring + scale) for the web
    cols = []
    for o in scn.objects:
        if o.type != "MESH":
            continue
        n = o.name
        if not (n.startswith(("Perim_", "Wing_", "Gate_side")) or n.endswith(("_side1", "_side-1", "_rear")) or "_ws" in n):
            continue
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        xs = [(v.x - cx) * SCALE for v in bb]; ys = [(v.y - cy) * SCALE for v in bb]
        if max(v.z for v in bb) < 0.8:
            continue
        cols.append([round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)])
    # 6) join everything into one multi-material mesh, recentre, scale, name per convention
    meshes = [o for o in scn.objects if o.type == "MESH" and o.name not in ("Ground",)]
    for o in scn.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    with bpy.context.temp_override(active_object=meshes[0], selected_editable_objects=meshes, selected_objects=meshes):
        bpy.ops.object.join()
    hall = bpy.context.view_layer.objects.active
    hall.name = "SM_ChenHall"; hall.data.name = "SM_ChenHall"
    hall.data.transform(Matrix.Translation((-cx, -cy, 0)))
    hall.data.transform(Matrix.Scale(SCALE, 4))
    hall.location = (0, 0, 0); hall.rotation_euler = (0, 0, 0); hall.scale = (1, 1, 1)
    for p_ in hall.data.polygons:
        p_.use_smooth = False
    tris = sum(len(p_.vertices) - 2 for p_ in hall.data.polygons)
    print("@@HALL tris", tris, "materials", len(hall.data.materials), "colliders", len(cols))
    out_raw = os.path.join(G.ROOT, "assets", "export", "raw", "SM_ChenHall.glb")
    for o in scn.objects:
        o.select_set(o == hall)
    bpy.ops.export_scene.gltf(filepath=out_raw, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_lights=False, export_cameras=False)
    json.dump({"units": "metre", "frame": "local, front (main gate) faces -Y Blender = +Z three = south", "scale": SCALE,
               "footprint": [round((mn.x - cx) * SCALE, 2), round((mn.y - cy) * SCALE, 2), round((mx.x - cx) * SCALE, 2), round((mx.y - cy) * SCALE, 2)],
               "boxes": cols}, open(out_raw.replace(".glb", ".collision.json"), "w"), indent=1)
    print("@@EXPORT", out_raw, os.path.getsize(out_raw))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(G.ROOT, "assets", "blender", "GZL1_ChenHall.blend"), compress=True)
    if "--preview" in argv:
        mn = Vector((-45, -45, 0)); mx = Vector((45, 45, 12))
        review("chen_out", spp=24)
