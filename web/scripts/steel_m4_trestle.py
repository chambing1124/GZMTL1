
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
RUST=mat('M4_Rust',(.36,.17,.08),.82,.3)
DARK=mat('M4_Dark',(.09,.07,.05),.8,.5)
YELLOW=mat('M4_Yellow',(.70,.49,.04),.62,.2)
CONC=mat('M4_Concrete',(.43,.42,.38),.95)
RAIL=mat('M4_Rail',(.22,.20,.18),.45,.7)
GRAVEL=mat('M4_Gravel',(.30,.29,.26),1)
GLASS=mat('M4_Glass',(.10,.16,.18),.25,.2)
PARTS=[]
def reg(o): PARTS.append(o); return o
def beam(p1,p2,w=.24,h=.24,m=RUST,name='Beam'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    if L<1e-4: return
    bpy.ops.mesh.primitive_cube_add(size=1,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.scale=(w,h,L); o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)
def plate(w,d,t,loc,m=CONC,name='Plate'):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=(w,d,t); o.data.materials.append(m); reg(o)
def tube(p1,p2,r,m=RUST,name='Tube'):
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=r,depth=L,location=(p1+p2)/2); o=bpy.context.object; o.name=name; o.rotation_mode='QUATERNION'; o.rotation_quaternion=d.to_track_quat('Z','Y'); o.data.materials.append(m); reg(o)

# ---- elevated rail trestle ----
DECK=9.5; Y0=-32; Y1=32
# concrete footings and 4-column bents
for y in range(-30,31,10):
    for sx in (-4.2,4.2):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sx,y,.45)); o=bpy.context.object; o.scale=(1.8,1.8,.9); o.data.materials.append(CONC); reg(o)
        for sy in (-1.1,1.1):
            beam((sx+sy*.35,y+sy*.35,0.9),(sx+sy*.35,y+sy*.35,DECK),.38,.38,RUST,'BentColumn')
    # cross beams between columns
    for z in (3.2,6.2,9.0):
        beam((-4.2,y-1.2,z),(4.2,y-1.2,z),.22,.22,RUST,'BentBeam')
        beam((-4.2,y+1.2,z),(4.2,y+1.2,z),.22,.22,RUST,'BentBeam')
        beam((-4.2,y-1.2,z),(4.2,y+1.2,z),.12,.12,RUST,'BentDiag')
    # cap
    plate(10.4,3.0,.5,(0,y,DECK-.35),DARK,'BentCap')
# longitudinal girders
for sx in (-3.7,3.7):
    beam((sx,Y0,DECK-.2),(sx,Y1,DECK-.2),.55,.75,RUST,'MainGirder')
for sx in (-5,5):
    beam((sx,Y0,DECK+.55),(sx,Y1,DECK+.55),.10,.10,DARK,'Handrail')
    for y in range(-30,31,4): beam((sx,y,DECK+.15),(sx,y,DECK+.55),.08,.08,DARK,'RailPost')
# deck / track bed
plate(9.2,64,.22,(0,0,DECK+.05),CONC,'Deck')
for sx in (-2.4,2.4): plate(1.4,64,.10,(sx,0,DECK+.22),GRAVEL,'Ballast')
for sx in (-.72,.72):
    beam((sx,Y0,DECK+.35),(sx,Y1,DECK+.35),.10,.16,RAIL,'Rail')
    for y in range(-30,31,4): beam((sx,y,DECK+.27),(sx,y,DECK+.38),.18,.10,DARK,'Sleeper')
# a few diagonal wind braces between bents
for i,y in enumerate(range(-30,30,10)):
    if i%2==0:
        beam((-4.2,y,DECK-1.0),(-4.2,y+10,2.5),.10,.10,RUST,'WindBrace')
        beam((4.2,y,2.5),(4.2,y+10,DECK-1.0),.10,.10,RUST,'WindBrace')

