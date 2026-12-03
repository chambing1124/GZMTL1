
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

def conc_img(name='TX_M5',gray=.52,dark=False):
    im=bpy.data.images.new(name,512,512,alpha=True); px=[0]*(512*512*4); random.seed(81 if not dark else 83)
    for y in range(512):
        for x in range(512):
            v=gray+random.uniform(-.06,.06)
            if random.random()<.03: v-=.10
            if abs(math.sin(x*.04+y*.01))<.05: v-=.04
            if dark: v*=.52
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.98; px[i+2]=v*.94; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

CONC=mat('M5_Concrete',(.52,.50,.46),.95)
b=next(n for n in CONC.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); t=CONC.node_tree.nodes.new('ShaderNodeTexImage'); t.image=conc_img(); CONC.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
CONC_D=mat('M5_ConcreteDark',(.27,.26,.24),.95)
b=next(n for n in CONC_D.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); t=CONC_D.node_tree.nodes.new('ShaderNodeTexImage'); t.image=conc_img('TX_M5_Dark',.42,True); CONC_D.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
CONC_ST=mat('M5_ConcreteStained',(.42,.40,.36),.95)
b=next(n for n in CONC_ST.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
sim=bpy.data.images.new('TX_M5_Stained',512,512,alpha=True); spx=[0]*(512*512*4)
random.seed(131)
for yy in range(512):
    for xx in range(512):
        vv=.44+random.uniform(-.04,.04)
        streak=.5+.5*math.sin(xx*.06+1.6*math.sin(yy*.013))
        vv-=.10*streak
        if random.random()<.025: vv-=.08
        ii=(yy*512+xx)*4; spx[ii]=vv; spx[ii+1]=vv*.98; spx[ii+2]=vv*.94; spx[ii+3]=1
sim.pixels=spx; sim.pack(); sim.colorspace_settings.name='sRGB'
st=CONC_ST.node_tree.nodes.new('ShaderNodeTexImage'); st.image=sim; CONC_ST.node_tree.links.new(st.outputs['Color'],b.inputs['Base Color'])
RUST=mat('M5_Rust',(.34,.15,.07),.82,.35)
DARK=mat('M5_Dark',(.08,.07,.06),.8,.5)
STAIN=mat('M5_Stain',(.36,.35,.32),.96)
MOSS=mat('M5_Moss',(.14,.22,.11),1)
GROUND=mat('M5_Ground',(.24,.23,.20),1)
parts=[]
def reg(o): parts.append(o); return o
def box(w,d,h,loc,m=CONC,rot=0,name='Box'):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=(w,d,h); o.rotation_euler=(0,0,rot); o.data.materials.append(m); reg(o); return o
def tube(p1,p2,r=.2,m=DARK,name='Pipe'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=r,depth=L,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)
def beam(p1,p2,w=.3,h=.3,m=CONC,name='Beam'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    if L<1e-4: return
    bpy.ops.mesh.primitive_cube_add(size=1,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.scale=(w,h,L); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)

# slab / floor
box(40,28,.45,(0,0,.22),CONC_D,name='Floor')
# column grid
XS=[-15,-5,5,15]; YS=[-9,0,9]
for x in XS:
    for y in YS:
        box(.9,.9,12,(x,y,6.4),CONC,name='Column')
        # broken capital
        box(1.3,1.3,.5,(x,y,12.4),CONC_D,name='Capital')
# beams at levels
for z in (4.2,8.2,12.2):
    for y in YS:
        for i in range(len(XS)-1):
            if random.random()<.25: continue
            beam((XS[i],y,z),(XS[i+1],y,z),.45,.60,CONC,'BeamX')
    for x in XS:
        for i in range(len(YS)-1):
            if random.random()<.25: continue
            beam((x,YS[i],z),(x,YS[i+1],z),.42,.55,CONC,'BeamY')
# partial roof slab at NW corner + broken trusses
# broken partial roof: separated slabs with gaps and exposed joists
box(7.0,4.2,.28,(-12.5,7.2,12.55),CONC_D,rot=.08,name='RoofSlabA')
box(4.0,3.2,.28,(-5.2,6.0,12.42),CONC_D,rot=-.16,name='RoofSlabB')
box(3.2,2.4,.26,(-15.8,2.6,12.65),CONC_D,rot=.22,name='RoofSlabC')
# exposed/broken roof joists
for i in range(5):
    x=-17+i*3.0
    y0=2.0+random.uniform(-.4,.4); y1=10.0-random.uniform(0,2.0)
    beam((x,y0,12.15),(x,y1,12.15),.16,.26,RUST,'RoofJoist')
for i in range(4):
    x0=-17+random.uniform(-.5,.5); x1=-3.0-random.uniform(0,2)
    beam((x0,3.0+i*2.1,12.0),(x1,3.0+i*2.1,12.0),.14,.22,RUST,'RoofTruss')
# hanging rebar at slab edges
for i in range(10):
    x=random.uniform(-16,-3); y=random.uniform(3,9)
    beam((x,y,12.3),(x+random.uniform(-.3,.3),y+random.uniform(-.3,.3),11.0+random.uniform(0,1.0)),.035,.035,RUST,'HangingRebar')
# broken roof edge shards and bent rebar
random.seed(101)
for (cx,cy,w,d) in [(-12.5,7.2,7.0,4.2),(-5.2,6.0,4.0,3.2),(-15.8,2.6,3.2,2.4)]:
    for i in range(12):
        edge=random.choice(['N','S','E','W'])
        if edge=='N': px=cx+random.uniform(-w/2,w/2); py=cy+d/2
        elif edge=='S': px=cx+random.uniform(-w/2,w/2); py=cy-d/2
        elif edge=='E': px=cx+w/2; py=cy+random.uniform(-d/2,d/2)
        else: px=cx-w/2; py=cy+random.uniform(-d/2,d/2)
        box(random.uniform(.3,1.1),random.uniform(.3,1.0),random.uniform(.15,.55),(px,py,12.35+random.uniform(-.2,.2)),CONC_D,rot=random.uniform(0,math.pi),name='RoofShard')
for i in range(18):
    px=random.uniform(-16,-3); py=random.uniform(2,9)
    z0=12.3; z1=10.8+random.uniform(0,1.2)
    beam((px,py,z0),(px+random.uniform(-.5,.5),py+random.uniform(-.5,.5),z1),.035,.035,RUST,'BentRebar')
    if i%2==0: beam((px+random.uniform(-.4,.4),py,z1),(px+random.uniform(-.8,.8),py+random.uniform(-.8,.8),z1-.6),.03,.03,RUST,'BentRebar2')

# south perimeter wall: sill + piers + broken top band with window openings
Y=-13.0
box(12.0,.55,2.0,(-14.0,Y,1.0),CONC_ST,name='SouthSillL')
box(16.0,.55,2.0,(12.0,Y,1.0),CONC_ST,name='SouthSillR')
box(12.0,.55,.18,(-2.0,Y,.09),CONC_D,name='EntranceThreshold')
for x in [-20,-16,-10,2,8,14,20]:
    box(1.6,.6,7.2,(x,Y,4.6),CONC_ST,name='SouthPier')
for (x0,x1) in [(-19,-16),(-14,-10),(-8,-4),(4,8),(10,14),(16,19)]:
    if random.random()<.2: continue
    zt=9.0+random.uniform(-.6,.8)
    box(x1-x0,.55,zt-8.0,((x0+x1)/2,Y,8.0+(zt-8.0)/2),CONC_ST,name='SouthTop')
# east wall with one big opening
X=20.0
box(.55,28,3.2,(X,0,1.6),CONC_ST,name='EastSill')
for y in (-12,-4,4,12): box(.6,1.6,9.6,(X,y,6.0),CONC_ST,name='EastPier')
for y in (-9,0,8):
    box(.55,5.5,1.6,(X,y,10.0),CONC_ST,name='EastTop')
# north low broken wall
for i in range(7):
    x=-18+i*6
    hh=2.2+random.uniform(0,2.4)
    box(5.6,.55,hh,(x,13.6,hh/2),CONC_ST,name='NorthRuin')
# west partial wall
for i in range(4):
    y=-12+i*6
    hh=2.4+random.uniform(0,5)
    box(.6,5.6,hh,(-20.0,y,hh/2),CONC_ST,name='WestRuin')
# window rebar
for x in (-12,-6,0,6,12):
    for i in range(4):
        beam((x-.8+i*.5,Y-.1,2.1),(x-.8+i*.5,Y-.1,7.8+random.uniform(-1,1)),.05,.05,RUST,'Rebar')
# collapsed bay rubble
for i in range(14):
    cx=random.uniform(-2,4); cy=random.uniform(-12,-8)
    if -3<cx<3 and cy<-7: continue
    box(random.uniform(.7,2.2),random.uniform(.6,1.8),random.uniform(.3,1.2),(cx,cy,random.uniform(.5,1.6)),CONC_D,rot=random.uniform(0,math.pi),name='Collapse')
# interior machine bases + pipes
for (x,y,w,d,h) in [(-10,-4,5,3,1.4),(-2,4,4,4,1.6),(8,-2,3,5,1.2),(12,-8,5,3,2.4)]:
    box(w,d,h,(x,y,h/2+.45),CONC_D,name='MachineBase')
    box(w*.7,d*.7,.3,(x,y,h+.6),DARK,name='MachineTop')
# larger interior machinery and collapsed truss
box(7,4,3.0,(-7,-1,1.95),CONC_D,name='MachineA')
box(5,3,2.6,(6,3,1.75),CONC_D,name='MachineB')
box(3,2,1.2,(-7,-1,3.8),DARK,name='MotorA')
box(6.0,3.2,4.0,(10,-4,2.45),CONC_D,name='MachineD')
box(4.8,2.6,.6,(10,-4,4.65),RUST,name='MachineDTop')
tube((10,-4,4.9),(12,0,8.5),.24,DARK,'MachineDPipe')
box(4.5,2.8,3.4,(8,-8,2.15),CONC_D,name='MachineC')
box(3.5,2.2,.6,(8,-8,4.1),RUST,name='MachineCTop')
tube((8,-8,4.4),(10.5,-5,6.5),.22,DARK,'MachineCPipe')
for i in range(3):
    tube((-7+(i-1)*2,1.0,3.0),(-7+(i-1)*2,7.0,5.2),.18,DARK,'MachinePipe')
    tube((-7+(i-1)*2,7.0,5.2),(-7+(i-1)*2,10.0,2.2),.18,RUST,'MachinePipe')
# collapsed roof truss leaning into the aisle
for i in range(3):
    x=-6+i*2.5
    beam((x,7.0,12.0),(x+1.2,-2.0,2.0),.16,.16,RUST,'FallenTruss')
    beam((x,7.0,12.0),(x+1.2,2.0,2.0),.12,.12,RUST,'FallenTruss')
beam((-6,2.0,6.0),(1,2.0,6.0),.14,.14,RUST,'FallenTrussTie')
# additional machine foundations, overhead piping and hoppers
for (mx,my,mw,md) in [(10,4,4.2,3.2),(-14,5,3.4,3.0),(5,6,3.2,2.6)]:
    box(mw,md,1.2,(mx,my,1.05),CONC_D,name='MachineBase2')
    box(mw+.7,md+.7,.22,(mx,my,1.75),RUST,name='MachineSkid')
    for sx in (-1,1):
        for sy in (-1,1):
            box(.12,.12,.5,(mx+sx*(mw/2-.3),my+sy*(md/2-.3),1.5),DARK,name='AnchorBolt')
# overhead pipe header along the central aisle
tube((-14,0,7.2),(14,0,7.2),.38,RUST,'OverheadHeader')
for xx in (-14,-7,0,7,14):
    bpy.ops.mesh.primitive_torus_add(major_radius=.52,minor_radius=.08,major_segments=16,minor_segments=5,location=(xx,0,7.2),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
    beam((xx,0,6.3),(xx,0,7.0),.10,.10,DARK,'PipeHanger')
# branches down to machines
tube((-7,0,7.1),(-7,-3.0,4.0),.22,DARK,'PipeBranch')
tube((-7,-3.0,4.0),(-7,-5.5,2.2),.22,DARK,'PipeBranch')
tube((7,0,7.1),(7,4,4.6),.22,DARK,'PipeBranch')
# large hopper over the main machine
bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=.55,radius2=2.1,depth=2.2,location=(10,-4,6.2)); o=bpy.context.object; o.data.materials.append(RUST); reg(o)
for sx in (-1.4,1.4):
    for sy in (-1.4,1.4): beam((10+sx,-4+sy,4.7),(10+sx*1.25,-4+sy*1.25,5.2),.10,.10,DARK,'HopperLeg')
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.45,depth=1.2,location=(10,-4,4.9)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# smaller hopper over east machine
bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=.35,radius2=1.25,depth=1.4,location=(10,4,3.3)); o=bpy.context.object; o.data.materials.append(RUST); reg(o)
bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.28,depth=.9,location=(10,4,2.5)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)

