
import bpy, os, math
from mathutils import Vector
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def add(fn,x,y,rot=0,sx=1,sy=1,sz=1,name='part'):
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,fn))
    new=[o for o in bpy.context.scene.objects if o not in before]
    roots=[o for o in new if o.type=='EMPTY' and o.parent is None]
    if roots:
        r=max(roots,key=lambda o:len(o.children_recursive))
        r.location=(x,y,0); r.rotation_euler[2]=rot; r.scale=(sx,sy,sz); r.name=name
    else:
        for o in new:
            if o.type=='MESH':
                o.location.x+=x; o.location.y+=y; o.rotation_euler[2]+=rot; o.scale=(sx,sy,sz)

# central axis
add('CJC_WallGate_Module.glb',0,-31,0,1,1,1,'Gate')
add('CJC_Hall_Module.glb',0,-21,0,22/24,10/12,1,'FrontHall')
add('CJC_Ground_Module.glb',0,-9,0,1,12/14,1,'Court1')
add('CJC_Hall_Module.glb',0,4,0,1,1,1,'MiddleHall')
add('CJC_Ground_Module.glb',0,15,0,1,12/14,1,'Court2')
add('CJC_Hall_Module.glb',0,29,0,26/24,14/12,1,'RearHall')
# side halls
for sx in (-20,20):
    rot=-math.pi/2 if sx<0 else math.pi/2  # door and porch face the central axis
    for i,y in enumerate((-11,17)):
        add('CJC_SideHall_Module.glb',22.5 if sx>0 else -22.5,y,rot,1.22,1.22,.82,f'SideHall{sx}_{i}')
for sx in (-11.8,11.8):
    add('CJC_SideHall_Module.glb',sx,-31,0,.62,.62,.75,f'GateWing{sx}')
    add('CJC_WallSegment_Module.glb',sx*.86,-31,0,.32,1,1,f'GateWingWall{sx}')
for sx in (-15,15):
    add('CJC_SideHall_Module.glb',sx,34,0,.60,.60,.70,f'RearWing{sx}')
# corridors
for sx in (-16.5,16.5):
    for i,y in enumerate((-24,0,24)):
        add('CJC_Corridor_Module.glb',sx,y,math.pi/2,1,1,1,f'Corridor{sx}_{i}')
# walls
for sx in (-28,28):
    for i,y in enumerate((-26,-14,-2,10,22,34)):
        add('CJC_WallSegment_Module.glb',sx,y,math.pi/2,1,1,1,f'SideWall{sx}_{i}')
for x in (-24,-12,0,12,24):
    add('CJC_WallSegment_Module.glb',x,36,0,1,1,1,f'RearWall{x}')
for sx in (-15,15):
    add('CJC_WallSegment_Module.glb',sx,-31,0,1,1,1,f'SouthWall{sx}')
for sx in (-24.5,24.5):
    add('CJC_WallSegment_Module.glb',sx,-31,0,.58,1,1,f'SouthOuter{sx}')
for sx in (-10,10):
    add('CJC_WallSegment_Module.glb',sx,-31,0,.18,1,1,f'SouthGateReturn{sx}')
for sx in (-28.0,28.0):
    add('CJC_WallCorner_Module.glb',sx,-31,0,1,1,1,f'CornerS{sx}')
    add('CJC_WallCorner_Module.glb',sx,36,0,1,1,1,f'CornerN{sx}')
    add('CJC_WallSegment_Module.glb',sx,36,0,.18,1,1,f'CornerN{sx}')

# courtyard base
m=bpy.data.materials.new('ASSY_Ground'); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(.22,.24,.17,1); b.inputs['Roughness'].default_value=.95
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,2,-.18)); o=bpy.context.object; o.scale=(40,74,.28); o.data.materials.append(m)

# QA render
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('CJCCam'); cam=bpy.data.objects.new('CJCCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(62,-78,85); look(cam,(0,2,2)); camd.type='ORTHO'; camd.ortho_scale=112
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-40,60)); s=bpy.context.object; s.data.energy=3.0; s.rotation_euler=(math.radians(42),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-30,-20,30)); a=bpy.context.object; a.data.energy=900; a.data.size=35
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.62,.69,.74,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1500; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'cjc_checkin_r1.png'); bpy.ops.render.render(write_still=True)
# export all mesh + empties
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type in ('MESH','EMPTY'): o.select_set(True)
raw=os.path.join(ROOT,'Chenjiaci_raw.glb'); bpy.ops.export_scene.gltf(filepath=raw,export_format='GLB',use_selection=True,export_yup=True)
print('CJC RAW',raw,os.path.getsize(raw))