# ---- tall yellow A-frame gantry crane ----
GY=6.0; GZ=24.0; BASE=9.6; APEX=2.8
# ground runway rails for the gantry
for sbase in (-BASE,BASE):
    beam((sbase,-30,.20),(sbase,30,.20),1.2,.45,CONC,'RunwayBeam')
    for ey in (-29,29): beam((sbase,ey,.45),(sbase,ey,1.6),.6,.6,DARK,'RunwayStop')
    beam((sbase,-30,.52),(sbase,30,.52),.50,.36,RAIL,'RunwayRail')
    for y in range(-28,29,3): beam((sbase,y,.32),(sbase,y,.50),2.4,.18,DARK,'RunwaySleeper')
for sy in (-1.8,1.8):
    for sbase,sapex in ((-BASE,-APEX),(BASE,APEX)):
        beam((sbase,GY+sy,2.75),(sapex,GY+sy,GZ),.65,.65,YELLOW,'GantryLeg')
        # heavy pedestal + travel bogie + rail clamps
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sbase,GY+sy,.45)); o=bpy.context.object; o.scale=(4.4,3.6,1.7); o.data.materials.append(CONC); reg(o)
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sbase,GY+sy,1.65)); o=bpy.context.object; o.scale=(4.0,2.8,1.4); o.data.materials.append(YELLOW); reg(o)
        for wx in (-1.3,1.3):
            for wy in (-.8,.8):
                bpy.ops.mesh.primitive_cylinder_add(vertices=18,radius=.75,depth=.50,location=(sbase+wx,GY+sy+wy,1.30),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
        for wx in (-1.1,1.1):
            beam((sbase+wx,GY+sy-.9,.35),(sbase+wx,GY+sy-.9,.95),.34,.26,RAIL,'RailClamp')
            beam((sbase+wx,GY+sy+.9,.35),(sbase+wx,GY+sy+.9,.95),.34,.26,RAIL,'RailClamp')
        for sy2 in (-1.5,1.5): beam((sbase-1.8,GY+sy+sy2,1.35),(sbase+1.8,GY+sy+sy2,1.35),.12,.55,YELLOW,'BogieSkirt')
    # A-frame cross braces
    for z in (14.0,18.5):
        f=(z-2.1)/(GZ-2.1)
        xb=BASE+(APEX-BASE)*f
        beam((-xb,GY+sy,z),(xb,GY+sy,z),.24,.24,YELLOW,'GantryBrace')
    # front/rear frame top tie
    beam((-APEX,GY+sy,GZ),(APEX,GY+sy,GZ),.45,.45,YELLOW,'GantryTopTie')
# long top girder / boom along X
beam((-18,GY,GZ),(18,GY,GZ),.95,.95,YELLOW,'GantryBoom')
for sy in (-1.8,1.8): beam((-APEX,GY+sy,GZ-.3),(APEX,GY+sy,GZ-.3),.5,.5,YELLOW,'GantrySaddle')
# trolley + hoist
plate(4.6,3.6,.55,(5.5,GY,GZ+.45),YELLOW,'Trolley')
for sy in (-1.0,1.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.5,depth=2.2,location=(5.5,GY+sy,GZ+.2),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
beam((5.5,GY,GZ-.5),(5.5,GY,13.2),.10,.10,RAIL,'HoistCable')
bpy.ops.mesh.primitive_cube_add(size=1,location=(5.5,GY,12.6)); o=bpy.context.object; o.scale=(2.6,2.2,.6); o.data.materials.append(DARK); reg(o)
# operator cab + access ladder
plate(3.2,3.0,2.8,(13.6,GY-2.8,19.2),YELLOW,'Cab')
bpy.ops.mesh.primitive_cube_add(size=1,location=(13.6,GY-4.32,19.9)); o=bpy.context.object; o.scale=(2.7,.08,1.5); o.data.materials.append(GLASS); reg(o)
for sx in (12.4,14.8):
    for z in range(11,20,2): beam((sx,GY-1.2,z),(sx,GY-1.2,z+2),.10,.10,DARK,'CabLadder')
# cab hangers from the boom
beam((13.6,GY-2.8,GZ),(13.6,GY-2.8,20.7),.20,.20,YELLOW,'CabHanger')
beam((11.0,GY-2.8,GZ),(13.6,GY-2.8,20.7),.16,.16,YELLOW,'CabHangerDiag')
# runway end stops
for sx in (-18,18): beam((sx,GY-2.2,GZ), (sx,GY+2.2,GZ),.55,.55,YELLOW,'BoomStop')

# ---- inclined enclosed conveyor gallery ----
A=Vector((13.5,-20,1.0)); B=Vector((13.5,14,13.5)); U=(B-A).normalized(); SIDE=Vector((1,0,0)); UP=U.cross(SIDE).normalized()
def P(t,ss,uu): return A+U*((B-A).length*t)+SIDE*ss+UP*uu
W=3.0; H=3.0
for ss in (-W/2,W/2):
    for uu in (-H/2,H/2): beam(P(0,ss,uu),P(1,ss,uu),.28,.28,RUST,'ConveyorChord')
for i in range(9):
    t=i/8
    beam(P(t,-W/2,-H/2),P(t,W/2,-H/2),.14,.14,RUST,'ConveyorCross')
    beam(P(t,-W/2,H/2),P(t,W/2,H/2),.14,.14,RUST,'ConveyorCross')
    for ss in (-W/2,W/2): beam(P(t,ss,-H/2),P(t,ss,H/2),.12,.12,RUST,'ConveyorVert')
for i in range(8):
    t0=i/8; t1=(i+1)/8
    for ss in (-W/2,W/2):
        if i%2==0: beam(P(t0,ss,-H/2),P(t1,ss,H/2),.12,.12,RUST,'ConveyorDiag')
        else: beam(P(t0,ss,H/2),P(t1,ss,-H/2),.12,.12,RUST,'ConveyorDiag')
# roof/side panels (semi-solid gallery)
for ss in (-W/2,W/2):
    beam(P(0,ss,H/2+.12),P(1,ss,H/2+.12),.12,.12,DARK,'ConveyorRail')
beam(P(0,0,H/2+.15),P(1,0,H/2+.15),W,.10,DARK,'ConveyorRoof')
# enclosed gallery side panels + roof sheet
def quad(vs,m,name):
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],[(0,1,2,3)]); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); o.data.materials.append(m); reg(o)
for ss in (-W/2-.02,W/2+.02):
    quad([P(0,ss,-H/2),P(1,ss,-H/2),P(1,ss,H*.35),P(0,ss,H*.35)],RUST,'GallerySide')
