
import bpy, math, os, random
from mathutils import Vector

OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM=r"C:/Users/18312/GZL1_Project/.dream-loop"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(n,c,r=.8,metal=0.0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=metal; return m

def rust_image(name='TX_STOVE_Rust'):
    im=bpy.data.images.new(name,512,512,alpha=True); px=[0]*(512*512*4); random.seed(31)
    for y in range(512):
        for x in range(512):
            n=.5+.25*math.sin(x*.04+y*.017)+.15*math.sin(y*.06-x*.011)+random.uniform(-.08,.08); n=max(0,min(1,n))
            r=.20+.50*n; g=.08+.23*n; b=.035+.07*n
            if abs(math.sin(x*.02+y*.007))<.07: r*=.7; g*=.7; b*=.7
            i=(y*512+x)*4; px[i]=r; px[i+1]=g; px[i+2]=b; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

def rough_image():
    im=bpy.data.images.new('TX_STOVE_Rough',512,512,alpha=True); px=[0]*(512*512*4); random.seed(37)
    for y in range(512):
        for x in range(512):
            n=.5+.25*math.sin(x*.05+y*.02)+.15*math.sin(y*.07)+random.uniform(-.08,.08); v=max(.45,min(.95,.78-.25*n))
            i=(y*512+x)*4; px[i]=v; px[i+1]=v; px[i+2]=v; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='Non-Color'; return im

base_img=rust_image(); base_px=list(base_img.pixels)
def rust_variant(name,mul,rough):
    im=bpy.data.images.new(name,512,512,alpha=True); px=base_px.copy()
    for i in range(0,len(px),4): px[i]*=mul[0]; px[i+1]*=mul[1]; px[i+2]*=mul[2]
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'
    m=mat(name,(.3,.15,.08),rough,.3); bb=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    tt=m.node_tree.nodes.new('ShaderNodeTexImage'); tt.image=im; m.node_tree.links.new(tt.outputs['Color'],bb.inputs['Base Color']); return m
RUST=mat('M2_RustSteel',(.4,.18,.1),.8,.35)
b=next(n for n in RUST.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
t=RUST.node_tree.nodes.new('ShaderNodeTexImage'); t.image=base_img; RUST.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
tr=RUST.node_tree.nodes.new('ShaderNodeTexImage'); tr.image=rough_image(); RUST.node_tree.links.new(tr.outputs['Color'],b.inputs['Roughness'])
RUST_D=rust_variant('M2_RustDark',(0.52,0.5,0.5),.92)
RUST_L=rust_variant('M2_RustLight',(1.55,1.35,1.15),.82)
DARK=mat('M2_DarkSteel',(.10,.065,.045),.85,.45)
CONC=mat('M2_Concrete',(.42,.41,.37),.95)
GROUND=mat('M2_Ground',(.18,.24,.14),1)
GLASS=mat('M2_Window',(.20,.28,.34),.4,.1)

parts=[]
def reg(o): parts.append(o); return o

def cyl(r,h,z,m=RUST,verts=40,name='Cyl'):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=h,location=(0,0,z)); o=bpy.context.object; o.name=name; o.data.materials.append(m); reg(o); return o

def torus(r,t,z,m=CONC,name='Band'):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=40,minor_segments=8,location=(0,0,z)); o=bpy.context.object; o.name=name; o.data.materials.append(m); reg(o); return o

def beam(p1,p2,w=.2,h=.2,m=RUST,name='Beam'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    if L<1e-4: return
    bpy.ops.mesh.primitive_cube_add(size=1,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.scale=(w,h,L); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)

# base + shell
cyl(6.4,.8,.4,CONC,48,'Base')
cyl(6.0,16,8.8,RUST,48,'StoveShell')
# dome hemisphere mesh
segs=48; rings=12
verts=[]; faces=[]
for i in range(rings+1):
    a=(math.pi/2)*(i/rings)
    r=6.0*math.cos(a); z=16.8+6.0*math.sin(a)
    for j in range(segs):
        b=2*math.pi*j/segs; verts.append((r*math.cos(b),r*math.sin(b),z))
for i in range(rings):
    for j in range(segs):
        a=i*segs+j; b=i*segs+(j+1)%segs; c=(i+1)*segs+(j+1)%segs; d=(i+1)*segs+j
        faces.append((a,b,c,d))
me=bpy.data.meshes.new('Dome'); me.from_pydata(verts,[],faces); me.update(); ob=bpy.data.objects.new('StoveDome',me); bpy.context.collection.objects.link(ob); ob.data.materials.append(RUST); reg(ob)
# top cap
cyl(1.1,1.0,23.3,DARK,20,'DomeHatch')
bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=1.1,radius2=.35,depth=.9,location=(0,0,23.9)); o=bpy.context.object; o.name='DomeVent'; o.data.materials.append(DARK); reg(o)
# horizontal bands
for z in [3.2,6.4,9.6,12.8,15.8]: torus(6.08,.19,z,DARK if z%2 else RUST,'Band')
# support skirt
for i in range(12):
    a=2*math.pi*i/12; x=6.35*math.cos(a); y=6.35*math.sin(a)
    beam((x,y,.8),(x,y,3.3),.20,.20,DARK,'SkirtLeg')
