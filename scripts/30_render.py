# -*- coding: utf-8 -*-
"""
Render cameras of an opened .blend.
  blender -b blend/GZL1_Platform.blend -P scripts/30_render.py -- --cams CAM_P01,CAM_P02 --w 1920 --h 1080 --samples 160 --out renders --prefix ""
  --cams all  -> every camera in collection *Cameras*
"""
import bpy, os, sys, time

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(n, d):
    return argv[argv.index(n) + 1] if n in argv else d

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cams = arg("--cams", "all")
W = int(arg("--w", 1920)); H = int(arg("--h", 1080))
SPP = int(arg("--samples", 160))
OUTD = arg("--out", os.path.join(ROOT, "renders"))
PREFIX = arg("--prefix", "")
THR = float(arg("--threshold", 0.015))
EXPO = arg("--exposure", None)
ENGINE = arg("--engine", "CYCLES")
os.makedirs(OUTD, exist_ok=True)
scn = bpy.context.scene
if ENGINE == "CYCLES":
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = SPP
    scn.cycles.adaptive_threshold = THR
    scn.cycles.use_denoising = True
else:
    scn.render.engine = "BLENDER_EEVEE"
scn.render.resolution_x = W; scn.render.resolution_y = H; scn.render.resolution_percentage = 100
scn.render.threads_mode = "AUTO"
if EXPO is not None:
    scn.view_settings.exposure = float(EXPO)
if cams == "all":
    sel = sorted([o for o in scn.objects if o.type == "CAMERA"], key=lambda o: o.name)
else:
    names = cams.split(",")
    sel = [o for o in scn.objects if o.type == "CAMERA" and any(o.name.startswith(n) for n in names)]
for cam in sel:
    scn.camera = cam
    fp = os.path.join(OUTD, f"{PREFIX}{cam.name.replace('CAM_', '')}.png")
    scn.render.filepath = fp
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"@@RENDER {cam.name} -> {fp}  {time.time()-t0:.1f}s")