quad([P(0,-W/2-.1,H/2+.20),P(0,W/2+.1,H/2+.20),P(1,W/2+.1,H/2+.20),P(1,-W/2-.1,H/2+.20)],DARK,'GalleryRoof')
# side ribs to read as corrugated gallery
for i in range(9):
    tt=i/8
    for ss in (-W/2-.03,W/2+.03):
        beam(P(tt,ss,-H/2),P(tt,ss,H*.35),.10,.10,DARK,'GalleryRib')
# support bents under conveyor
for yy in (-16,-8,2,10):
    # interpolate t by y
    t=(yy-A.y)/(B.y-A.y); pp=P(t,0,0)
    z=pp.z
    for sx in (-1.9,1.9):
        beam((A.x+sx,yy,.2),(A.x+sx,yy,z-1.5),.28,.28,RUST,'ConveyorSupport')
        bpy.ops.mesh.primitive_cube_add(size=1,location=(A.x+sx,yy,.25)); o=bpy.context.object; o.scale=(1.4,1.4,.5); o.data.materials.append(CONC); reg(o)
    beam((A.x-1.9,yy,z-1.5),(A.x+1.9,yy,z-1.5),.24,.24,RUST,'ConveyorSaddle')

# headhouse / transfer station at conveyor top
HX,HY=13.5,16.5; HZ=16.0
for sx in (-2.4,2.4):
    for sy in (-2.2,2.2):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+sx,HY+sy,.4)); o=bpy.context.object; o.scale=(1.3,1.3,.8); o.data.materials.append(CONC); reg(o)
        beam((HX+sx,HY+sy,.8),(HX+sx,HY+sy,18.0),.35,.35,RUST,'HeadColumn')