# fallen concrete chunks / rubble
random.seed(91)
for i in range(30):
    x=random.uniform(-18,18); y=random.uniform(-12,12)
    if -4<x<4 and y<-6: continue
    w=random.uniform(.4,2.2); d=random.uniform(.4,2.0); h=random.uniform(.2,1.0)
    o=box(w,d,h,(x,y,h/2+.4),CONC_D,rot=random.uniform(0,math.pi),name='Rubble')
    o.rotation_euler[1]=random.uniform(-.2,.2)
# moss patches at wall bases
for i in range(10):
    x=random.uniform(-18,18)
    box(random.uniform(1,3),.1,.25,(x,-12.65,.55),MOSS,name='Moss')
# wall staining, moss and fallen chunks
random.seed(111)
for i in range(22):
    x=random.uniform(-18,18); y=random.choice([-13.0,13.7])
    box(random.uniform(.6,2.4),random.uniform(.15,.35),random.uniform(.15,.45),(x,y,.55),MOSS,rot=random.uniform(-.2,.2),name='Moss')
for i in range(8):
    x=random.choice([-20.3,20.3]); y=random.uniform(-12,12)
    box(random.uniform(.5,1.5),random.uniform(.4,1.0),random.uniform(.4,1.0),(x,y,.6),CONC_D,rot=random.uniform(0,math.pi),name='FallenWall')
