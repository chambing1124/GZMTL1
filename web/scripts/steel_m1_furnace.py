
import bpy, math, os, random
from mathutils import Vector

OUT = r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
DREAM = r"C:/Users/18312/GZL1_Project/.dream-loop"
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(name, color, rough=.8, metal=0.0):
    m=bpy.data.materials.new(name); m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    return m

def rust_image():
    im=bpy.data.images.new('TX_SteelRust',512,512,alpha=True); px=[0]*(512*512*4)
    random.seed(11)
    for y in range(512):
        for x in range(512):
            n=0.5+0.22*math.sin(x*.055+y*.018)+0.16*math.sin(y*.031-x*.012)+random.uniform(-.10,.10)
            n=max(0,min(1,n))
            # deep brown to orange rust
            r=.20+.52*n; g=.08+.25*n; b=.035+.075*n
            if abs(math.sin(x*.021+y*.006))<.08: r*=.72; g*=.72; b*=.72
            if y%37<2: r*=.75; g*=.75; b*=.75
            i=(y*512+x)*4; px[i]=r; px[i+1]=g; px[i+2]=b; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

def rust_rough_image():
    im=bpy.data.images.new('TX_SteelRough',512,512,alpha=True); px=[0]*(512*512*4)
    random.seed(19)
    for y in range(512):
        for x in range(512):
            n=0.5+0.25*math.sin(x*.045+y*.02)+0.15*math.sin(y*.08)+random.uniform(-.08,.08)
            v=max(.45,min(.95,.78-.25*n))
            i=(y*512+x)*4; px[i]=v; px[i+1]=v; px[i+2]=v; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='Non-Color'; return im

def concrete_image():
    im=bpy.data.images.new('TX_Concrete',512,512,alpha=True); px=[0]*(512*512*4)
    random.seed(23)
    for y in range(512):
        for x in range(512):
            v=.38+random.uniform(-.06,.06)
            if x%80<2 or y%64<2: v*=.75
            if random.random()<.01: v*=.55
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.98; px[i+2]=v*.92; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im

