
import bpy, os, math
from mathutils import Vector
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def import_module(fn, tx, ty, sx=1, sy=1):
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,fn))
    new=[o for o in bpy.context.scene.objects if o not in before]
    roots=[o for o in new if o.type=='EMPTY' and o.parent is None]
    if roots:
        r=max(roots,key=lambda o:len(o.children_recursive))
        r.location=(tx,ty,0); r.scale=(sx,sy,1); return r
    meshes=[o for o in new if o.type=='MESH']
    for o in meshes: o.location.x+=tx; o.location.y+=ty
    return None

r6=import_module('Steel_M6_Ground.glb',0,0,1.25,1.15)
r1=import_module('Steel_M1_Furnace.glb',0,5)
r2=import_module('Steel_M2_Stoves.glb',-42,12)
r3=import_module('Steel_M3_Chimney.glb',44,36)
r4=import_module('Steel_M4_Trestle.glb',46,0)
r5=import_module('Steel_M5_Factory.glb',18,-18)
print('roots',[o.name if o else None for o in (r1,r2,r3,r4,r5,r6)])

final=bpy.data.objects.new('CJC_Steel_Final_Root',None); bpy.context.collection.objects.link(final)
for r in (r1,r2,r3,r4,r5,r6):
    if r: r.parent=final

# camera / lights
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('FinalCam'); cam=bpy.data.objects.new('FinalCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(95,-132,70); look(cam,(2,10,16)); camd.type='ORTHO'; camd.ortho_scale=195
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(35,-35,70)); s=bpy.context.object; s.data.energy=2.7; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-35,-25,45)); a=bpy.context.object; a.data.energy=1200; a.data.size=55
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.55,.60,.65,1); bg.inputs[1].default_value=1.0
# ground fog-ish plane already from M6
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1800; sc.render.resolution_y=1100; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_final_r2.png'); bpy.ops.render.render(write_still=True)

# export raw
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    p=o; anc=False
    while p:
        if p==final: anc=True; break
        p=p.parent
    if anc: o.select_set(True)
final.select_set(True); bpy.context.view_layer.objects.active=final
raw=os.path.join(ROOT,'Steel_raw.glb'); bpy.ops.export_scene.gltf(filepath=raw,export_format='GLB',use_selection=True,export_yup=True)
print('RAW',raw,os.path.getsize(raw))