torus(6.38,.12,3.3,DARK,'SkirtRing')
# vertical seams
for i in range(16):
    a=2*math.pi*i/16; x=6.02*math.cos(a); y=6.02*math.sin(a)
    beam((x,y,1.1),(x,y,16.3),.055,.05,RUST,'Seam')
# riveted patch panels with different rust tones
def shell_patch(a0,a1,z0,z1,m):
    seg=8; verts=[]; faces=[]
    for z in (z0,z1):
        for i in range(seg+1):
            a=math.radians(a0+(a1-a0)*i/seg); verts.append((6.045*math.cos(a),6.045*math.sin(a),z))
    for i in range(seg): faces.append((i,i+1,seg+1+i+1,seg+1+i))
    me=bpy.data.meshes.new('Patch'); me.from_pydata(verts,[],faces); me.update(); ob=bpy.data.objects.new('RustPatch',me); bpy.context.collection.objects.link(ob); ob.data.materials.append(m); reg(ob)
for (a0,a1,z0,z1,m) in [(-115,-86,5.0,8.0,RUST_D),(-62,-30,8.8,12.0,RUST_L),(28,62,6.2,9.6,RUST_D),(88,122,10.5,13.8,RUST_L),(150,182,4.2,7.2,RUST_D),(208,242,7.5,10.8,RUST_L)]: shell_patch(a0,a1,z0,z1,m)
# ladder on front (south = -Y)
for x in (-.35,.35): beam((x,-6.15,1.0),(x,-6.15,22.2),.08,.08,DARK,'LadderRail')
for z in [i*.42 for i in range(1,50)]:
    if z>22: break
    beam((-.38,-6.2,z),(.38,-6.2,z),.06,.05,DARK,'LadderRung')