RUST=mat('M1_RustSteel',(.42,.20,.12),.78,.35)
rust_tex=rust_image()
b=next(n for n in RUST.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
t=RUST.node_tree.nodes.new('ShaderNodeTexImage'); t.image=rust_tex; RUST.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
rough_tex=rust_rough_image(); tr=RUST.node_tree.nodes.new('ShaderNodeTexImage'); tr.image=rough_tex; RUST.node_tree.links.new(tr.outputs['Color'],b.inputs['Roughness'])
bump=RUST.node_tree.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.22; RUST.node_tree.links.new(t.outputs['Color'],bump.inputs['Height']); RUST.node_tree.links.new(bump.outputs['Normal'],b.inputs['Normal'])
DARK=mat('M1_DarkSteel',(.10,.07,.055),.8,.5)
CONC=mat('M1_Concrete',(.42,.41,.37),.95)
b=next(n for n in CONC.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
t=CONC.node_tree.nodes.new('ShaderNodeTexImage'); t.image=concrete_image(); CONC.node_tree.links.new(t.outputs['Color'],b.inputs['Base Color'])
GRASS=mat('M1_Grass',(.16,.25,.12),1)
YELLOW=mat('M1_Yellow',(.65,.42,.05),.7,.15)
SKY=mat('M1_Sky',(.55,.60,.64),1)
WIN=mat('M1_Window',(.20,.28,.34),.35,.1)

module_objs=[]
def register(o):
    module_objs.append(o); return o

def beam(p1,p2,w=.28,h=.28,m=RUST,name='Beam'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    if L<1e-3: return None
    bpy.ops.mesh.primitive_cube_add(size=1,location=(p1+p2)/2)
    o=bpy.context.object; o.name=name; o.scale=(w,h,L)
    o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y')
    o.data.materials.append(m); register(o); return o

def plate(w,d,t,loc,m=DARK,name='Plate'):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=(w,t,d); o.data.materials.append(m); register(o); return o

def cyl(r,h,z,m=RUST,verts=24,name='Cyl'):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts,radius=r,depth=h,location=(0,0,z)); o=bpy.context.object; o.name=name; o.data.materials.append(m); register(o); return o

def torus(r,t,z,m=DARK,name='Band'):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=24,minor_segments=6,location=(0,0,z)); o=bpy.context.object; o.name=name; o.data.materials.append(m); register(o); return o

def railing_line(p1,p2,step=4.0,height=1.05,m=DARK):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length; n=max(1,int(L/step))
    for i in range(n+1):
        p=p1+d*(i/n)
        beam(p,p+Vector((0,0,height)),.075,.075,m,'RailPost')
    beam(p1+Vector((0,0,height)),p2+Vector((0,0,height)),.07,.07,m,'RailTop')
    beam(p1+Vector((0,0,height*.55)),p2+Vector((0,0,height*.55)),.055,.055,m,'RailMid')

# ---- main tower ----
H=46.0
XF=[-9,0,9]; YF=[-9,0,9]
for x in (-9,9):
    for y in (-9,9):
        beam((x,y,0),(x,y,H),.55,.55,RUST,'Column')
for x in (0,):
    for y in (-9,9): beam((x,y,0),(x,y,H),.40,.40,RUST,'ColumnMid')
for y in (0,):
    for x in (-9,9): beam((x,y,0),(x,y,H),.40,.40,RUST,'ColumnMid')
# inner furnace columns
for x in (-5,5):
    for y in (-5,5): beam((x,y,0),(x,y,40),.36,.36,RUST,'InnerColumn')
levels=[8,16,24,32,40,46]
for z in levels:
    for x in (-9,9): beam((x,-9,z),(x,9,z),.30,.30,RUST,'LevelBeam')
    for y in (-9,9): beam((-9,y,z),(9,y,z),.30,.30,RUST,'LevelBeam')
    for x in (-9,9): beam((x,0,z),(x,9,z),.22,.22,RUST,'LevelMid')
# X braces on four faces between levels
for bi,(z0,z1) in enumerate(zip(levels[:-1],levels[1:])):
    s=1 if bi%2==0 else -1
    for y in (-9,9):
        if s>0: beam((-9,y,z0),(9,y,z1),.20,.20,RUST,'Brace')
        else: beam((9,y,z0),(-9,y,z1),.20,.20,RUST,'Brace')
    for x in (-9,9):
        if s>0: beam((x,-9,z0),(x,9,z1),.20,.20,RUST,'Brace')
        else: beam((x,9,z0),(x,-9,z1),.20,.20,RUST,'Brace')
# platforms: four plates around furnace
for z in [8,16,24,32,40]:
    # open grating: rust bearing bars + dark cross bars, furnace stays visible
    for sy in (-1,1):
        for i in range(6):
            yy=sy*(5.7+i*.58)
            beam((-8.7,yy,z),(8.7,yy,z),.14,.17,RUST,'GrateBar')
    for sx in (-1,1):
        for i in range(5):
            xx=sx*(5.6+i*.72)
            beam((xx,-8.7,z),(xx,8.7,z),.08,.12,DARK,'GrateCross')
    for s in (-1,1):
        beam((-9,s*9,z-.06),(9,s*9,z-.06),.30,.24,RUST,'PlatformEdge')
        beam((s*9,-9,z-.06),(s*9,9,z-.06),.30,.24,RUST,'PlatformEdge')
    for x in (-9,9): railing_line((x,-9,z+0.1),(x,9,z+0.1),4.2,1.0,DARK)
    for y in (-9,9): railing_line((-9,y,z+0.1),(9,y,z+0.1),4.2,1.0,DARK)
# central furnace
cyl(5.2,30,19,RUST,32,'FurnaceBody')
bpy.ops.mesh.primitive_cone_add(vertices=32,radius1=5.2,radius2=3.2,depth=8,location=(0,0,38)); o=bpy.context.object; o.name='FurnaceTop'; o.data.materials.append(DARK); register(o)
cyl(1.3,7,45,DARK,16,'TopPipe')
for z in [5,8,11,14,17,20,23,26,29,32,35]: torus(5.30,.22,z,DARK if z%6 else RUST,'FurnaceBand')
for i in range(12):
    a=2*math.pi*i/12; x=5.18*math.cos(a); y=5.18*math.sin(a)
    beam((x,y,5),(x,y,33),.09,.09,DARK,'FurnaceRib')
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=1.1,depth=.8,location=(0,0,42.4)); o=bpy.context.object; o.data.materials.append(DARK); register(o)
# furnace ladders omitted in preview
# top tower
for x in (-3,3):
    for y in (-3,3): beam((x,y,46),(x,y,54),.30,.30,RUST,'TopTower')
for z in [48,51,54]:
    for x in (-3,3): beam((x,-3,z),(x,3,z),.18,.18,RUST,'TopBeam')
    for y in (-3,3): beam((-3,y,z),(3,y,z),.18,.18,RUST,'TopBeam')