for z in (12.5,15.2,18.0):
    for sy in (-2.2,2.2): beam((HX-2.4,HY+sy,z),(HX+2.4,HY+sy,z),.28,.28,RUST,'HeadBeam')
    for sx in (-2.4,2.4): beam((HX+sx,HY-2.2,z),(HX+sx,HY+2.2,z),.28,.28,RUST,'HeadBeam')
# cladding on three sides, open toward conveyor
for sy in (-2.2,2.2):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(HX,HY+sy,15.1)); o=bpy.context.object; o.scale=(4.8,.12,5.6); o.data.materials.append(RUST); reg(o)
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+2.4,HY,15.1)); o=bpy.context.object; o.scale=(.12,4.4,5.6); o.data.materials.append(RUST); reg(o)
# roof + head pulley
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX,HY,18.15)); o=bpy.context.object; o.scale=(5.6,5.2,.25); o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=1.0,depth=3.0,location=(HX,14.2,14.2),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# headhouse facade: windows, door, ribs, ladder
for wx in (-1.6,0,1.6):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+wx,HY-2.31,16.1)); o=bpy.context.object; o.scale=(1.1,.06,1.25); o.data.materials.append(GLASS); reg(o)
    for sx in (-.6,.6): beam((HX+wx+sx,HY-2.36,15.4),(HX+wx+sx,HY-2.36,16.8),.07,.07,DARK,'WindowFrame')
    beam((HX+wx-.62,HY-2.36,16.8),(HX+wx+.62,HY-2.36,16.8),.07,.07,DARK,'WindowFrame')
    beam((HX+wx-.62,HY-2.36,15.4),(HX+wx+.62,HY-2.36,15.4),.07,.07,DARK,'WindowFrame')
# door
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+2.46,HY-1.0,13.7)); o=bpy.context.object; o.scale=(.08,1.35,2.35); o.data.materials.append(DARK); reg(o)
for sy in (-1.75,.75): beam((HX+2.52,HY+sy,12.5),(HX+2.52,HY+sy,14.9),.08,.08,DARK,'DoorFrame')
beam((HX+2.52,HY-1.75,14.9),(HX+2.52,HY+.75,14.9),.08,.08,DARK,'DoorFrame')
# vertical ribs on clad walls
for sy in (-2.28,2.28):
    for xx in range(-2,3):
        beam((HX+xx,HY+sy,12.5),(HX+xx,HY+sy,18.0),.09,.08,DARK,'CladRib')
for xx in (-2.4,2.4):
    for yy in (-1.5,0,1.5): beam((HX+xx+ .33,HY+yy,12.5),(HX+xx+.33,HY+yy,18.0),.09,.08,DARK,'CladRib')
# external ladder and cage
for sy in (-1.15,-.15): beam((HX+2.62,HY+sy,.3),(HX+2.62,HY+sy,18.2),.10,.10,DARK,'HeadLadder')
for z in [i*.5 for i in range(1,37)]: beam((HX+2.65,HY-1.2,z),(HX+2.65,HY-.1,z),.07,.06,DARK,'HeadRung')
for z in (5,9,13,17):
    bpy.ops.mesh.primitive_torus_add(major_radius=.62,minor_radius=.04,major_segments=16,minor_segments=4,location=(HX+2.62,HY-.65,z),rotation=(0,math.pi/2,0)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
# roof railing
for sx in (-2.4,2.4):
    for sy in (-2.2,2.2): beam((HX+sx,HY+sy,18.3),(HX+sx,HY+sy,19.3),.08,.08,DARK,'RoofPost')
for sy in (-2.2,2.2): beam((HX-2.4,HY+sy,19.3),(HX+2.4,HY+sy,19.3),.08,.08,DARK,'RoofRail')
# discharge chute
bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=1.1,radius2=.5,depth=2.4,location=(HX,HY,10.6)); o=bpy.context.object; o.data.materials.append(RUST); reg(o)

