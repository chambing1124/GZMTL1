
import bpy, math, os, random
from mathutils import Vector

OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(name,color,rough=.8,metal=0.0):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes=True
    nt=m.node_tree; b=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not b:
        b=nt.nodes.new('ShaderNodeBsdfPrincipled'); o=next((n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'),None) or nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0],o.inputs['Surface'])
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; return m

def texmat(name,img,rough=.85):
    m=mat(name,(1,1,1),rough); nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; nt.links.new(t.outputs['Color'],b.inputs['Base Color']); return m

def brick_image():
    img=bpy.data.images.new('TX_Gate_Brick',512,512,alpha=True); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            row=y//24; off=(row%2)*32; bx=(x+off)%64; by=y%24
            edge=(bx<3 or by<2); v=random.uniform(.38,.50) if not edge else random.uniform(.27,.33)
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.99; px[i+2]=v*.94; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

def tile_image():
    img=bpy.data.images.new('TX_Gate_Tile',512,512,alpha=True); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            g=abs(((x%32)-16)/16.0); v=.22+.13*g+random.uniform(-.02,.02); band=.035 if y%42<2 else 0
            i=(y*512+x)*4; px[i]=v-band; px[i+1]=v-band; px[i+2]=v-band; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

BR=texmat('GATE_Brick',brick_image(),.9); TILE=texmat('GATE_Tile',tile_image(),.82)
RED=mat('GATE_RedTimber',(.42,.075,.055),.62); DARK=mat('GATE_DarkTimber',(.14,.075,.045),.8)
STONE=mat('GATE_Stone',(.20,.20,.185),.9); DARKSTONE=mat('GATE_DarkStone',(.13,.14,.13),.92)
RIDGE=mat('GATE_Ridge',(.018,.024,.022),.92)
GRASS=mat('GATE_Grass',(.25,.36,.18),.95); GOLD=mat('GATE_Gold',(.58,.40,.13),.45,.35)

W=18.0; H=4.2; T=0.9
OPEN_W=2.8; SPRING=2.2; RAD=1.4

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

# wall body
wall=extrude_poly('GateWall',[(-W/2,-T/2),(W/2,-T/2),(W/2,T/2),(-W/2,T/2)],0,H,BR)
# arch cut: box + cylinder
def cutter(name,sx,sy,sz,loc,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.name=name; o.scale=(sx,sy,sz); return o
c=cutter('ArchLower',OPEN_W,T*2.0,SPRING,(0,0,SPRING/2))
mod=wall.modifiers.new('cut1','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=c; bpy.context.view_layer.objects.active=wall; bpy.ops.object.modifier_apply(modifier=mod.name); c.hide_render=True; c.hide_viewport=True
bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=RAD,depth=T*2.0,location=(0,0,SPRING),rotation=(math.pi/2,0,0)); c=bpy.context.object; c.name='ArchTop'
mod=wall.modifiers.new('cut2','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=c; bpy.context.view_layer.objects.active=wall; bpy.ops.object.modifier_apply(modifier=mod.name); c.hide_render=True; c.hide_viewport=True

# arch voussoirs and jambs
for i in range(9):
    a=math.pi*(i/8.0); x=math.cos(a)*(RAD+.16); z=SPRING+math.sin(a)*(RAD+.16)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,0,z)); o=bpy.context.object; o.name='Voussoir'; o.scale=(.22,.26,.42); o.rotation_euler[2]=a-(math.pi/2); o.data.materials.append(STONE)
for x in (-OPEN_W/2-.18,OPEN_W/2+.18):
    extrude_poly('GateJamb',[(x-.18,-T/2-.05),(x+.18,-T/2-.05),(x+.18,T/2+.05),(x-.18,T/2+.05)],0,SPRING,STONE)
# gate leaves: not exported any more. StationWorld builds two hinged leaves in the arch
# (module3 only keeps the wall, jambs, threshold and the 2.8 m opening).

# wall cap (low tiled coping)
# three projecting brick corbel courses (wall shoulder)
for k in range(3):
    z0=H-.02+k*.10; z1=z0+.10; d=T/2+.20+k*.10
    extrude_poly('WallShoulder',[(-W/2-.05,-d),(W/2+.05,-d),(W/2+.05,d),(-W/2-.05,d)],z0,z1,BR)
extrude_poly('WallCapBase',[(-W/2-.35,-T/2-.65),(W/2+.35,-T/2-.65),(W/2+.35,T/2+.65),(-W/2-.35,T/2+.65)],H,H+.28,STONE)
# pitched grey tile coping (two slopes + dark ridge)
for s in (-1,1):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,s*.34,H+.34),rotation=(s*.38,0,0))
    o=bpy.context.object; o.name='WallCapSlope'; o.scale=(W+.4,.78,.12); o.data.materials.append(TILE)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,H+.55)); o=bpy.context.object; o.name='WallCapRidge'; o.scale=(W+.5,.22,.16); o.data.materials.append(RIDGE)

