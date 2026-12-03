import bpy, os, math
from mathutils import Vector
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
OUT=r"C:/Users/18312/GZL1_Project/.dream-loop"
# furniture-only interior: the hall shell now lives in CJC_Hall_Module.glb (with its 3.4 m doorway),
# so this module must not import or rebuild it.
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass
def mat(name,color,rough=.8,metal=0.0,emis=None):
    m=bpy.data.materials.new(name); m.use_nodes=True
    n=m.node_tree.nodes; b=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emis:
        b.inputs['Emission Color'].default_value=(*emis,1); b.inputs['Emission Strength'].default_value=2.5
    return m
WOOD=mat('INT_Wood',(.14,.075,.04),.72); WOOD2=mat('INT_Wood2',(.24,.13,.07),.75)
PLASTER=mat('INT_Plaster',(.58,.53,.44),.9); FLOOR=mat('INT_Floor',(.30,.28,.25),.88)
RED=mat('INT_Red',(.38,.06,.045),.68); GOLD=mat('INT_Gold',(.55,.38,.12),.5,.3)
FABRIC=mat('INT_Fabric',(.30,.06,.05),.9); LANTERN=mat('INT_Lantern',(.85,.55,.25),.5,0,(1.0,.55,.18))
def box(n,sx,sy,sz,loc,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=n; o.scale=(sx,sy,sz); o.data.materials.append(m); return o
# interior floor and ceiling
box('IntFloor',23.2,9.4,.10,(0,1.0,.50),FLOOR)
box('IntCeiling',23.2,9.2,.10,(0,1.0,5.55),WOOD)
# ceiling beams
for y in (-2.8,-1.0,.8,2.6,4.4):
    box('IntBeam',23,.13,.22,(0,y,5.38),WOOD2)
for x in (-10.5,10.5):
    box('IntWallPlate',.18,9.2,.24,(x,1.0,5.30),WOOD2)
# interior columns
for x in (-7.6,7.6):
    for y in (-1.4,2.2,5.0):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.20,depth=5.0,location=(x,y,2.98)); o=bpy.context.object; o.name='IntColumn'; o.data.materials.append(RED)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.30,depth=.18,location=(x,y,3.05)); o=bpy.context.object; o.data.materials.append(FLOOR)
        box('IntDougong',.62,.24,.22,(x,y,5.06),WOOD2)
# rear altar platform + screen
box('AltarPlatform',9.0,1.5,.30,(0,4.75,.62),FLOOR)
box('AltarTable',3.0,.62,.95,(-4.6,4.55,1.24),WOOD)
box('AltarTop',3.25,.76,.08,(-4.6,4.55,1.75),WOOD2)
# rear screen with central opening
for x in (-7.0,7.0):
    box('ScreenPanel',4.3,.12,3.8,(x,5.55,3.0),WOOD)
    for y in range(3):
        box('ScreenInlay',3.2,.03,.92,(x,5.48,1.85+y*1.05),WOOD2)
        box('ScreenTrim',3.3,.02,.06,(x,5.46,2.35+y*1.05),GOLD)
box('ScreenLintel',6.2,.14,.55,(0,5.55,4.55),WOOD2)
# side display cases
for sx in (-1,1):
    x=sx*8.8
    for y in (-2.0,1.4,4.4):
        box('CaseBase',1.5,1.1,.75,(x,y,.88),WOOD)
        box('CaseGlass',1.4,.95,1.25,(x,y,1.90),mat('INT_Glass',(.35,.55,.55),.15,.2))
        box('CaseTop',1.55,1.15,.08,(x,y,2.56),WOOD2)
# benches along axis
for sx in (-1,1):
    for y in (-.4,2.8):
        box('BenchLeg',2.6,.34,.45,(sx*4.8,y,.68),WOOD)
        box('BenchSeat',2.8,.44,.12,(sx*4.8,y,.96),WOOD2)
# interior plaster skin, 5 cm inside the hall walls (the hall shell itself uses exterior brick)
PLASTER2=mat('INT_PlasterSkin',(.62,.57,.48),.92)
box('SkinW',.06,9.3,5.1,(-11.55,1.0,3.0),PLASTER2)
box('SkinE',.06,9.3,5.1,(11.55,1.0,3.0),PLASTER2)
box('SkinBack',23.2,.06,5.1,(0,5.62,3.0),PLASTER2)
box('SkinFrontL',9.9,.06,3.6,(-6.65,-3.62,2.25),PLASTER2)
box('SkinFrontR',9.9,.06,3.6,(6.65,-3.62,2.25),PLASTER2)
box('SkinFrontHead',3.4,.06,1.5,(0,-3.62,4.8),PLASTER2)
# rear door threshold and frame
box('RearThreshold',3.6,.7,.10,(0,5.55,.55),FLOOR)
for x in (-1.8,1.8): box('RearJamb',.18,.16,3.6,(x,5.65,2.3),WOOD)
box('RearLintel',3.6,.16,.22,(0,5.65,4.15),WOOD)
# hanging lanterns
for x in (-5.2,5.2):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.26,depth=.55,location=(x,1.2,4.55)); o=bpy.context.object; o.data.materials.append(LANTERN)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.18,depth=.12,location=(x,1.2,4.86)); o=bpy.context.object; o.data.materials.append(GOLD)
# soft interior lights
for x in (-5.5,5.5):
    bpy.ops.object.light_add(type='AREA',location=(x,1.2,4.85)); l=bpy.context.object; l.data.energy=420; l.data.size=4.5; l.data.color=(1.0,.72,.45)
bpy.ops.object.light_add(type='POINT',location=(0,3.8,3.2)); p=bpy.context.object; p.data.energy=220; p.data.color=(1.0,.65,.38)
# camera at eye height inside front door, looking to altar
def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(5.9,-2.9,1.95)); cam=bpy.context.object; cam.name='InteriorCam'; cam.data.lens=18; look_at(cam,(-1.2,4.5,2.45)); bpy.context.scene.camera=cam
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.35,.40,.44,1); bg.inputs[1].default_value=.8
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.film_transparent=False
sc.render.filepath=os.path.join(OUT,'cjc_hall_interior_r3.png'); pass  # preview render skipped in headless rebuild
# export interior module
for o in bpy.context.scene.objects: o.select_set(False)
root=bpy.data.objects.new('CJC_Hall_Interior_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root; o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT,'CJC_Hall_Interior_Module.glb'),export_format='GLB',use_selection=True,export_yup=True)
print('INTERIOR EXPORTED')