# roof equipment: cyclone, exhaust stack, HVAC
bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=1.15,depth=2.4,location=(HX-3.0,HY-1.2,20.6)); o=bpy.context.object; o.data.materials.append(RUST); reg(o)
bpy.ops.mesh.primitive_cone_add(vertices=20,radius1=1.15,radius2=.35,depth=1.4,location=(HX-3.0,HY-1.2,18.7)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.34,depth=2.6,location=(HX-3.0,HY-1.2,22.8)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=.55,radius2=.25,depth=.5,location=(HX-3.0,HY-1.2,24.3)); o=bpy.context.object; o.data.materials.append(DARK); reg(o)
for sx in (-.9,.9):
    for sy in (-.7,.7): beam((HX-3.0+sx,HY-1.2+sy,18.2),(HX-3.0+sx,HY-1.2+sy,19.0),.10,.10,DARK,'CycloneLeg')
# duct from roof to cyclone
beam((HX-1.3,HY-0.5,19.0),(HX-2.6,HY-1.0,19.6),.42,.42,RUST,'DustDuct')
# HVAC / roof monitor
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+1.5,HY-.9,19.15)); o=bpy.context.object; o.scale=(2.4,1.6,1.6); o.data.materials.append(DARK); reg(o)
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX+1.5,HY-.9,20.0)); o=bpy.context.object; o.scale=(2.7,1.9,.18); o.data.materials.append(RUST); reg(o)
# roof service platform + rail
bpy.ops.mesh.primitive_cube_add(size=1,location=(HX,HY+.8,18.35)); o=bpy.context.object; o.scale=(5.0,3.0,.12); o.data.materials.append(DARK); reg(o)
for sy in (-.8,2.4): beam((HX-2.4,HY+sy,18.45),(HX+2.4,HY+sy,18.45),.10,.10,DARK,'RoofGuard')

# ---- join by material ----
def join(m,name):
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials and o.data.materials[0]==m]
    if not objs: return
    if len(objs)==1: objs[0].name=name; return
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); bpy.context.object.name=name
for m,nm in ((RUST,'M4_Rust'),(DARK,'M4_Dark'),(YELLOW,'M4_Yellow'),(CONC,'M4_Concrete'),(RAIL,'M4_Rail'),(GRAVEL,'M4_Gravel'),(GLASS,'M4_Glass')): join(m,nm)
root=bpy.data.objects.new('CJC_Steel_M4_Root',None); bpy.context.collection.objects.link(root)
for o in bpy.context.scene.objects:
    if o.type=='MESH': o.parent=root
# ground
bpy.ops.mesh.primitive_plane_add(size=140,location=(0,0,-.02)); g=bpy.context.object; g.data.materials.append(GRAVEL)
# camera
def look(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('M4Cam'); cam=bpy.data.objects.new('M4Cam',camd); bpy.context.collection.objects.link(cam)
cam.location=(58,-78,42); look(cam,(2,0,8)); camd.type='ORTHO'; camd.ortho_scale=92
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(30,-30,55)); s=bpy.context.object; s.data.energy=2.8; s.rotation_euler=(math.radians(45),0,math.radians(30))
bpy.ops.object.light_add(type='AREA',location=(-25,-20,35)); a=bpy.context.object; a.data.energy=900; a.data.size=40
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.53,.60,.65,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1500; sc.render.resolution_y=950; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'; sc.render.filepath=os.path.join(DREAM,'steel_m4_trestle_r11.png'); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type=='MESH' and o.parent==root: o.select_set(True)
root.select_set(True); bpy.context.view_layer.objects.active=root
path=os.path.join(OUT,'Steel_M4_Trestle.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('M4 GLB',path,os.path.getsize(path))