# interior work light for the review render
bpy.ops.object.light_add(type='AREA',location=(0,-2,6)); il=bpy.context.object; il.data.energy=4200; il.data.size=18; il.data.color=(1.0,.87,.72)
bpy.ops.object.light_add(type='POINT',location=(-4,0,9)); pl=bpy.context.object; pl.data.energy=2200; pl.data.shadow_soft_size=3

# extra work lighting inside the roofless bays
bpy.ops.object.light_add(type='AREA',location=(-5,0,5.5)); wl1=bpy.context.object; wl1.data.energy=1600; wl1.data.size=7; wl1.data.color=(1.0,.9,.78)
bpy.ops.object.light_add(type='AREA',location=(5,-1,5.0)); wl2=bpy.context.object; wl2.data.energy=1300; wl2.data.size=6; wl2.data.color=(1.0,.88,.72)
bpy.ops.object.light_add(type='POINT',location=(2,-4,6)); wp=bpy.context.object; wp.data.energy=900; wp.data.shadow_soft_size=2
# visible work lamps
LAMP=mat('M5_Lamp',(.9,.7,.35),.4)
lb=next(n for n in LAMP.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); lb.inputs['Emission Color'].default_value=(1.0,.72,.32,1); lb.inputs['Emission Strength'].default_value=4.0
for (lx,ly,lz) in [(-7,0,5.4),(2,-3,5.6),(6,1,5.2)]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=.18,location=(lx,ly,lz)); o=bpy.context.object; o.data.materials.append(LAMP); reg(o)