# gate tower
TW=6.2; TD=3.2; TB=H
for sx in (-TW/2,TW/2):
    extrude_poly('TowerSidePier',[(sx-.55,-TD/2-.18),(sx+.55,-TD/2-.18),(sx+.55,TD/2+.18),(sx-.55,TD/2+.18)],H-.05,TB+.3,BR)
for sx in (-TW/2,TW/2):
    extrude_poly('TowerJunctionInfill',[(sx-(.55 if sx>0 else .0),-T/2),(sx+(.0 if sx>0 else .55),-T/2),(sx+(.0 if sx>0 else .55),T/2),(sx-(.55 if sx>0 else .0),T/2)],H+.02,H+.40,BR)
# continuous brick shoulder band under the coping (no gaps)
for s in (-1,1):
    x0=s*(TW/2+.1); x1=s*(W/2+.1)
    extrude_poly('WallShoulderBand',[(min(x0,x1),-T/2-.62),(max(x0,x1),-T/2-.62),(max(x0,x1),T/2+.62),(min(x0,x1),T/2+.62)],H+.02,H+.43,BR)
    # end return wraps the coping edge
    extrude_poly('WallShoulderEnd',[(min(x0,x1)-.1 if s>0 else x1-.25,-T/2-.75),(x1+.25 if s>0 else max(x0,x1)+.1,-T/2-.75),(x1+.25 if s>0 else max(x0,x1)+.1,T/2+.75),(min(x0,x1)-.1 if s>0 else x1-.25,T/2+.75)],H+.02,H+.48,BR)
# brick junction piers tying tower to wall coping
for sx in (-TW/2-.65,TW/2+.65):
    extrude_poly('TowerJunctionPier',[(sx-.45,-TD/2-.2),(sx+.45,-TD/2-.2),(sx+.45,TD/2+.2),(sx-.45,TD/2+.2)],H-.02,TB+.55,BR)
    extrude_poly('TowerSideReturn',[(sx-.05,-TD/2-.35),(sx+.55,-TD/2-.35),(sx+.55,TD/2+.35),(sx-.05,TD/2+.35)],H+.02,TB+1.65,BR)
extrude_poly('TowerApron',[(-TW/2-1.2,-TD/2-.7),(TW/2+1.2,-TD/2-.7),(TW/2+1.2,TD/2+.7),(-TW/2-1.2,TD/2+.7)],H+.1,TB+.12,STONE)
extrude_poly('TowerBase',[(-TW/2,-TD/2),(TW/2,-TD/2),(TW/2,TD/2),(-TW/2,TD/2)],TB,TB+.25,STONE)
extrude_poly('TowerWall',[(-TW/2+.35,-TD/2+.25),(TW/2-.35,-TD/2+.25),(TW/2-.35,TD/2-.25),(-TW/2+.35,TD/2-.25)],TB+.25,TB+1.45,BR)
# tower red front columns and plaque
for x in (-2.5,-1.25,0,1.25,2.5):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.12,depth=1.2,location=(x,-TD/2+.15,TB+.95)); o=bpy.context.object; o.name='TowerCol'; o.data.materials.append(RED)
extrude_poly('TowerBeam',[(-2.85,-TD/2+.0),(2.85,-TD/2+.0),(2.85,-TD/2+.25),(-2.85,-TD/2+.25)],TB+1.35,TB+1.55,RED)
extrude_poly('Plaque',[(-1.05,-TD/2+.02),(1.05,-TD/2+.02),(1.05,-TD/2+.07),(-1.05,-TD/2+.07)],TB+1.55,TB+1.95,DARK)
extrude_poly('PlaqueGold',[(-.88,-TD/2+.005),(.88,-TD/2+.005),(.88,-TD/2+.02),(-.88,-TD/2+.02)],TB+1.58,TB+1.92,GOLD)