# ladder cage hoops
for z in (5,9,13,17,21):
    bpy.ops.mesh.primitive_torus_add(major_radius=.6,minor_radius=.04,major_segments=16,minor_segments=4,location=(0,-6.25,z),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# extra plate seams and inspection door
for z in [2.2,4.8,7.4,10.0,12.6,15.2]:
    torus(6.04,.035,z,DARK,'PlateSeam')
    for i in range(12):
        a=2*math.pi*i/12; x=6.03*math.cos(a); y=6.03*math.sin(a)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=4,radius=.045,location=(x,y,z)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cube_add(size=1,location=(-2.6,-6.08,8.5)); o=bpy.context.object; o.scale=(1.3,.10,1.9); o.data.materials.append(DARK); reg(o)
for z in (7.7,8.5,9.3): beam((-2.6,-6.14,z),(-1.3,-6.14,z),.05,.05,DARK,'DoorBar')
bpy.ops.mesh.primitive_torus_add(major_radius=.55,minor_radius=.06,major_segments=16,minor_segments=4,location=(6.15,1.5,11.0),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# platform ring at dome base
for i in range(12):
    a=2*math.pi*i/12; x=5.95*math.cos(a); y=5.95*math.sin(a)
    beam((x,y,16.55),(6.85*math.cos(a),6.85*math.sin(a),16.55),.38,.12,DARK,'TopPlatform')
    beam((6.45*math.cos(a),6.45*math.sin(a),15.9),(6.45*math.cos(a),6.45*math.sin(a),16.55),.08,.08,DARK,'TopBracket')
# top circular platform and railing around dome base
for i in range(12):
    a=2*math.pi*i/12; x=6.35*math.cos(a); y=6.35*math.sin(a)
    beam((x,y,16.15),(x,y,17.0),.06,.06,DARK,'TopRailPost')
torus(6.35,.06,17.0,DARK,'TopRail')
torus(6.35,.06,16.55,DARK,'TopRail2')
# side pipe: big hot-blast main with elbow
def pipe(points,r=.55,m=DARK):
    cu=bpy.data.curves.new('Pipe','CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=3; cu.resolution_u=4
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(points)-1)
    for bp,p in zip(sp.bezier_points,points): bp.co=p; bp.handle_left_type='AUTO'; bp.handle_right_type='AUTO'
    o=bpy.data.objects.new('PipeMesh',cu); bpy.context.collection.objects.link(o); o.data.materials.append(m); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target='MESH'); o=bpy.context.object; reg(o); return o
pipe([(5.7,0,4.5),(11.0,0,4.5),(11.0,0,9.8),(18.0,0,9.8)],.62,RUST)
# heavy grounded pipe support
bpy.ops.mesh.primitive_cube_add(size=1,location=(13.5,0,.55)); o=bpy.context.object; o.scale=(3.2,3.2,.4); o.data.materials.append(CONC); reg(o)
for lx in (-1.1,1.1):
    for ly in (-1.1,1.1): beam((13.5+lx,ly,.8),(13.5+lx,ly,9.2),.20,.20,DARK,'PipeLeg')
for z in (3.0,5.2,7.4,9.2):
    for sy in (-1.1,1.1): beam((13.5-1.1,sy,z),(13.5+1.1,sy,z),.13,.13,DARK,'PipeBrace')
    for sx in (-1.1,1.1): beam((13.5+sx,-1.1,z),(13.5+sx,1.1,z),.13,.13,DARK,'PipeBrace')
for z in (4.5,9.8):
    bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=.90,depth=.28,location=(11.0,0,z),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# open flange + short spool, ready for a header tee
pipe([(18.0,0,9.8),(20.6,0,9.8)],.62,RUST)
for xx in (18.05,20.55):
    bpy.ops.mesh.primitive_torus_add(major_radius=.82,minor_radius=.15,major_segments=20,minor_segments=6,location=(xx,0,9.8),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
    for i in range(8):
        a=2*math.pi*i/8
        bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=.075,depth=.16,location=(xx,.78*math.cos(a),9.8+.78*math.sin(a)),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# valve stem/wheel on main
beam((15.2,0,9.8),(15.2,0,11.1),.10,.10,DARK,'ValveStem')
# valve wheel
bpy.ops.mesh.primitive_torus_add(major_radius=.85,minor_radius=.07,major_segments=20,minor_segments=5,location=(15.2,0,11.3),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# small access platforms on shell
for z in (6.2,12.6):
    for i in range(5):
        a=math.pi+(-.4+i*.2); x=6.5*math.cos(a); y=6.5*math.sin(a)
        beam((x,y,z),(x,y,z+.9),.05,.05,DARK,'AccessPost')
    bpy.ops.mesh.primitive_torus_add(major_radius=6.5,minor_radius=.09,major_segments=24,minor_segments=4,location=(0,0,z+.9)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# join by material
def join_mat(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m]
    if not objs: return
    if len(objs)==1:
        objs[0].name=name; return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); bpy.context.object.name=name
for m,n in ((RUST,'M2_RustSteel'),(DARK,'M2_DarkSteel'),(CONC,'M2_Concrete')): join_mat(m,n)
root=bpy.data.objects.new('CJC_Steel_M2_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root

# presentation ground
bpy.ops.mesh.primitive_plane_add(size=80,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GROUND)
# background blocks removed: they read as floating boxes in module preview

def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M2Cam'); cam=bpy.data.objects.new('M2Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(42,-55,29); look(cam,(2,0,12)); camd.type='ORTHO'; camd.ortho_scale=66
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(22,-30,45)); s=bpy.context.object; s.data.energy=2.8; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-18,-20,24)); a=bpy.context.object; a.data.energy=700; a.data.size=28
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.52,.59,.64,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m2_stove_r6.png'); bpy.ops.render.render(write_still=True)
# export
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and (o.parent==root or o==root): o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M2_Stove.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M2 GLB',path,os.path.getsize(path))
