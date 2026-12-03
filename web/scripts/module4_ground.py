
import bpy, math, os, random
from mathutils import Vector

OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(name,color,rough=.85,metal=0.0):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes=True
    nt=m.node_tree; b=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not b:
        b=nt.nodes.new('ShaderNodeBsdfPrincipled'); o=next((n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'),None) or nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0],o.inputs['Surface'])
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; return m

def stone_image():
    img=bpy.data.images.new('TX_Court_Stone',512,512,alpha=True); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            row=y//64; off=(row%2)*32; bx=(x+off)%64; by=y%64
            edge=(bx<2 or by<2); v=random.uniform(.38,.50) if not edge else random.uniform(.24,.30)
            px[(y*512+x)*4]=v; px[(y*512+x)*4+1]=v*.99; px[(y*512+x)*4+2]=v*.95; px[(y*512+x)*4+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

def grass_image():
    img=bpy.data.images.new('TX_Court_Grass',512,512,alpha=True); px=[0]*(512*512*4)
    # two octaves of value noise -> irregular soft patches, no stripes/checker
    g1=[[random.random() for _ in range(17)] for _ in range(17)]
    g2=[[random.random() for _ in range(33)] for _ in range(33)]
    def interp(g,n,fx,fy):
        x=fx*n; y=fy*n; x0=int(x)%n; y0=int(y)%n; x1=(x0+1)%n; y1=(y0+1)%n
        tx=x-int(x); ty=y-int(y); tx=tx*tx*(3-2*tx); ty=ty*ty*(3-2*ty)
        a=g[y0][x0]*(1-tx)+g[y0][x1]*tx; b=g[y1][x0]*(1-tx)+g[y1][x1]*tx
        return a*(1-ty)+b*ty
    for y in range(512):
        for x in range(512):
            n=(interp(g1,16,x/512,y/512)*.65+interp(g2,32,x/512,y/512)*.35)-.5
            v=.215+.090*n; gg=.325+.105*n; bb=.148+.045*n
            i=(y*512+x)*4; px[i]=v; px[i+1]=gg; px[i+2]=bb; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

def texmat(name,img,rough=.9):
    m=mat(name,(1,1,1),rough); nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; nt.links.new(t.outputs['Color'],b.inputs['Base Color']); return m

STONE=texmat('COURT_Stone',stone_image(),.92)
GRASS=texmat('COURT_Grass',grass_image(),.95)
DARK=mat('COURT_DarkStone',(.10,.11,.10),.9)
WATER=mat('COURT_Drain',(.05,.06,.06),.5,.2)
GRASS_L=mat('COURT_GrassLight',(.182,.318,.145),.95); GRASS_D=mat('COURT_GrassDark',(.176,.308,.141),.95)
DIRT=mat('COURT_Dirt',(.10,.075,.05),1.0)

# 24 x 14 courtyard portion
W=24.0; D=14.0; PATH=4.2

def mesh_obj(name,verts,faces,m,uv=True):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); ob.data.materials.append(m)
    if uv:
        me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            n=p.normal; ax=0 if abs(n.x)>=abs(n.y) and abs(n.x)>=abs(n.z) else (1 if abs(n.y)>=abs(n.z) else 2)
            for li in p.loop_indices:
                v=me.vertices[me.loops[li].vertex_index].co
                if ax==0: u,vv=v.y,v.z
                elif ax==1: u,vv=v.x,v.z
                else: u,vv=v.x,v.y
                me.uv_layers[0].data[li].uv=(u*.45+.5,vv*.45+.5)
    return ob

def extrude_poly(name,pts,z0,z1,m):
    n=len(pts); verts=[(x,y,z0) for x,y in pts]+[(x,y,z1) for x,y in pts]; faces=[]
    for i in range(n): faces.append((i,(i+1)%n,(i+1)%n+n,i+n))
    faces.append(tuple(range(n-1,-1,-1))); faces.append(tuple(range(n,2*n)))
    return mesh_obj(name,verts,faces,m)

# base
extrude_poly('CourtBase',[(-W/2,-D/2),(W/2,-D/2),(W/2,D/2),(-W/2,D/2)],-0.18,0.0,DIRT)
# grass panels, slightly sunken
for sx in (-1,1):
    x0=sx*(PATH/2+.55); x1=sx*(W/2-.55)
    bx0=min(x0,x1); bx1=max(x0,x1)
    for yy in (-D/2+.55,D/2-.55): extrude_poly('GrassBorder',[(bx0,yy-.18),(bx1,yy-.18),(bx1,yy+.18),(bx0,yy+.18)],.06,.11,STONE)
    for xx in (bx0,bx1): extrude_poly('GrassBorderSide',[(xx-.08,-D/2+.55),(xx+.08,-D/2+.55),(xx+.08,D/2-.55),(xx-.08,D/2-.55)],.06,.11,STONE)
    extrude_poly('CourtGrass',[(min(x0,x1),-D/2+.55),(max(x0,x1),-D/2+.55),(max(x0,x1),D/2-.55),(min(x0,x1),D/2-.55)],0.0,0.06,GRASS)
# central stone axis, slightly raised
extrude_poly('AxisBed',[(-PATH/2,-D/2),(PATH/2,-D/2),(PATH/2,D/2),(-PATH/2,D/2)],0.0,0.12,DARK)
# stone slab instances
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,.15)); slab=bpy.context.object; slab.name='CourtSlab'; slab.scale=(.92,.56,.05); slab.data.materials.append(STONE)
for ix in range(-2,3):
    for iy in range(-12,13):
        x=ix*1.05; y=iy*1.12
        if abs(x)>PATH/2-.5 or abs(y)>D/2-.7: continue
        c=slab.copy(); c.data=slab.data; bpy.context.collection.objects.link(c); c.location=(x,y,.15)