for x in (-3,3): beam((x,-3,46),(x,3,51),.10,.10,RUST,'TopBrace')
for y in (-3,3): beam((-3,y,46),(3,y,51),.10,.10,RUST,'TopBrace')
# open top: no billboard-like plate
for s in (-1,1):
    beam((-3,s*3,53.8),(3,s*3,53.8),.22,.16,DARK,'TopEdge')
    beam((s*3,-3,53.8),(s*3,3,53.8),.22,.16,DARK,'TopEdge')
railing_line((-3.4,-3.4,54.2),(3.4,-3.4,54.2),1.5,1.0,DARK)
railing_line((3.4,-3.4,54.2),(3.4,3.4,54.2),1.5,1.0,DARK)
railing_line((3.4,3.4,54.2),(-3.4,3.4,54.2),1.5,1.0,DARK)
railing_line((-3.4,3.4,54.2),(-3.4,-3.4,54.2),1.5,1.0,DARK)

# stairs omitted in preview
# tall narrow charging stack above the frame
cyl(2.1,20,52,RUST,24,'ChargingStack')
bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=2.5,radius2=.7,depth=2.2,location=(0,0,63.1)); o=bpy.context.object; o.name='ChargingCap'; o.data.materials.append(DARK); register(o)
for z in [44,48,52,56,60]: torus(2.16,.12,z,DARK,'StackBand')
for z in [46,54]: beam((-2.4,0,z),(2.4,0,z),.10,.10,DARK,'StackCross')
# side pipes / valves on furnace
for (px,py) in ((5.1,2.4),(-4.2,3.5)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.28,depth=26,location=(px,py,19)); o=bpy.context.object; o.name='SidePipe'; o.data.materials.append(DARK); register(o)
    for z in (9,15,21,27):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.44,depth=.28,location=(px,py,z)); o=bpy.context.object; o.data.materials.append(RUST); register(o)
# two small inspection rings
for z in (16,28):
    for i in range(6):
        a=2*math.pi*i/6; x=5.7*math.cos(a); y=5.7*math.sin(a)
        beam((x,y,z),(x,y,z+.9),.08,.08,DARK,'InspectPost')
    bpy.ops.mesh.primitive_torus_add(major_radius=5.65,minor_radius=.07,major_segments=24,minor_segments=5,location=(0,0,z+.9)); o=bpy.context.object; o.data.materials.append(DARK); register(o)

# ---- two inclined truss bridges ----
def bridge(a,b,w=4.4,h=5.0,seg=6):
    a=Vector(a); b=Vector(b); u=(b-a).normalized(); side=Vector((0,0,1)).cross(u).normalized(); up=u.cross(side).normalized()
    def P(t,ss,uu): return a+u*(u.length*0) + u*((b-a).length*t) + side*ss + up*uu
    for ss in (-w/2,w/2):
        for uu in (-h/2,h/2):
            beam(P(0,ss,uu),P(1,ss,uu),.55,.55,RUST,'BridgeChord')
    for i in range(seg+1):
        t=i/seg
        for uu in (-h/2,h/2): beam(P(t,-w/2,uu),P(t,w/2,uu),.26,.26,RUST,'BridgeCross')
        for ss in (-w/2,w/2): beam(P(t,ss,-h/2),P(t,ss,h/2),.30,.30,RUST,'BridgeVert')
    # simpler visible side diagonals (correct endpoints)
    for i in range(seg):
        t0=i/seg; t1=(i+1)/seg
        for ss in (-w/2,w/2):
            if i%2==0: beam(P(t0,ss,-h/2),P(t1,ss,h/2),.26,.26,RUST,'BridgeDiag')
            else: beam(P(t0,ss,h/2),P(t1,ss,-h/2),.26,.26,RUST,'BridgeDiag')
    # heavy conveyor mass inside the truss
    d=(b-a); L=d.length; mid=(a+b)/2
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.85,depth=L,location=mid); o=bpy.context.object; o.name='BridgeConveyor'; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(RUST); register(o)
    for i in range(1,10):
        pp=P(i/10,0,0)
        bpy.ops.mesh.primitive_torus_add(major_radius=.96,minor_radius=.075,major_segments=16,minor_segments=5,location=pp); o=bpy.context.object; o.rotation_mode='QUATERNION'; o.rotation_quaternion=u.to_track_quat('Z','Y'); o.data.materials.append(DARK); register(o)
    for i in range(3,8):
        tt=i/10
        for ss in (-1,1): beam(P(tt,ss*w/2,-h/2),P(tt,0,-.25),.13,.13,DARK,'PipeSupport')
    beam(P(0,0,-h/2),P(1,0,-h/2),w-.4,.18,DARK,'BridgeDeck')
