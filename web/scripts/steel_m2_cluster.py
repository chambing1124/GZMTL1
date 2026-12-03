
import bpy, os, math
from mathutils import Vector
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,'Steel_M2_Stove.glb'))
# collect imported meshes; unparent while keeping world transforms
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active=meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
# staggered row: slight x offsets break the perfect line
centers=[(-1.2,-24),(-0.4,-8),(0.4,8),(1.0,22)]
for o in meshes:
    o.location.x += centers[0][0]; o.location.y += centers[0][1]
all_meshes=list(meshes)
for (cx,cy) in centers[1:]:
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0]
    bpy.ops.object.duplicate(linked=True)
    dup=list(bpy.context.selected_objects)
    for o in dup:
        o.location.x += (cx - centers[0][0]); o.location.y += (cy - centers[0][1])
    all_meshes += dup
print('stove copies',len(all_meshes))

def mat(n,c,r=.85,metal=.2):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=metal; return m
RUST=mat('CL_Rust',(.36,.15,.07),.82,.3); DARK=mat('CL_Dark',(.09,.06,.04),.85,.45); CONC=mat('CL_Conc',(.42,.41,.37),.95); GRASS=mat('CL_Grass',(.17,.24,.13),1)
parts=[]
def reg(o): parts.append(o); return o
def beam(p1,p2,w=.2,h=.2,m=RUST,name='Beam'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    if L<1e-4: return
    bpy.ops.mesh.primitive_cube_add(size=1,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.scale=(w,h,L); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)
def tube(p1,p2,r,m,name='Pipe'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=r,depth=L,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o); return o
# elevated common hot-blast header, set back from the stove row
HX=22.5; HZ=11.5
tube((HX,-30,HZ),(HX,30,HZ),1.08,RUST,'MainHeader')
for (cx,cy) in centers:
    # slanted spool from each stove outlet up to the header
    tube((20.45+cx,cy,9.8),(HX,cy,HZ),.64,RUST,'StoveSpool')
    # header flange collar + 8 bolts
    bpy.ops.mesh.primitive_torus_add(major_radius=1.24,minor_radius=.14,major_segments=20,minor_segments=6,location=(HX,cy,HZ),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
    for i in range(8):
        aa=2*math.pi*i/8
        bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=.085,depth=.18,location=(HX+1.06*math.cos(aa),cy,HZ+1.06*math.sin(aa))); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# header end flanges
for y in (-30,30):
    bpy.ops.mesh.primitive_torus_add(major_radius=1.20,minor_radius=.16,major_segments=20,minor_segments=6,location=(HX,y,HZ),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=1.22,depth=.18,location=(HX,y,HZ),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# heavy 4-column supports under the header
for (cx,cy) in centers:
    bpy.ops.mesh.primitive_cube_add(size=1,location=(HX,cy,.5)); o=bpy.context.object; o.scale=(3.6,2.2,1.0); o.data.materials.append(CONC); reg(o)
    for lx in (-1.3,1.3):
        for ly in (-.8,.8):
            beam((HX+lx,cy+ly,1.0),(HX+lx,cy+ly,10.6),.24,.24,DARK,'HeaderLeg')
    for z in (3.2,6.0,8.8,10.6):
        for ly in (-.8,.8): beam((HX-1.3,cy+ly,z),(HX+1.3,cy+ly,z),.16,.16,DARK,'HeaderBrace')
        for lx in (-1.3,1.3): beam((HX+lx,cy-.8,z),(HX+lx,cy+.8,z),.16,.16,DARK,'HeaderBrace')
    beam((HX-1.2,cy,10.6),(HX+1.2,cy,10.6),.28,.28,DARK,'HeaderSaddle')
    for lx in (-.5,.5): beam((HX+lx,cy,10.6),(HX+lx,cy,HZ-.9),.18,.18,DARK,'HeaderPost')
# left rust chimney, thickened with top platform and inspection door
CX,CY=-13.0,-24.0
bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=3.0,depth=1.0,location=(CX,CY,.5)); o=bpy.context.object; o.data.materials.append(CONC); reg(o)
bpy.ops.mesh.primitive_cylinder_add(vertices=40,radius=2.6,depth=34,location=(CX,CY,18.0)); o=bpy.context.object; o.data.materials.append(RUST); reg(o)
for z in (5,10,15,20,25,30,33): bpy.ops.mesh.primitive_torus_add(major_radius=2.65,minor_radius=.12,major_segments=32,minor_segments=6,location=(CX,CY,z)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cone_add(vertices=28,radius1=2.85,radius2=.65,depth=2.2,location=(CX,CY,36.1)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# vertical stiffeners
for i in range(10):
    aa=2*math.pi*i/10; x=CX+2.62*math.cos(aa); y=CY+2.62*math.sin(aa)
    beam((x,y,1.2),(x,y,34.6),.10,.08,DARK,'ChimneyRib')
# top inspection platform + rail
TZ=30.8
for i in range(14):
    aa=2*math.pi*i/14
    beam((CX+2.55*math.cos(aa),CY+2.55*math.sin(aa),TZ),(CX+3.55*math.cos(aa),CY+3.55*math.sin(aa),TZ),.40,.12,DARK,'ChimneyPlatform')
for i in range(16):
    aa=2*math.pi*i/16
    beam((CX+3.45*math.cos(aa),CY+3.45*math.sin(aa),TZ),(CX+3.45*math.cos(aa),CY+3.45*math.sin(aa),TZ+1.1),.07,.07,DARK,'ChimneyRailPost')
bpy.ops.mesh.primitive_torus_add(major_radius=3.45,minor_radius=.06,major_segments=32,minor_segments=5,location=(CX,CY,TZ+1.1)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_torus_add(major_radius=3.45,minor_radius=.05,major_segments=32,minor_segments=5,location=(CX,CY,TZ+.6)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# inspection door and frame
bpy.ops.mesh.primitive_cube_add(size=1,location=(CX,CY-2.62,3.1)); o=bpy.context.object; o.scale=(1.45,.10,2.1); o.data.materials.append(DARK); reg(o)
for z in (2.0,3.1,4.2): beam((CX-.8,CY-2.68,z),(CX+.8,CY-2.68,z),.07,.07,DARK,'DoorSeam')
bpy.ops.mesh.primitive_torus_add(major_radius=.16,minor_radius=.03,major_segments=12,minor_segments=4,location=(CX+.55,CY-2.70,3.0),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# ladder/cage to top platform
for x in (-.42,.42): beam((CX+x,CY-2.66,1.0),(CX+x,CY-2.66,TZ+1.0),.10,.10,DARK,'ChimneyLadder')
for z in [i*.5 for i in range(2,64)]:
    if z>TZ: break
    beam((CX-.46,CY-2.70,z),(CX+.46,CY-2.70,z),.07,.06,DARK,'ChimneyRung')
for z in (8,14,20,26,31):
    bpy.ops.mesh.primitive_torus_add(major_radius=.62,minor_radius=.04,major_segments=16,minor_segments=4,location=(CX,CY-2.72,z),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# side pipe ports and flange
tube((CX+2.6,CY,20.0),(CX+5.2,CY,20.0),.45,RUST,'ChimneyPort')
tube((CX+5.2,CY,20.0),(CX+5.2,CY,25.0),.45,RUST,'ChimneyPortRiser')
for p in ((CX+2.6,CY,20.0),(CX+5.2,CY,20.0),(CX+5.2,CY,25.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=.62,depth=.24,location=p,rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# duct into first stove
tube((CX+2.6,CY,11.0),(-4.0,CY,11.0),.80,RUST,'ChimneyDuct')
bpy.ops.mesh.primitive_torus_add(major_radius=.98,minor_radius=.12,major_segments=20,minor_segments=5,location=(CX+2.6,CY,11.0),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# footing ring
bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=3.1,depth=.35,location=(CX,CY,.95)); o=bpy.context.object; o.data.materials.append(CONC); reg(o)

# chimney industrial fittings
# bolt rings on every band
for z in (5,10,15,20,25,30,33):
    for i in range(12):
        aa=2*math.pi*i/12
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=4,radius=.065,location=(CX+2.72*math.cos(aa),CY+2.72*math.sin(aa),z)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# door frame
for sx in (-1,1): beam((CX+sx*.82,CY-2.70,1.9),(CX+sx*.82,CY-2.70,4.3),.12,.10,DARK,'DoorFrame')
beam((CX-.82,CY-2.70,4.3),(CX+.82,CY-2.70,4.3),.12,.10,DARK,'DoorFrame')
beam((CX-.82,CY-2.70,1.9),(CX+.82,CY-2.70,1.9),.12,.10,DARK,'DoorFrame')
# top platform diagonal brackets
for i in range(8):
    aa=2*math.pi*i/8
    x=CX+3.35*math.cos(aa); y=CY+3.35*math.sin(aa)
    beam((CX+2.58*math.cos(aa),CY+2.58*math.sin(aa),29.5),(x,y,TZ),.10,.10,DARK,'PlatformBracket')
# pipe riser brackets + top valve
for z in (20,22,24): beam((CX+2.55,CY,z),(CX+5.2,CY,z),.13,.13,DARK,'RiserBracket')
bpy.ops.mesh.primitive_torus_add(major_radius=.55,minor_radius=.06,major_segments=16,minor_segments=4,location=(CX+5.2,CY,25.7),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
beam((CX+5.2,CY,25.0),(CX+5.2,CY,25.7),.10,.10,DARK,'RiserStem')
# sampling port
tube((CX+2.6,CY,27.0),(CX+4.2,CY,27.0),.18,RUST,'SamplePort')
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.28,depth=.18,location=(CX+4.2,CY,27.0),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# cap hatch
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.55,depth=.35,location=(CX,CY,37.2)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)

# a few cross ties between stove bodies (visual, not structural)
for y0,y1 in ((-24,-8),(-8,8),(8,22)):
    tube((0,y0+.2,10.8),(0,y1-.2,10.8),.28,DARK,'InterStoveTie')
# ground pads: visually seat the stove row and chimney
for (px,py) in [(-1.2,-24),(-0.4,-8),(0.4,8),(1.0,22)]:
    bpy.ops.mesh.primitive_cube_add(size=1,location=(px,py,.32)); o=bpy.context.object; o.scale=(13.2,13.2,.64); o.data.materials.append(CONC); reg(o)
bpy.ops.mesh.primitive_cube_add(size=1,location=(-13,-24,.30)); o=bpy.context.object; o.scale=(7.0,7.0,.60); o.data.materials.append(CONC); reg(o)
# continuous service apron under the cluster
bpy.ops.mesh.primitive_cube_add(size=1,location=(-7,0,.08)); o=bpy.context.object; o.scale=(28,54,.16); o.data.materials.append(CONC); reg(o)

# root
root=bpy.data.objects.new('CJC_Steel_M2_Cluster_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root
# ground
bpy.ops.mesh.primitive_plane_add(size=120,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GRASS)
# camera and light
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M2ClusterCam'); cam=bpy.data.objects.new('M2ClusterCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(54,-72,36); look(cam,(8,0,12)); camd.type='ORTHO'; camd.ortho_scale=100
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-30,50)); s=bpy.context.object; s.data.energy=2.8; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-25,-20,30)); a=bpy.context.object; a.data.energy=900; a.data.size=40
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.52,.59,.64,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1500; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m2_cluster_r5.png'); bpy.ops.render.render(write_still=True)
# export
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.parent==root: o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(ROOT,'Steel_M2_Stoves.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M2 CLUSTER GLB',path,os.path.getsize(path))