# wall panel seams removed: texture carries the rain streaks

# exposed rebar clusters at broken wall tops and the collapsed bay
random.seed(141)
# irregular rebar clusters at only five broken wall heads
for (cx,cz) in [(-17,9.3),(-8,8.7),(0,9.1),(9,8.5),(16,9.5)]:
    box(random.uniform(1.2,2.2),.30,random.uniform(.3,.6),(cx,-13.15,cz-.2),CONC_D,rot=random.uniform(-.15,.15),name='BrokenHead')
    for k in range(random.randint(3,5)):
        x=cx+random.uniform(-.9,.9); y=-13.2+random.uniform(-.1,.1); z0=cz+random.uniform(-.3,.3)
        dx=random.uniform(-.6,.6); dy=random.uniform(-.6,-.1); dz=random.uniform(.4,1.9)
        beam((x,y,z0),(x+dx,y+dy,z0+dz),.045,.045,RUST,'ExposedRebar')
        if k%2==0:
            beam((x+dx,y+dy,z0+dz),(x+dx+random.uniform(-.4,.4),y+dy+random.uniform(-.4,0),z0+dz-random.uniform(.2,.7)),.035,.035,RUST,'BentRebar')
# spalled corner chunks with rebar
for i in range(6):
    x=random.uniform(-18,18); z=random.uniform(2.0,7.0)
    box(random.uniform(.25,.8),.18,random.uniform(.2,.6),(x,-13.22,z),CONC_D,rot=random.uniform(-.2,.2),name='SpallChunk')
    beam((x,-13.3,z),(x+random.uniform(-.3,.3),-13.3-random.uniform(.2,.5),z+random.uniform(.3,.8)),.035,.035,RUST,'SpallRebar')

# join by material
def join(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m]
    if not objs: return
    if len(objs)==1: objs[0].name=name; return
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); bpy.context.object.name=name
for m,nm in ((CONC,'M5_Concrete'),(CONC_ST,'M5_ConcreteStained'),(CONC_D,'M5_ConcreteDark'),(RUST,'M5_Rust'),(DARK,'M5_Dark'),(MOSS,'M5_Moss')): join(m,nm)
root=bpy.data.objects.new('CJC_Steel_M5_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root
bpy.ops.mesh.primitive_plane_add(size=120,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GROUND)

def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M5Cam'); cam=bpy.data.objects.new('M5Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(41,-55,18); look(cam,(0,0,4)); camd.type='ORTHO'; camd.ortho_scale=56
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-30,50)); s=bpy.context.object; s.data.energy=2.8; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-25,-20,30)); a=bpy.context.object; a.data.energy=900; a.data.size=40
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.55,.60,.64,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.view_settings.exposure=0.35; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1500; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m5_factory_r17.png'); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.parent==root: o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M5_Factory.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M5 GLB',path,os.path.getsize(path))