# fix bridge deck orientation by using rotated plate manually later; use boxes via beam at center direction
# (plate above is axis-aligned but acceptable at LOD; replace with a thin beam-like slab using three boxes is unnecessary)

# ---- transfer towers at the bridge heads ----
def transfer(cx, z0, z1, side):
    # 4 legs + ring beams + roof + side panels
    for sx in (-1,1):
        for sy in (-1,1):
            beam((cx+sx*1.8,sy*1.8,z0),(cx+sx*1.8,sy*1.8,z1),.38,.38,RUST,'TransferLeg')
    for z in (z0,z1):
        for sy in (-1,1): beam((cx-2.0,sy*2.0,z),(cx+2.0,sy*2.0,z),.28,.28,RUST,'TransferBeam')
        for sx in (-1,1): beam((cx+sx*2.0,-2.0,z),(cx+sx*2.0,2.0,z),.28,.28,RUST,'TransferBeam')
    plate(5.2,5.2,.16,(cx,0,z1+.25),DARK,'TransferRoof')
    for sy in (-1,1): beam((cx-2.2,sy*2.2,z1+.42),(cx+2.2,sy*2.2,z1+.42),.12,.12,RUST,'TransferParapet')
    for sx in (-1,1): beam((cx+sx*2.2,-2.2,z1+.42),(cx+sx*2.2,2.2,z1+.42),.12,.12,RUST,'TransferParapet')
    # solid side walls (front/back), open to tower and bridge
    for sy in (-1,1):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(cx,sy*2.12,(z0+z1)/2+.4)); o=bpy.context.object; o.scale=(4.0,z1-z0-.8,.10); o.data.materials.append(RUST); register(o)
    # facade ribs and door
    for sy in (-1,1):
        for xx in (-1.5,-.5,.5,1.5): beam((cx+xx,sy*2.18,z0+.4),(cx+xx,sy*2.18,z1-.3),.10,.08,RUST,'FacadeRib')
    bpy.ops.mesh.primitive_cube_add(size=1,location=(cx,2.20,z0+2.2)); o=bpy.context.object; o.scale=(1.4,0.06,2.6); o.data.materials.append(DARK); register(o)
    # roof equipment + hopper
    bpy.ops.mesh.primitive_cube_add(size=1,location=(cx+1.2,0,z1+.95)); o=bpy.context.object; o.scale=(1.8,1.5,1.2); o.data.materials.append(DARK); register(o)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.34,depth=1.0,location=(cx-1.5,0,z1+.8)); o=bpy.context.object; o.data.materials.append(RUST); register(o)
    bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=.55,radius2=1.75,depth=1.7,location=(cx-side*.8,0,z1+1.4)); o=bpy.context.object; o.data.materials.append(RUST); register(o)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.45,depth=2.4,location=(cx-side*.8,0,z1+2.0)); o=bpy.context.object; o.data.materials.append(DARK); register(o)
    for sx in (-1,1):
        for sy in (-1,1): beam((cx-side*.8+sx*1.1,sy*1.1,z1+.6),(cx-side*.8+sx*1.1,sy*1.1,z1+1.3),.08,.08,DARK,'HopperLeg')
    # inner connector to main tower
    beam((side*9,0,z1-2),(cx-side*2.0,0,z1-2),.45,.45,RUST,'TransferLink')
    beam((side*9,0,z1-1.2),(cx-side*2.0,0,z1-1.2),.45,.45,RUST,'TransferLink')
    for xx in (side*9,cx-side*2.0): beam((xx,0,z1-2),(xx,0,z1-1.2),.30,.30,RUST,'TransferLinkPost')
    # short support braces back to tower
    beam((side*9,0,z1-5),(cx-side*2.0,0,z1-2),.22,.22,RUST,'TransferBrace')
    beam((cx+side*1.8,0,z0),(side*9,0,z1-5),.20,.20,RUST,'TransferBrace2')
    # conveyor hood and mouth ring
    # open bridge-head frame and flared mouth
    for sy in (-1,1):
        beam((cx+side*2.35,sy*1.45,z1-2.7),(cx+side*2.35,sy*1.45,z1-.2),.20,.20,RUST,'HoodPost')
        beam((cx+side*2.35,sy*1.45,z1-2.7),(cx+side*3.3,sy*1.45,z1-1.2),.18,.18,RUST,'HoodBrace')
    beam((cx+side*2.35,-1.45,z1-.2),(cx+side*2.35,1.45,z1-.2),.24,.24,RUST,'HoodHeader')
    beam((cx+side*2.35,-1.45,z1-2.7),(cx+side*2.35,1.45,z1-2.7),.20,.20,RUST,'HoodSill')
    bpy.ops.mesh.primitive_cone_add(vertices=18,radius1=1.55,radius2=.75,depth=1.5,location=(cx+side*3.5,0,z1-1.2),rotation=(0,side*math.pi/2,0)); o=bpy.context.object; o.data.materials.append(RUST); register(o)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.12,minor_radius=.10,major_segments=18,minor_segments=5,location=(cx+side*3.55,0,z1-1.2),rotation=(0,side*math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); register(o)
    # walkway from tower platform to transfer house
    plate(3.0,3.4,.12,(cx-side*2.2,0,z1-2.8),DARK,'TransferWalkway')

