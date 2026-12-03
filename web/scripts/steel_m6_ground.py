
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
def texmat(n,img,r=.9):
    m=mat(n,(.5,.5,.5),r); b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED')
    t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color']); return m
def noise_img(name,base,streak=0,size=512):
    im=bpy.data.images.new(name,size,size,alpha=True); px=[0]*(size*size*4); random.seed(hash(name)%9999)
    for y in range(size):
        for x in range(size):
            v=base+random.uniform(-.08,.08)
            if streak: v-=.08*max(0,math.sin(x*.08+2*math.sin(y*.01)))
            i=(y*size+x)*4; px[i]=v[0] if isinstance(v,tuple) else v; px[i+1]=v[1] if isinstance(v,tuple) else v*.98; px[i+2]=v[2] if isinstance(v,tuple) else v*.92; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

GRASS=mat('M6_Grass',(.17,.25,.11),1)
GRASS_D=mat('M6_GrassDark',(.11,.18,.08),1)
DIRT=mat('M6_Dirt',(.29,.25,.18),1)
DIRT_D=mat('M6_DirtDark',(.20,.17,.13),1)
GRAVEL=mat('M6_Gravel',(.33,.32,.29),1)
GRAVEL_D=mat('M6_GravelDark',(.22,.21,.19),1)
CONC=mat('M6_Concrete',(.44,.43,.39),.95)
CONC_D=mat('M6_ConcreteDark',(.29,.28,.25),.95)
WATER=mat('M6_Water',(.055,.10,.075),.18,.05)
REED=mat('M6_Reed',(.23,.28,.10),.95)
RUST=mat('M6_Rust',(.34,.16,.07),.85,.35)
random.seed(201)
parts=[]
def reg(o): parts.append(o); return o

def disc(cx,cy,rx,ry,z,m,segments=40,irregular=.0,phase=0):
    verts=[]; faces=[]
    for i in range(segments):
        a=2*math.pi*i/segments
        rr=1+irregular*math.sin(3*a+phase)+irregular*.5*math.sin(5*a+phase*2)
        verts.append((cx+rx*rr*math.cos(a),cy+ry*rr*math.sin(a),z))
    verts.append((cx,cy,z))
    for i in range(segments): faces.append((i,(i+1)%segments,segments))
    me=bpy.data.meshes.new('Disc'); me.from_pydata(verts,[],faces); me.update(); o=bpy.data.objects.new('Disc',me); bpy.context.collection.objects.link(o); o.data.materials.append(m); reg(o); return o

# base terrain
bpy.ops.mesh.primitive_plane_add(size=1,location=(0,0,0)); o=bpy.context.object; o.scale=(100,80,1); o.data.materials.append(GRASS); reg(o)
# gentle dirt patches to break the green
for i in range(22):
    cx=random.uniform(-46,46); cy=random.uniform(-36,36)
    disc(cx,cy,random.uniform(1.5,5.0),random.uniform(1.0,3.0),.015,DIRT,24,.25,random.random()*6)
# concrete apron under factory
box=None
bpy.ops.mesh.primitive_plane_add(size=1,location=(-2,-4,.02)); o=bpy.context.object; o.scale=(40,24,1); o.data.materials.append(CONC); reg(o)
# apron expansion joints and cracks
for xx in range(-20,19,6):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(xx,-4,.035)); o=bpy.context.object; o.scale=(.10,23.6,.02); o.data.materials.append(CONC_D); reg(o)
for yy in range(-14,9,6):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(-2,yy,.035)); o=bpy.context.object; o.scale=(39.6,.10,.02); o.data.materials.append(CONC_D); reg(o)
for i in range(18):
    x0=random.uniform(-20,16); y0=random.uniform(-15,7); ln=random.uniform(1.0,5.0); ang=random.uniform(0,6.28)
    x1=x0+ln*math.cos(ang); y1=y0+ln*math.sin(ang)
    dx=x1-x0; dy=y1-y0; L=math.hypot(dx,dy)
    bpy.ops.mesh.primitive_cube_add(size=1,location=((x0+x1)/2,(y0+y1)/2,.04)); o=bpy.context.object; o.scale=(L,.055,.015); o.rotation_euler=(0,0,math.atan2(dy,dx)); o.data.materials.append(CONC_D); reg(o)
for i in range(9):
    disc(random.uniform(-18,14),random.uniform(-14,6),random.uniform(.4,1.4),random.uniform(.3,.9),.041,DIRT_D,18,.25,random.random()*6)