# tower roof loft
EAVE=TB+1.7; RIDGEH=TB+3.1
def tz(y):
    t=min(1.0,abs(y)/2.35); return EAVE+(RIDGEH-EAVE)*((1-t)**1.3)
ys=[-2.35,-2.0,-1.5,-.8,0,.8,1.5,2.0,2.35]
xs=[-TW/2-.5+i*.5 for i in range(15)]
verts=[]; faces=[]
for x in xs:
    for y in ys: verts.append((x,y,tz(y)))
n=len(ys)
for i in range(len(xs)-1):
    for j in range(n-1):
        a=i*n+j; b=(i+1)*n+j; c=(i+1)*n+j+1; d=i*n+j+1; faces.append((a,b,c,d))
roof=mesh_obj('TowerRoof',verts,faces,TILE)
sol=roof.modifiers.new('th','SOLIDIFY'); sol.thickness=.18; sol.offset=1; bpy.context.view_layer.objects.active=roof; bpy.ops.object.modifier_apply(modifier=sol.name)
# gable ends
for sx in (-TW/2-.5,TW/2+.5):
    vv=[(sx,-2.35,EAVE),(sx,2.35,EAVE),(sx,0,RIDGEH),(sx+(-.2 if sx<0 else .2),-2.35,EAVE),(sx+(-.2 if sx<0 else .2),2.35,EAVE),(sx+(-.2 if sx<0 else .2),0,RIDGEH)]
    ff=[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]
    mesh_obj('TowerGable',vv,ff,BR)
for y in (-2.35,2.35):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,y,EAVE-.08)); o=bpy.context.object; o.name='TowerEaveFascia'; o.scale=(TW+1.1,.18,.22); o.data.materials.append(DARK)
# tile strips linked
def strip(sign):
    yy=[-2.35+i*.35 for i in range(8)] if sign<0 else [i*.35 for i in range(8)]
    cu=bpy.data.curves.new('GateTile','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=.055; cu.bevel_resolution=2; cu.fill_mode='FULL'
    sp=cu.splines.new('POLY'); sp.points.add(len(yy)-1)
    for j,y in enumerate(yy): sp.points[j].co=(0,y,tz(y)+.22,1)
    ob=bpy.data.objects.new('GateTileStrip',cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob=bpy.context.object; ob.data.materials.append(TILE); return ob
f=strip(-1); b=strip(1)
for base in (f,b):
    for i in range(26):
        x=-3.2+i*.25; c=base.copy(); c.data=base.data; bpy.context.collection.objects.link(c); c.location=(x,0,0)
    base.hide_render=True; base.hide_viewport=True
# tower ridge
extrude_poly('TowerRidgeBeam',[(-3.35,-.18),(3.35,-.18),(3.35,.18),(-3.35,.18)],RIDGEH+.02,RIDGEH+.30,DARK)
for x in (-3.35,3.35):
    bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=.25,radius2=.03,depth=.9,location=(x,0,RIDGEH+.32)); o=bpy.context.object; o.rotation_euler[1]=math.radians(55)*(1 if x>0 else -1); o.data.materials.append(DARK)

# ground
extrude_poly('GateGround',[(-13,-6),(13,-6),(13,6),(-13,6)],-.12,0.,GRASS)
extrude_poly('GatePath',[(-2.2,-6),(2.2,-6),(2.2,6),(-2.2,6)],0.,.03,STONE)

# root
root=bpy.data.objects.new('CJC_WallGate_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root

# render
def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('RefCam'); cam=bpy.data.objects.new('RefCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(26,-30,16); look_at(cam,(0,0,3.6)); camd.type='ORTHO'; camd.ortho_scale=24
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(18,-20,30)); sun=bpy.context.object; sun.data.energy=3.2; sun.rotation_euler=(math.radians(48),0,math.radians(35))
bpy.ops.object.light_add(type='AREA',location=(-14,-8,14)); ar=bpy.context.object; ar.data.energy=500; ar.data.size=15
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.66,.72,.76,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'
sc.render.filepath=r'C:/Users/18312/GZL1_Project/.dream-loop/cjc_wallgate_r1.png'
bpy.ops.render.render(write_still=True)
# export
bpy.ops.object.select_all(action='DESELECT')
for o in [x for x in bpy.context.scene.objects if x.type=='MESH' or x==root]: o.select_set(True)
path=os.path.join(OUT,'CJC_WallGate_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('GLB',path,os.path.getsize(path))
