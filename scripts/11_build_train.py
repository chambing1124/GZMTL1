# -*- coding: utf-8 -*-
"""
Build the Line 1 train on its own, render check views and export the web glb.
  blender -b --factory-startup --python-exit-code 1 -P scripts/11_build_train.py -- [--preview] [--samples 32]
Outputs: assets/blender/GZL1_Train.blend, assets/export/raw/SM_Train_L1.glb, .tmp/prev/train_*.png (with --preview)
"""
import bpy, os, sys, math, importlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gzlib as G
import train_lib as T
importlib.reload(G); importlib.reload(T)

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "--preview" in argv
SPP = int(argv[argv.index("--samples") + 1]) if "--samples" in argv else 32

G.reset_file()
scn = bpy.context.scene
c_vis = G.coll("TR_Train")
c_kit = G.coll("TR_KIT_Masters", exclude=True, hide_render=True)
root = T.build_train(c_vis, c_kit, prefix="SM_Train_L1", interior_car=2, open_doors=0.0)

tris = sum(G.tri_count(o) for o in c_vis.objects if o.type == "MESH")
uniq = sum(G.tri_count(o) for o in c_kit.objects if o.type == "MESH") + sum(G.tri_count(o) for o in c_vis.objects if o.type == "MESH" and o.data.users == 1)
print(f"@@STATS train objects={len(c_vis.objects)} tris_scene={tris} tris_unique~={uniq}")

out_blend = os.path.join(G.ROOT, "assets", "blender", "GZL1_Train.blend")
os.makedirs(os.path.dirname(out_blend), exist_ok=True)

if PREVIEW:
    w = bpy.data.worlds.new("W_Studio"); scn.world = w
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.55, 0.57, 0.6, 1); bg.inputs["Strength"].default_value = 0.9
    sun = bpy.data.lights.new("Sun", "SUN"); sun.energy = 3.0
    so = bpy.data.objects.new("Sun", sun); so.rotation_euler = (math.radians(50), 0, math.radians(35)); scn.collection.objects.link(so)
    gnd = G.MB("Ground"); gnd.box(-90, -20, -0.05, 90, 20, 0.0, G.mat("M_Ground", (120, 118, 112), rough=0.9)); gnd.build()
    G.set_cycles(scn, samples=SPP, w=1280, h=720, threshold=0.05)
    cams = {
        "front34": ((76.0, 9.0, 3.2), (60.0, 0.0, 1.9), 35),
        "side": ((20.0, 22.0, 2.4), (20.0, 0.0, 2.1), 30),
        "interior": ((-11.4 + 6.5, -0.35, 1.13 + 1.6), (-11.4 - 6.0, 0.25, 1.13 + 1.45), 22),
        "door_out": ((-11.4 + 0.3, -0.6, 1.13 + 1.6), (-11.4 + 0.2, 4.0, 1.13 + 1.3), 24),
    }
    for nm, (loc, look, lens) in cams.items():
        cam = G.camera("CAM_" + nm, loc, look_at=look, lens=lens)
        scn.camera = cam
        if nm.startswith("interior") or nm == "door_out":
            # interior light for the check render
            for x in (-17.0, -11.4, -5.8):
                ld = bpy.data.lights.new(f"L_int_{x}", "POINT"); ld.energy = 120; ld.shadow_soft_size = 0.3
                lo = bpy.data.objects.new(ld.name, ld); lo.location = (x, 0, 3.0); scn.collection.objects.link(lo)
        scn.render.filepath = os.path.join(G.ROOT, ".tmp", "prev", f"train_{nm}.png")
        bpy.ops.render.render(write_still=True)
        print("@@RENDER", scn.render.filepath)

bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
print("@@SAVED", out_blend)

# ---- web export (only the visible train collection)
raw = os.path.join(G.ROOT, "assets", "export", "raw", "SM_Train_L1.glb")
os.makedirs(os.path.dirname(raw), exist_ok=True)
for o in scn.objects:
    o.select_set(False)
for o in c_vis.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_lights=False, export_cameras=False, export_extras=False, export_materials="EXPORT")
print("@@EXPORT", raw, os.path.getsize(raw))