# gravel / ballast yard on the east
bpy.ops.mesh.primitive_plane_add(size=1,location=(33,0,.025)); o=bpy.context.object; o.scale=(22,58,1); o.data.materials.append(GRAVEL); reg(o)
# pond
disc(-12,-25,12,7,.035,WATER,56,.12,.7)
disc(-12,-25,12.8,7.8,.028,DIRT_D,56,.12,.7)
# concrete rim around pond (segments)
for i in range(56):
    a=2*math.pi*i/56
    x=-12+12.45*math.cos(a); y=-25+7.45*math.sin(a)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,.10)); o=bpy.context.object; o.scale=(.9,.45,.20); o.rotation_euler=(0,0,a); o.data.materials.append(CONC_D); reg(o)
# mud / gravel shore ring
for i in range(40):
    a=random.uniform(0,2*math.pi); rr=random.uniform(1.02,1.18)
    x=-12+12*rr*math.cos(a); y=-25+7*rr*math.sin(a)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=6,ring_count=3,radius=random.uniform(.25,.7),location=(x,y,.05)); o=bpy.context.object; o.scale=(1,.6,.35); o.data.materials.append(DIRT_D); reg(o)

# thicker grass clump: 8 blades x 2 crossed quads
def make_clump():
    vs=[]; fs=[]
    for i in range(8):
        a=2*math.pi*i/8+random.uniform(-.2,.2)
        h=random.uniform(.65,1.35); w=random.uniform(.055,.09)
        for off in (0,math.pi/2):
            ca=math.cos(a+off); sa=math.sin(a+off)
            px=-sa*w; py=ca*w
            dx=.28*ca; dy=.28*sa
            base=len(vs)
            vs += [(px,py,0),(-px,-py,0),(dx-px*.4,dy-py*.4,h),(dx+px*.4,dy+py*.4,h)]
            fs.append((base,base+1,base+2)); fs.append((base+1,base+3,base+2))
            fs.append((base+2,base+1,base)); fs.append((base+2,base+3,base+1))
    me=bpy.data.meshes.new('GrassClump'); me.from_pydata(vs,[],fs); me.update(); o=bpy.data.objects.new('GrassClump',me); bpy.context.collection.objects.link(o); o.data.materials.append(GRASS); return o
clump=make_clump()
def blocked(x,y):
    if ((x+12)/13.2)**2+((y+25)/8.2)**2 < 1: return True
    if -22<x<18 and -16<y<8: return True
    if -4<x<40 and -34<y<-2: return True
    if 8<x<26 and -42<y<-30: return True
    if 21<x<45 and -30<y<30: return True
    return False
def add_clump(x,y,s):
    c=clump.copy(); c.data=clump.data; bpy.context.collection.objects.link(c)
    c.location=(x,y,.03); c.rotation_euler=(0,0,random.uniform(0,6.28)); c.scale=(s,s,s)
# contiguous swards: 24 patch centers x 25-45 clumps
count=0
for i in range(24):
    for attempt in range(20):
        cx=random.uniform(-46,44); cy=random.uniform(-36,34)
        if not blocked(cx,cy): break
    disc(cx,cy,random.uniform(2.5,5.5),random.uniform(2.0,4.0),.012,GRASS_D,24,.35,random.random()*6)
    for k in range(random.randint(25,45)):
        x=cx+random.gauss(0,2.0); y=cy+random.gauss(0,1.6)
        if blocked(x,y): continue
        add_clump(x,y,random.uniform(.55,1.05)); count+=1
# scattered singles
for i in range(320):
    x=random.uniform(-48,48); y=random.uniform(-38,38)
    if blocked(x,y): continue
    add_clump(x,y,random.uniform(.45,.85)); count+=1
# weeds in apron joints
for xx in range(-20,19,6):
    for k in range(14):
        y=random.uniform(-15,7); add_clump(xx+random.uniform(-.25,.25),y,random.uniform(.3,.55)); count+=1
print('grass',count)

# reeds at pond edge
for i in range(110):
    a=random.uniform(0,2*math.pi); rr=random.uniform(1.0,1.16)
    x=-12+12*rr*math.cos(a); y=-25+7*rr*math.sin(a)
    h=random.uniform(.8,1.8)
    bpy.ops.mesh.primitive_cylinder_add(vertices=5,radius=.025,depth=h,location=(x,y,.05+h/2)); o=bpy.context.object; o.data.materials.append(REED); reg(o)
    bpy.ops.mesh.primitive_cone_add(vertices=5,radius1=.07,radius2=.005,depth=.28,location=(x,y,.05+h+.1)); o=bpy.context.object; o.data.materials.append(REED); reg(o)
