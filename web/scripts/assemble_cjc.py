
import bpy, os, math
from mathutils import Vector

ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
OUT=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def import_module(name):
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,name))
    new=[o for o in bpy.context.scene.objects if o not in before]
    # remove imported cameras/lights, keep meshes and empties
    for o in list(new):
        if o.type in ('CAMERA','LIGHT'):
            bpy.data.objects.remove(o, do_unlink=True); new.remove(o)
    return new

def place(name, loc, rotz=0.0, scale=(1,1,1)):
    new=import_module(name)
    root=bpy.data.objects.new(name+'_root',None); bpy.context.collection.objects.link(root)
    root.location=loc; root.rotation_euler[2]=rotz; root.scale=scale
    for o in new:
        if o.parent is None: o.parent=root
    return root

# --- halls ---
place('CJC_Hall_Module.glb',(0,-21,0),0,(22/24,10/12,1))       # front hall 22x10
place('CJC_Hall_Module.glb',(0,4,0),0,(1,1,1))                 # middle 24x12
place('CJC_Hall_Module.glb',(0,29,0),0,(26/24,14/12,1))        # rear 26x14
# --- courtyards ---
place('CJC_Ground_Module.glb',(0,-9,0),0,(1,12/14,1))
place('CJC_Ground_Module.glb',(0,15,0),0,(1,12/14,1))
# --- corridors along east/west ---
for sx in (-14.5,14.5):
    for y in (-24,0,24):
        place('CJC_Corridor_Module.glb',(sx,y,0),math.pi/2,(1.0,1.0,1.0))
# side halls: east/west wings at three bays, facing the courtyards
for sx in (-20,20):
    rot=math.pi/2 if sx<0 else -math.pi/2
    for y in (-18,4,28):
        place('CJC_Hall_Module.glb',(sx,y,0),rot,(9/24,7/12,.80))
# small rooms flanking the gate and rear corners
for sx in (-13.5,13.5):
    place('CJC_Hall_Module.glb',(sx,-29,0),0,(6.0/24,5.0/12,.62))
    place('CJC_Hall_Module.glb',(sx,34,0),0,(5.5/24,4.5/12,.55))
# --- gate ---
place('CJC_WallGate_Module.glb',(0,-31,0),0,(1,1,1))

# --- simple perimeter walls (preview only) ---
brick=bpy.data.materials.new('ASSY_Wall'); brick.use_nodes=True
bs=next(n for n in brick.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); bs.inputs['Base Color'].default_value=(.26,.25,.22,1); bs.inputs['Roughness'].default_value=.9
def wall(name,sx,sy,sz,loc):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=(sx,sy,sz); o.data.materials.append(brick); return o
# side walls from gate to rear
for sx in (-16.2,16.2): wall('AssySideWall',0.8,66,3.5,(sx,2.0,1.75))
# south wall wings
for sx in (-12.8,12.8): wall('AssySouthWall',6.4,0.8,3.5,(sx,-31,1.75))
# rear wall
wall('AssyRearWall',33.2,0.8,3.5,(0,36,1.75))
# rear side returns
for sx in (-16.2,16.2): wall('AssyRearReturn',0.8,4,3.5,(sx,34,1.75))

# stone spine path between gate and halls
stone=bpy.data.materials.new('ASSY_Stone'); stone.use_nodes=True
ss=next(n for n in stone.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); ss.inputs['Base Color'].default_value=(.32,.31,.28,1); ss.inputs['Roughness'].default_value=.9
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-11,.05)); o=bpy.context.object; o.scale=(4.6,54,.08); o.data.materials.append(stone)

# ground base
base=bpy.data.materials.new('ASSY_Ground'); base.use_nodes=True
bb=next(n for n in base.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); bb.inputs['Base Color'].default_value=(.20,.22,.16,1); bb.inputs['Roughness'].default_value=.95
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,2,-.15)); o=bpy.context.object; o.scale=(38,72,.25); o.data.materials.append(base)

# camera
def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('AssyCam'); cam=bpy.data.objects.new('AssyCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(52,-64,42); look_at(cam,(0,2,5)); camd.type='ORTHO'; camd.ortho_scale=82
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-40,55)); sun=bpy.context.object; sun.data.energy=3.4; sun.rotation_euler=(math.radians(42),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-30,-20,30)); ar=bpy.context.object; ar.data.energy=800; ar.data.size=30
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.62,.69,.74,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1600; sc.render.resolution_y=1000; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'
sc.render.filepath=os.path.join(OUT,'cjc_assembly_r1.png'); bpy.ops.render.render(write_still=True)
print('ASSEMBLY DONE')