slab.hide_render=True; slab.hide_viewport=True
# axis curb
for sx in (-1,1):
    extrude_poly('AxisCurb',[(sx*PATH/2-.12,-D/2+.4),(sx*PATH/2+.12,-D/2+.4),(sx*PATH/2+.12,D/2-.4),(sx*PATH/2-.12,D/2-.4)],0.12,0.30,STONE)
# grass border curbs
for sx in (-1,1):
    x=sx*(PATH/2+.55)
    extrude_poly('GrassCurb',[(x-.12,-D/2+.4),(x+.12,-D/2+.4),(x+.12,D/2-.4),(x-.12,D/2-.4)],0.06,0.18,STONE)
# drainage channels at grass outer edges
for sx in (-1,1):
    x=sx*(W/2-.42)
    extrude_poly('Drain',[(x-.10,-D/2+.5),(x+.10,-D/2+.5),(x+.10,D/2-.5),(x-.10,D/2-.5)],0.04,0.10,WATER)
    for i in range(18):
        y=-D/2+.8+i*.72
        bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,.115)); o=bpy.context.object; o.name='DrainGrate'; o.scale=(.16,.35,.02); o.data.materials.append(DARK)

# steps at north end (leading to hall)
STEPS=3; stepW=8.6; stepD=.58; rise=.07
for i in range(STEPS):
    y=D/2-.6-i*stepD; z0=0.12+i*rise
    extrude_poly('CourtStep',[(-stepW/2,y),(stepW/2,y),(stepW/2,y-stepD),(-stepW/2,y-stepD)],z0,z0+rise+0.02,STONE)
    extrude_poly('StepNosing',[(-stepW/2,y-.02),(stepW/2,y-.02),(stepW/2,y-.11),(-stepW/2,y-.11)],z0+rise,z0+rise+.035,DARK)
# low stepped borders, no tall cheek rails
for sx in (-1,1):
    x=sx*(stepW/2+.25)
    for i in range(STEPS):
        y0=D/2-.6-i*stepD; z0=0.12+i*rise
        extrude_poly('StepBorder',[(x-.18,y0),(x+.18,y0),(x+.18,y0-stepD),(x-.18,y0-stepD)],z0,z0+rise+.015,STONE)
# landing split into two side pads with a central threshold
topz=0.12+STEPS*rise
# module ends at top step; hall plinth covers the edge
# subtle mowing bands and grass tufts
for sx in (-1,1):
    x0=sx*(PATH/2+.55); x1=sx*(W/2-.55); bx0=min(x0,x1); bx1=max(x0,x1)
    # low-frequency colour is in the grass texture; keep only small tufts
    for i in range(7):
        cx=bx0+.8+i*1.35; cy=-D/2+1.2+(i%3)*3.4
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=.18,location=(cx,cy,.12)); o=bpy.context.object; o.name='GrassTuft'; o.scale=(1.2,.8,.55); o.data.materials.append(GRASS_D if i%2 else GRASS_L)
# four stone-edged tree pits in the lawns
for sx in (-1,1):
    for sy in (-1,1):
        cx=sx*8.2; cy=sy*3.6
        for (ax,ay,bx,by) in [(cx-.75,cy-.75,cx+.75,cy-.63),(cx-.75,cy+.63,cx+.75,cy+.75),(cx-.75,cy-.63,cx-.63,cy+.63),(cx+.63,cy-.63,cx+.75,cy+.63)]:
            extrude_poly('TreePitBorder',[(ax,ay),(bx,ay),(bx,by),(ax,by)],.06,.12,STONE)
        extrude_poly('TreePitSoil',[(cx-.58,cy-.58),(cx+.58,cy-.58),(cx+.58,cy+.58),(cx-.58,cy+.58)],.06,.09,DIRT)
# small stone side paths to halls
for sx in (-1,1):
    x0=sx*(PATH/2+.55); x1=sx*(W/2-.55)
    extrude_poly('SidePath',[(min(x0,x0+sx*1.0),-1.0),(max(x0,x0+sx*1.0),-1.0),(max(x0,x0+sx*1.0),1.0),(min(x0,x0+sx*1.0),1.0)],0.06,0.10,STONE)

root=bpy.data.objects.new('CJC_Ground_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root

def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('RefCam'); cam=bpy.data.objects.new('RefCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(26,-30,17); look_at(cam,(0,0,0.5)); camd.type='ORTHO'; camd.ortho_scale=28
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(18,-22,30)); sun=bpy.context.object; sun.data.energy=3.0; sun.rotation_euler=(math.radians(48),0,math.radians(35))
bpy.ops.object.light_add(type='AREA',location=(-12,-8,14)); ar=bpy.context.object; ar.data.energy=450; ar.data.size=15
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.66,.72,.76,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'
sc.render.filepath=r'C:/Users/18312/GZL1_Project/.dream-loop/cjc_ground_r1.png'
bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for o in [x for x in bpy.context.scene.objects if x.type=='MESH' or x==root]: o.select_set(True)
path=os.path.join(OUT,'CJC_Ground_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('GLB',path,os.path.getsize(path))