# gravel stones in yard
for i in range(260):
    x=random.uniform(22,44); y=random.uniform(-28,28)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=random.uniform(.12,.32),location=(x,y,.05)); o=bpy.context.object; o.scale=(1,1,.4); o.data.materials.append(GRAVEL_D); reg(o)
# scattered rubble around factory edge
for i in range(40):
    x=random.uniform(-26,24); y=random.uniform(-20,12)
    if -22<x<18 and -16<y<8: continue
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,.15)); o=bpy.context.object; o.scale=(random.uniform(.3,1.2),random.uniform(.3,1.0),random.uniform(.2,.6)); o.rotation_euler=(0,0,random.uniform(0,6.28)); o.data.materials.append(CONC_D); reg(o)
# a few puddles
for i in range(4):
    x=random.uniform(-30,20); y=random.uniform(-20,10)
    disc(x,y,random.uniform(1,3),random.uniform(.8,2),.04,WATER,24,.2,random.random()*6)

# broken apron slabs and natural gravel piles
for (x,y,w,d,rot,tilt) in [(-20,-12,4.5,3.0,.3,.08),(15,-13,5.0,2.6,-.25,-.10),(-22,4,3.4,4.2,.5,.12),(17,3,4.2,3.2,-.4,.06),(-9,-17,3.0,2.4,.2,-.08),(8,7,3.8,2.8,-.2,.09)]:
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,.22)); o=bpy.context.object; o.scale=(w,.26,d); o.rotation_euler=(tilt,0,rot); o.data.materials.append(CONC_D); reg(o)
# ballast shoulders
for xx in (23.5,42.5):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(xx,0,.22)); o=bpy.context.object; o.scale=(1.4,56,.35); o.data.materials.append(GRAVEL_D); reg(o)
# gravel stockpiles
for (gx,gy,gr,gh) in [(28,-18,3.1,4.0),(36,-8,2.5,3.2),(40,12,3.4,4.4),(27,18,2.0,2.6)]:
    bpy.ops.mesh.primitive_cone_add(vertices=12,radius1=gr,radius2=.28,depth=gh,location=(gx,gy,.05+gh/2)); o=bpy.context.object; o.data.materials.append(GRAVEL_D); reg(o)
    # broken boulders on the slopes
    for k in range(26):
        a=random.uniform(0,6.28); rr=random.uniform(0,gr*.9); zz=.05+gh*(1-rr/gr)*random.uniform(.55,1.0)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=random.uniform(.18,.42),location=(gx+rr*math.cos(a),gy+rr*math.sin(a),zz)); o=bpy.context.object; o.scale=(1,1,.75); o.data.materials.append(GRAVEL); reg(o)
    # dark base spill
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=gr*.95,depth=.18,location=(gx,gy,.10)); o=bpy.context.object; o.data.materials.append(GRAVEL_D); reg(o)

# visitor forecourt at the factory collapsed bay
bpy.ops.mesh.primitive_plane_add(size=1,location=(18,-36,.03)); o=bpy.context.object; o.scale=(14,8,1); o.data.materials.append(CONC); reg(o)

# join static meshes by material except linked grass
def join(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m and not o.name.startswith('GrassClump')]
    if not objs: return
    if len(objs)==1: objs[0].name=name; return
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); bpy.context.object.name=name
for m,nm in ((GRASS,'M6_GrassBase'),(DIRT,'M6_Dirt'),(DIRT_D,'M6_DirtDark'),(CONC,'M6_Concrete'),(CONC_D,'M6_ConcreteDark'),(GRAVEL,'M6_Gravel'),(GRAVEL_D,'M6_GravelDark'),(WATER,'M6_Water'),(REED,'M6_Reeds'),(RUST,'M6_Rust')): join(m,nm)
root=bpy.data.objects.new('CJC_Steel_M6_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root
# camera
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M6Cam'); cam=bpy.data.objects.new('M6Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(52,-70,52); look(cam,(0,0,0)); camd.type='ORTHO'; camd.ortho_scale=125
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-30,60)); s=bpy.context.object; s.data.energy=2.8; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-25,-20,35)); a=bpy.context.object; a.data.energy=900; a.data.size=45
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.57,.62,.66,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1500; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m6_ground_r7.png'); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.parent==root: o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M6_Ground.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M6 GLB',path,os.path.getsize(path))
