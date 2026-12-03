
import bpy, math, os, random
from mathutils import Vector
OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(n,c,r=.9,metal=0.0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=metal; return m

def concrete_image(name='TX_M3_Concrete',dark=False):
    im=bpy.data.images.new(name,512,512,alpha=True); px=[0]*(512*512*4); random.seed(51 if not dark else 53)
    for y in range(512):
        for x in range(512):
            v=.50+random.uniform(-.05,.05)
            # vertical rain streaks
            if random.random()<.025: v-=.10
            v-=.055*(0.5+0.5*math.sin(x*.075+2.0*math.sin(y*.012)))
            # broad vertical damp streaks instead of hard lines
            if abs(math.sin(x*.031+1.2))<.08: v-=.045
            if y%113<2: v-=.07
            if dark: v*=.45
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.985; px[i+2]=v*.94; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

CONC=mat('M3_Concrete',(.52,.51,.47),.95)
b=next(n for n in CONC.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
t=CONC.node_tree.nodes.new('ShaderNodeTexImage'); t.image=concrete_image(); CONC.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
CONC_D=mat('M3_ConcreteDark',(.25,.24,.22),.95)
b=next(n for n in CONC_D.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
t=CONC_D.node_tree.nodes.new('ShaderNodeTexImage'); t.image=concrete_image('TX_M3_ConcreteDark',True); CONC_D.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
STEEL=mat('M3_DarkSteel',(.10,.08,.06),.8,.4)
RUST=mat('M3_Rust',(.36,.16,.08),.85,.25)
RED=mat('M3_Red',(.65,.05,.03),.5,.1)
GLASS=mat('M3_Glass',(.08,.10,.10),.25,.2)
WET=mat('M3_Wet',(.34,.34,.32),.80)
MOSS=mat('M3_Moss',(.13,.19,.10),1)
GROUND=mat('M3_Ground',(.18,.24,.14),1)
parts=[]
def reg(o): parts.append(o); return o

def smooth(o):
    for p in o.data.polygons: p.use_smooth=True

# tapered hollow concrete shell
profile=[(0,5.1),(3,4.88),(8,4.58),(14,4.25),(20,3.95),(26,3.65),(32,3.40),(38,3.18),(44,2.99),(50,2.84),(55,2.72),(60,2.64)]
inner_offset=.55; segs=40
verts=[]; faces=[]; mi=[]
# outer rings 0..n-1, inner rings n..2n-1
n=len(profile)
for z,r in profile: 
    for j in range(segs):
        a=2*math.pi*j/segs; verts.append((r*math.cos(a),r*math.sin(a),z))
for z,r in profile:
    rr=r-inner_offset
    for j in range(segs):
        a=2*math.pi*j/segs; verts.append((rr*math.cos(a),rr*math.sin(a),z))
for i in range(n-1):
    for j in range(segs):
        a=i*segs+j; b=i*segs+(j+1)%segs; c=(i+1)*segs+(j+1)%segs; d=(i+1)*segs+j
        faces.append((a,b,c,d)); mi.append(0)  # outer
        a2=(n+i)*segs+j; b2=(n+i)*segs+(j+1)%segs; c2=(n+i+1)*segs+(j+1)%segs; d2=(n+i+1)*segs+j
        faces.append((a2,d2,c2,b2)); mi.append(1) # inner (reversed)
# top rim
for j in range(segs):
    a=(n-1)*segs+j; b=(n-1)*segs+(j+1)%segs; c=n*segs+(j+1)%segs; d=n*segs+j
    faces.append((a,b,c,d)); mi.append(0)
me=bpy.data.meshes.new('ChimneyShell'); me.from_pydata(verts,[],faces); me.update()
ob=bpy.data.objects.new('ChimneyShell',me); bpy.context.collection.objects.link(ob)
ob.data.materials.append(CONC); ob.data.materials.append(CONC_D); ob.data.materials.append(STEEL)
for p,mm in zip(ob.data.polygons,mi): p.material_index=mm; p.use_smooth=True
uv=me.uv_layers.new(name='UVMap')
for poly in me.polygons:
    for li in poly.loop_indices:
        co=me.vertices[me.loops[li].vertex_index].co
        uv.data[li].uv=(math.atan2(co.y,co.x)/(2*math.pi)*3.0, co.z/60*2.0)
reg(ob)
# base plinth / foundation
bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=6.0,depth=1.2,location=(0,0,.6)); o=bpy.context.object; o.data.materials.append(CONC); smooth(o); reg(o)
bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=6.8,depth=.35,location=(0,0,.18)); o=bpy.context.object; o.data.materials.append(CONC_D); smooth(o); reg(o)
# horizontal stiffening rings
for z in (10,20,30,40,50):
    r=5.1-(2.45)*(z/60)
    bpy.ops.mesh.primitive_torus_add(major_radius=r+.08,minor_radius=.16,major_segments=40,minor_segments=6,location=(0,0,z)); o=bpy.context.object; o.data.materials.append(CONC_D); smooth(o); reg(o)
# vertical form seams
for i in range(12):
    a=2*math.pi*i/12; z0=1.2; z1=59.0
    r0=4.5-(2.38)*(z0/60); r1=4.5-(2.38)*(z1/60)
    x0=r0*math.cos(a); y0=r0*math.sin(a); x1=r1*math.cos(a); y1=r1*math.sin(a)
    bpy.ops.mesh.primitive_cube_add(size=1,location=((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); o=bpy.context.object
    d=Vector((x1-x0,y1-y0,z1-z0)); o.scale=(.045,.06,d.length); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(CONC_D); reg(o)
# broad damp variation is handled in the concrete texture
# construction joints and base moss
for z in (12,24,36,48):
    r=4.5-(2.38)*(z/60)
    bpy.ops.mesh.primitive_torus_add(major_radius=r+.02,minor_radius=.035,major_segments=40,minor_segments=4,location=(0,0,z)); o=bpy.context.object; o.data.materials.append(CONC_D); reg(o)
# fragmented moss patches at the base (irregular upper edge + gaps)
random.seed(71)
N=40
for i in range(N):
    a0=math.radians(-110+220*i/N); a1=math.radians(-110+220*(i+1)/N)
    if random.random()<.28: continue
    z0=1.25; z1=1.6+random.uniform(2.0,5.0)
    r0=5.13-(2.45)*(z0/60)+.025; r1=5.13-(2.45)*(z1/60)+.025
    vs=[(r0*math.cos(a0),r0*math.sin(a0),z0),(r0*math.cos(a1),r0*math.sin(a1),z0),(r1*math.cos(a1),r1*math.sin(a1),z1),(r1*math.cos(a0),r1*math.sin(a0),z1)]
    me2=bpy.data.meshes.new('Moss'); me2.from_pydata(vs,[],[(0,1,2,3)]); me2.update(); mo=bpy.data.objects.new('BaseMoss',me2); bpy.context.collection.objects.link(mo); mo.data.materials.append(MOSS); reg(mo)
# wide top platform ring at z=58
PR=5.30
for i in range(24):
    a=2*math.pi*i/24; ca,sa=math.cos(a),math.sin(a)
    bpy.ops.mesh.primitive_cube_add(size=1,location=((2.85+PR)/2*ca,(2.25+PR)/2*sa,58)); o=bpy.context.object; o.scale=(PR-2.85,.36,.12); o.rotation_euler=(0,0,a); o.data.materials.append(CONC_D); reg(o)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(PR*ca,PR*sa,58.7)); o=bpy.context.object; o.scale=(.09,.09,1.25); o.data.materials.append(STEEL); reg(o)
    # bracket from shell to platform
    r56=4.5-(2.38)*(56/60)
    bpy.ops.mesh.primitive_cube_add(size=1,location=((r56+PR)/2*ca,(r56+PR)/2*sa,57.0)); o=bpy.context.object; o.scale=(PR-r56,.16,.16); o.rotation_euler=(0,0,a); o.data.materials.append(STEEL); reg(o)
for rr,z in ((PR,59.4),(PR,58.9),(2.85,58.1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=rr,minor_radius=.065,major_segments=36,minor_segments=5,location=(0,0,z)); o=bpy.context.object; o.data.materials.append(STEEL); reg(o)
# ladder landing on south side
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-5.22,58)); o=bpy.context.object; o.scale=(1.7,1.7,.12); o.data.materials.append(CONC_D); reg(o)
for sx in (-.8,.8):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(sx,-6.0,58.7)); o=bpy.context.object; o.scale=(.08,.08,1.2); o.data.materials.append(STEEL); reg(o)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-6.0,59.3)); o=bpy.context.object; o.scale=(1.7,.08,.08); o.data.materials.append(STEEL); reg(o)
# ladder follows taper on south face
for i in range(58):
    z0=i; z1=i+1
    r0=4.5-(2.38)*(z0/60); r1=4.5-(2.38)*(z1/60)
    for sx in (-.38,.38):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sx,-(r0+r1)/2-.25,(z0+z1)/2)); o=bpy.context.object; o.scale=(.08,.08,1.05); o.data.materials.append(STEEL); reg(o)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-(r0+r1)/2-.28,(z0+z1)/2)); o=bpy.context.object; o.scale=(.82,.06,.06); o.data.materials.append(STEEL); reg(o)
