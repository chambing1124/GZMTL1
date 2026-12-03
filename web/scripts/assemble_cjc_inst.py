
import bpy, os, math
from mathutils import Vector

ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
OUT=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
    if c.name.startswith('MOD_'): bpy.data.collections.remove(c)

def load_col(name,file):
    col=bpy.data.collections.new('MOD_'+name); bpy.context.scene.collection.children.link(col)
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,file))
    for o in [x for x in bpy.context.scene.objects if x not in before]:
        if o.type in ('CAMERA','LIGHT'):
            bpy.data.objects.remove(o,do_unlink=True); continue
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
    return col

def inst(col,loc,rot=0,scale=(1,1,1),name='inst'):
    bpy.ops.object.collection_instance_add(collection=col.name, location=loc)
    o=bpy.context.object; o.name=name; o.rotation_euler[2]=rot; o.scale=scale
    return o

hall=load_col('hall','CJC_Hall_Module.glb')
court=load_col('court','CJC_Ground_Module.glb')
corr=load_col('corr','CJC_Corridor_Module.glb')
gate=load_col('gate','CJC_WallGate_Module.glb')
side=load_col('side','CJC_SideHall_Module.glb')
wseg=load_col('wseg','CJC_WallSegment_Module.glb')
corner=load_col('corner','CJC_WallCorner_Module.glb')

# central axis
inst(gate,(0,-31,0),0,(1,1,1),'Gate')
inst(hall,(0,-21,0),0,(22/24,10/12,1),'FrontHall')
inst(court,(0,-9,0),0,(1,12/14,1),'Court1')
inst(hall,(0,4,0),0,(1,1,1),'MiddleHall')
inst(court,(0,15,0),0,(1,12/14,1),'Court2')
inst(hall,(0,29,0),0,(26/24,14/12,1),'RearHall')
# side halls, three each side
for sx in (-20,20):
    rot=math.pi/2 if sx<0 else -math.pi/2
    for i,y in enumerate((-11,17)):
        inst(side,(22.5 if sx>0 else -22.5,y,0),rot,(1.22,1.22,.82),f'SideHall_{sx}_{i}')
# gate/rear flanking rooms
for sx in (-11.8,11.8):
    inst(side,(sx,-31,0),0,(.62,.62,.75),f'GateWing_{sx}')
    inst(wseg,(sx*0.86,-31,0),0,(.32,1,1),f'GateWingWall_{sx}')
for sx in (-15,15):
    inst(side,(sx,34,0),0,(.60,.60,.70),f'RearWing_{sx}')
# corridors, three segments per side
for sx in (-16.5,16.5):
    for i,y in enumerate((-24,0,24)):
        inst(corr,(sx,y,0),math.pi/2,(1,1,1),f'Corridor_{sx}_{i}')

# simple perimeter walls / base
# perimeter walls: unstretched 12m module segments + short corner returns
for sx in (-28,28):
    for i,y in enumerate((-26,-14,-2,10,22,34)):
        inst(wseg,(sx,y,0),math.pi/2,(1,1,1),f'SideWall_{sx}_{i}')
for x in (-24,-12,0,12,24):
    inst(wseg,(x,36,0),0,(1,1,1),f'RearWall_{x}')
for sx in (-15,15):
    inst(wseg,(sx,-31,0),0,(1,1,1),f'SouthWall_{sx}')
for sx in (-24.5,24.5):
    inst(wseg,(sx,-31,0),0,(.58,1,1),f'SouthOuter_{sx}')
for sx in (-10,10):
    inst(wseg,(sx,-31,0),0,(.18,1,1),f'SouthGateReturn_{sx}')
for sx in (-28.0,28.0):
    inst(corner,(sx,-31,0),0,(1,1,1),f'CornerPostS_{sx}')
    inst(corner,(sx,36,0),0,(1,1,1),f'CornerPostN_{sx}')
    inst(wseg,(sx,36,0),0,(.18,1,1),f'CornerN_{sx}')

# ground base
base=bpy.data.materials.new('ASSY_Ground'); base.use_nodes=True
bb=next(n for n in base.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); bb.inputs['Base Color'].default_value=(.20,.22,.16,1); bb.inputs['Roughness'].default_value=.95
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,2,-.2)); o=bpy.context.object; o.scale=(40,74,.3); o.data.materials.append(base)

# camera and light
def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('AssyCam'); cam=bpy.data.objects.new('AssyCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(40,-55,105); look_at(cam,(0,2,0)); camd.type='ORTHO'; camd.ortho_scale=134
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-40,60)); sun=bpy.context.object; sun.data.energy=3.2; sun.rotation_euler=(math.radians(42),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-30,-20,30)); ar=bpy.context.object; ar.data.energy=900; ar.data.size=30
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.62,.69,.74,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1600; sc.render.resolution_y=1000; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'
sc.render.filepath=os.path.join(OUT,'cjc_assembly_r10.png'); bpy.ops.render.render(write_still=True)
print('ASSEMBLY2 DONE')
