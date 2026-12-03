import bpy, os, math
from mathutils import Vector
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"; OUT=r"C:/Users/18312/GZL1_Project/.dream-loop"
# furniture-only side-hall interior: the shell comes from CJC_SideHall_Module.glb, so do not import it
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass
def mat(n,c,r=.8,metal=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=metal; return m
PLASTER=mat('SH_Plaster',(.52,.47,.38),.9)
WOOD=mat('SH_Wood',(.16,.08,.045),.72); FLOOR=mat('SH_Floor',(.30,.28,.25),.9); RED=mat('SH_Red',(.38,.06,.045),.7); STONE=mat('SH_Stone',(.22,.21,.19),.9); GOLD=mat('SH_Gold',(.5,.35,.12),.5,.3); GLOW=mat('SH_Glow',(.95,.62,.25),.5)
def box(n,sx,sy,sz,loc,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=n; o.scale=(sx,sy,sz); o.data.materials.append(m); return o
# light plaster lining
for x in (-4.68,4.68): box('ShWallPlaster',.05,7.7,4.65,(x,1.0,2.8),PLASTER)
box('ShBackPlaster',9.4,.05,4.65,(0,4.62,2.8),PLASTER)
# floor/ceiling
box('ShFloor',9.5,7.5,.10,(0,1,.48),FLOOR); box('ShCeil',9.5,7.4,.10,(0,1,5.02),WOOD)
for y in (-1.6,.2,2.0,3.8): box('ShBeam',9.5,.12,.18,(0,y,4.86),WOOD)
# columns and cases
for x in (-3.4,3.4):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.17,depth=4.3,location=(x,-.8,2.65)); o=bpy.context.object; o.data.materials.append(RED)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.25,depth=.16,location=(x,-.8,2.72)); o=bpy.context.object; o.data.materials.append(STONE)
for x in (-3.9,3.9):
    for y in (-1.4,2.0):
        box('ShCase',1.2,1.0,.72,(x,y,.86),WOOD); box('ShGlass',1.1,.86,1.2,(x,y,1.82),mat('SH_Glass',(.35,.55,.55),.2,.2)); box('ShCaseTop',1.25,1.05,.07,(x,y,2.46),WOOD)
# altar
box('ShAltar',4.0,1.0,.3,(0,4.0,.65),STONE); box('ShTable',2.2,.55,.9,(-2.7,3.85,1.2),WOOD); box('ShTableTop',2.4,.65,.08,(-2.7,3.85,1.69),WOOD)
box('ShScreenW',2.2,.12,3.4,(-3.7,4.62,3.1),WOOD)
box('ShScreenE',2.2,.12,3.4,(3.7,4.62,3.1),WOOD)
for x in (-2.4,2.4): box('ShScreenPanel',2.8,.03,2.6,(x,4.54,3.0),mat('SH_Panel',(.28,.18,.10),.7))
# rear threshold
box('ShRearThreshold',2.6,.6,.10,(0,4.55,.53),FLOOR)
# benches
for x in (-2.2,2.2): box('ShBench',2.4,.4,.1,(x,1.0,1.0),WOOD); box('ShBenchLeg',2.0,.3,.45,(x,1.0,.7),WOOD)
# lanterns
for x in (-2.2,2.2):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.22,depth=.5,location=(x,.2,4.2)); o=bpy.context.object; o.data.materials.append(GLOW)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.34,depth=.06,location=(x,.2,4.48)); o=bpy.context.object; o.data.materials.append(WOOD)
# lights
bpy.ops.object.light_add(type='POINT',location=(0,1.0,3.8)); pp=bpy.context.object; pp.data.energy=260; pp.data.color=(1.0,.70,.42)
for x in (-2.5,2.5):
    bpy.ops.object.light_add(type='AREA',location=(x,.8,4.6)); l=bpy.context.object; l.data.energy=520; l.data.size=4.0; l.data.color=(1,.72,.45)
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(3.0,-2.2,1.85)); cam=bpy.context.object; cam.data.lens=18; look(cam,(-2.5,3.8,2.2)); bpy.context.scene.camera=cam
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True; bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.3,.36,.4,1); bg.inputs[1].default_value=.7
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.filepath=os.path.join(OUT,'cjc_sidehall_interior_r1.png'); pass
root=bpy.data.objects.new('CJC_SideHall_Interior_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root; o.select_set(True)
bpy.context.view_layer.objects.active=root; root.select_set(True); bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT,'CJC_SideHall_Interior_Module.glb'),export_format='GLB',use_selection=True,export_yup=True)
print('SIDE INTERIOR DONE')