# ladder cage hoops at several heights
for z in (8,16,24,32,40,48,56):
    r=4.5-(2.38)*(z/60)+.45
    bpy.ops.mesh.primitive_torus_add(major_radius=.62,minor_radius=.035,major_segments=16,minor_segments=4,location=(0,-r,z),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(STEEL); reg(o)
# base inspection door
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-5.08,2.0)); o=bpy.context.object; o.scale=(1.3,.10,2.2); o.data.materials.append(STEEL); reg(o)
for x in (-.75,.75): 
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-5.14,2.0)); o=bpy.context.object; o.scale=(.12,.08,2.4); o.data.materials.append(CONC_D); reg(o)
# top aviation light
bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.22,depth=.5,location=(3.35,0,60.2)); o=bpy.context.object; o.data.materials.append(STEEL); reg(o)
bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=.28,location=(3.35,0,60.7)); o=bpy.context.object; o.data.materials.append(RED); reg(o)
# side flue duct stub
bpy.ops.mesh.primitive_cylinder_add(vertices=28,radius=.8,depth=5.0,location=(4.6,0,4.0),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(STEEL); reg(o)
# join by material
def join(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m]
    if not objs: return None
    if len(objs)==1:
        objs[0].name=name; return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); bpy.context.object.name=name; return bpy.context.object
for m,nm in ((CONC,'M3_Concrete'),(CONC_D,'M3_ConcreteDark'),(STEEL,'M3_DarkSteel'),(RUST,'M3_Rust'),(RED,'M3_Red')): join(m,nm)
root=bpy.data.objects.new('CJC_Steel_M3_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root
# ground, camera, render
bpy.ops.mesh.primitive_plane_add(size=100,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GROUND)
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M3Cam'); cam=bpy.data.objects.new('M3Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(48,-62,38); look(cam,(0,0,30)); camd.type='ORTHO'; camd.ortho_scale=110
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(25,-30,50)); s=bpy.context.object; s.data.energy=2.5; s.rotation_euler=(math.radians(45),0,math.radians(28))
bpy.ops.object.light_add(type='AREA',location=(-20,-20,30)); a=bpy.context.object; a.data.energy=900; a.data.size=35
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.56,.61,.65,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m3_chimney_r9.png'); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.parent==root: o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M3_Chimney.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M3 GLB',path,os.path.getsize(path))