transfer(-12.0,26,35,-1)
transfer(12.0,31,40,1)

bridge((-14.2,0,34),(-34,-12,8))
bridge((14.2,0,39),(34,-12,8))
for bx in (-34,34):
    for yy in (-12,):
        for sx in (-2,2):
            beam((bx+sx,yy,0),(bx+sx,yy,8),.55,.55,CONC,'BridgeTower')
        for sx in (-2,2):
            for zz in (2,5,8): beam((bx-2,yy,zz),(bx+2,yy,zz),.35,.35,CONC,'BridgeTowerBeam')
        bpy.ops.mesh.primitive_cube_add(size=1,location=(bx,yy,6)); o=bpy.context.object; o.scale=(3.4,3.4,5.2); o.data.materials.append(RUST); register(o)
        bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=2.6,radius2=.1,depth=1.4,location=(bx,yy,9.3)); o=bpy.context.object; o.data.materials.append(DARK); register(o)

# big curved pipe from furnace to left
cu=bpy.data.curves.new('PipeCurve','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.38; cu.bevel_resolution=3; cu.resolution_u=3
sp=cu.splines.new('BEZIER'); sp.bezier_points.add(3)
pts=[(-5,0,30),(-16,0,26),(-28,-6,17),(-36,-7,7)]
for bp,p in zip(sp.bezier_points,pts): bp.co=p; bp.handle_left_type='AUTO'; bp.handle_right_type='AUTO'
o=bpy.data.objects.new('MainPipe',cu); bpy.context.collection.objects.link(o); o.data.materials.append(DARK); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target='MESH'); o=bpy.context.object; register(o)
for p in pts: 
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.55,depth=.35,location=p); o=bpy.context.object; o.data.materials.append(DARK); register(o)

# concrete footings at bridge ends
for x in (-34,34): plate(3,3,2.5,(x,-12,1.25),CONC,'Footing')

print('M1 built', len(module_objs), 'parts')

# debug: find stray far-y parts
from mathutils import Vector as _V
for o in list(module_objs):
    if o.type!='MESH': continue
    bb=[o.matrix_world @ _V(c) for c in o.bound_box]
    if max(abs(v.y) for v in bb)>15:
        print('FAR',o.name,[(round(min(v[i] for v in bb),1),round(max(v[i] for v in bb),1)) for i in range(3)])

# ---- join by material to reduce draw calls ----
def join_material(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m]
    if not objs: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
steel=join_material(RUST,'M1_RustSteel')
dark=join_material(DARK,'M1_DarkSteel')
conc=join_material(CONC,'M1_Concrete')
root=bpy.data.objects.new('CJC_Steel_M1_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.name.startswith('M1_'):
        o.parent=root

# ---- presentation ground/background (not exported) ----
bpy.ops.mesh.primitive_plane_add(size=160,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GRASS)
# distant blocks
# distant blocks omitted for the M1 silhouette check
# camera: southeast 3/4 aerial
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M1Cam'); cam=bpy.data.objects.new('M1Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(68,-86,58); look(cam,(0,0,29)); camd.type='ORTHO'; camd.ortho_scale=136
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-30,60)); s=bpy.context.object; s.data.energy=2.6; s.rotation_euler=(math.radians(48),0,math.radians(28))
bpy.ops.object.light_add(type='AREA',location=(-30,-20,35)); a=bpy.context.object; a.data.energy=900; a.data.size=40
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.50,.57,.62,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m1_furnace_r8.png')
bpy.ops.render.render(write_still=True)

# export module only
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and (o.name.startswith('M1_') or o.parent==root): o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M1_Furnace.glb')
bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('GLB',path,os.path.getsize(path))
