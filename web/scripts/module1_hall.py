
import bpy, bmesh, math, os, random
from mathutils import Vector

OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(name, color, rough=.8, metal=0.0):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes=True
    nt=m.node_tree; b=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if not b:
        b=nt.nodes.new('ShaderNodeBsdfPrincipled'); o=next((n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'),None) or nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0],o.inputs['Surface'])
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    return m

def tex_mat(name, img, rough=.85):
    m=mat(name,(1,1,1),rough); nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; t.interpolation='Linear'
    nt.links.new(t.outputs['Color'],b.inputs['Base Color']); return m

def brick_image():
    img=bpy.data.images.new('TX_CJC_Brick',512,512,alpha=True)
    px=[0]*(512*512*4); mortar=(0.52,0.52,0.49)
    for y in range(512):
        for x in range(512):
            row=y//24; off=(row%2)*32
            bx=(x+off)%64; by=y%24
            edge=(bx<3 or by<2)
            v=random.uniform(0.38,0.50) if not edge else random.uniform(0.28,0.34)
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*0.99; px[i+2]=v*0.94; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

def tile_image():
    img=bpy.data.images.new('TX_CJC_Tile',512,512,alpha=True)
    px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            groove=abs(((x%32)-16)/16.0)
            v=0.25+0.13*groove+random.uniform(-0.02,0.02)
            band=0.04 if (y%42<2) else 0
            i=(y*512+x)*4; px[i]=v-band; px[i+1]=v-band; px[i+2]=v-band; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

BR=tex_mat('CJC_GreyBrick',brick_image(),.9)
TILE=tex_mat('CJC_Tile',tile_image(),.82)
RED=mat('CJC_RedTimber',(0.42,0.075,0.055),.62)
DARK=mat('CJC_DarkTimber',(0.14,0.075,0.045),.8)
STONE=mat('CJC_Stone',(0.18,0.18,0.165),.92)
GRASS=mat('CJC_Grass',(0.25,0.36,0.18),.95)
RIDGE=mat('CJC_RidgeClay',(0.035,0.042,0.040),.88)
RIDGE2=mat('CJC_RidgeClay2',(0.30,0.16,0.10),.82)
GOLD=mat('CJC_Gold',(0.55,0.38,0.14),.45,.35)

W,H,D=24.0,12.0,6.5
EAVE=6.5; RIDGEH=10.4; PORCH=2.0

def mesh_obj(name, verts, faces, m, uv=True):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); ob.data.materials.append(m)
    if uv:
        me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            n=p.normal
            ax=0 if abs(n.x)>=abs(n.y) and abs(n.x)>=abs(n.z) else (1 if abs(n.y)>=abs(n.z) else 2)
            for li in p.loop_indices:
                v=me.vertices[me.loops[li].vertex_index].co
                if ax==0: u,vv=v.y,v.z
                elif ax==1: u,vv=v.x,v.z
                else: u,vv=v.x,v.y
                me.uv_layers[0].data[li].uv=(u*0.42+0.5, vv*0.42+0.5)
    return ob

def extrude_poly(name, pts, z0, z1, m):
    n=len(pts); verts=[(x,y,z0) for x,y in pts]+[(x,y,z1) for x,y in pts]
    faces=[]
    for i in range(n): faces.append((i,(i+1)%n,(i+1)%n+n,i+n))
    faces.append(tuple(range(n-1,-1,-1))); faces.append(tuple(range(n,2*n)))
    ob=mesh_obj(name,verts,faces,m)
    return ob

# ---- plinth ----
plinth_pts=[(-12.6,-8.0),(12.6,-8.0),(12.6,6.6),(-12.6,6.6)]
extrude_poly('Plinth',plinth_pts,0.0,0.45,STONE)
# steps front
for i in range(4):
    y=-8.0-i*0.42; z=0.45-i*0.13
    ob=extrude_poly('Step_%d'%i,[(-3.0,y),(3.0,y),(3.0,y-0.42),(-3.0,y-0.42)],0,z,STONE)

# ---- hall body: closed curve extrusion (front wall at y=-4, back +6) ----
body_pts=[(-12.0,-4.0),(12.0,-4.0),(12.0,6.0),(-12.0,6.0)]
body=extrude_poly('Hall_Body',body_pts,0.45,6.5,BR)

# door / window boolean cutters
def cut_box(name, sx,sy,sz, loc):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name; o.scale=(sx,sy,sz)
    return o
cut=cut_box('DoorCut',3.4,1.2,3.6,(0,-4.0,2.25))
mod=body.modifiers.new('door','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=cut
bpy.context.view_layer.objects.active=body; bpy.ops.object.modifier_apply(modifier=mod.name)
cut.hide_render=True; cut.hide_viewport=True
for x in (-8.0,8.0):
    c=cut_box('WinCut',2.2,1.2,1.5,(x,-4.0,4.0)); mod=body.modifiers.new('win','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=c
    bpy.context.view_layer.objects.active=body; bpy.ops.object.modifier_apply(modifier=mod.name); c.hide_render=True; c.hide_viewport=True
for x in (-12.0,12.0):
    for y in (-1.0,3.0):
        c=cut_box('SideWin',1.2,2.2,1.5,(x,y,4.2)); mod=body.modifiers.new('sw','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=c
        bpy.context.view_layer.objects.active=body; bpy.ops.object.modifier_apply(modifier=mod.name); c.hide_render=True; c.hide_viewport=True

# door frame, leaves, windows
ob=extrude_poly('StoneBand',[(-12.0,-4.18),(12.0,-4.18),(12.0,-3.98),(-12.0,-3.98)],0.45,1.25,STONE)
ob=extrude_poly('StoneBandSideW',[(-12.2,-4.0),(-11.95,-4.0),(-11.95,6.0),(-12.2,6.0)],0.45,1.15,STONE)
ob=extrude_poly('StoneBandSideE',[(11.95,-4.0),(12.2,-4.0),(12.2,6.0),(11.95,6.0)],0.45,1.15,STONE)
for x in (-1.75,1.75):
    ob=extrude_poly('DoorJamb',[(x-0.13,-4.25),(x+0.13,-4.25),(x+0.13,-3.75),(x-0.13,-3.75)],0.45,4.05,RED)
ob=extrude_poly('DoorLintel',[(-1.9,-4.25),(1.9,-4.25),(1.9,-3.75),(-1.9,-3.75)],3.65,4.05,RED)
# door leaves: not exported any more. The 3.4 m doorway stays open so visitors can walk in.

# plaque
pl=extrude_poly('Plaque',[(-1.8,-4.3),(1.8,-4.3),(1.8,-4.24),(-1.8,-4.24)],5.1,6.0,DARK)
pl.data.materials.clear(); pl.data.materials.append(GOLD)

# ---- porch columns and beams ----
for x in (-10.2,-5.1,5.1,10.2):  # no centre column: it would block the 3.4 m doorway
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=0.24,depth=5.9,location=(x,-6.0,0.45+2.95))
    o=bpy.context.object; o.name='PorchCol'; o.data.materials.append(RED)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=0.28,depth=0.22,location=(x,-6.0,0.56))
    o=bpy.context.object; o.name='ColBase'; o.data.materials.append(STONE)
# beams
ob=extrude_poly('PorchBeam',[(-11.0,-6.3),(11.0,-6.3),(11.0,-5.6),(-11.0,-5.6)],5.85,6.4,RED)
for x in (-10.2,-5.1,5.1,10.2):
    ob=extrude_poly('Bracket',[(x-0.45,-6.4),(x+0.45,-6.4),(x+0.45,-5.7),(x-0.45,-5.7)],6.05,6.35,DARK)
# rafters instanced (linked)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0,-6.45,6.25)); raf=bpy.context.object; raf.name='Rafter'; raf.scale=(0.08,1.3,0.08); raf.data.materials.append(DARK)
for i in range(29):
    x=-11.6+i*0.83
    c=raf.copy(); c.data=raf.data; bpy.context.collection.objects.link(c); c.location=(x,-6.45,6.25)

# ---- roof lofted surface (NOT sphere, NOT box+slope) ----
def roof_z(y):
    t=min(1.0,abs(y)/6.9)
    return EAVE + (RIDGEH-EAVE)*((1-t)**1.25)
xs=[-13.0+i*1.0 for i in range(27)]
ys=[-6.9,-6.0,-4.8,-3.2,-1.5,0,1.5,3.2,4.8,6.0,6.9]
verts=[]; faces=[]
for x in xs:
    for y in ys:
        lift=0.55*(abs(x)/13.0)**4*(abs(y)/6.9)**3
        verts.append((x,y,roof_z(y)+lift))
n=len(ys)
for i in range(len(xs)-1):
    for j in range(n-1):
        a=i*n+j; b=(i+1)*n+j; c=(i+1)*n+j+1; d=i*n+j+1
        faces.append((a,b,c,d))
roof=mesh_obj('Roof_Surface',verts,faces,TILE)
sol=roof.modifiers.new('thickness','SOLIDIFY'); sol.thickness=0.24; sol.offset=1
bpy.context.view_layer.objects.active=roof; bpy.ops.object.modifier_apply(modifier=sol.name)

# gable triangles at both ends
for sx in (-12.0,12.0):
    v=[(sx,-6.9,EAVE),(sx,6.9,EAVE),(sx,0,RIDGEH)]
    f=[(0,1,2)] if sx<0 else [(2,1,0)]
    mesh_obj('Gable',v,f,BR)

# ---- tile strips: one strip mesh, linked duplicates across width ----
def tile_strip(sign):
    ys2=[-6.9+i*0.6 for i in range(13)] if sign<0 else [i*0.6 for i in range(13)]
    cu=bpy.data.curves.new('TileCurve','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=0.07; cu.bevel_resolution=2; cu.fill_mode='FULL'
    sp=cu.splines.new('POLY'); sp.points.add(len(ys2)-1)
    for j,y in enumerate(ys2):
        sp.points[j].co=(0,y,roof_z(y)+0.26,1)
    ob=bpy.data.objects.new('TileStrip',cu); bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob=bpy.context.object
    ob.data.materials.append(TILE)
    return ob
front=tile_strip(-1); back=tile_strip(1)
for sign,base in [(-1,front),(1,back)]:
    base.hide_render=False
    for i in range(92):
        x=-12.8+i*0.28
        c=base.copy(); c.data=base.data; bpy.context.collection.objects.link(c); c.location=(x,0,0)
    base.hide_render=True
    base.hide_viewport=True

# ridge caps + sculpt blocks
bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=0.30,depth=26.4,location=(0,0,RIDGEH+0.16),rotation=(0,math.pi/2,0)); cap=bpy.context.object; cap.name='MainRidge'; cap.data.materials.append(RIDGE)
ob=extrude_poly('RidgeBody',[(-13.2,-0.32),(13.2,-0.32),(13.2,0.32),(-13.2,0.32)],RIDGEH+0.18,RIDGEH+0.55,RIDGE)
for x in (-9,-6,-3,0,3,6,9):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,0,RIDGEH+0.42)); o=bpy.context.object; o.name='RidgeBlock'; o.scale=(0.30,0.24,0.28); o.data.materials.append(RIDGE if x%2 else RIDGE2)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=0.14,location=(x,0,RIDGEH+0.66)); o=bpy.context.object; o.data.materials.append(GOLD)
for x in (-10.8,-7.5,-4.2,0,4.2,7.5,10.8):
    bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=0.16,radius2=0.02,depth=0.55,location=(x,0,RIDGEH+0.58)); o=bpy.context.object; o.name='RidgeFin'; o.rotation_euler[1]=0.35; o.data.materials.append(RIDGE2 if x%3 else RIDGE)
# two larger central ridge beasts
for x in (-1.6,1.6):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=0.28,location=(x,0,RIDGEH+0.85)); o=bpy.context.object; o.scale=(1.4,0.55,0.8); o.data.materials.append(RIDGE2)
# gable end ridge ornaments
for sx in (-13,13):
    bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=0.28,radius2=0,depth=0.8,location=(sx,0,RIDGEH+0.3)); o=bpy.context.object; o.data.materials.append(RIDGE)

# ---- ground/courtyard for module presentation ----
extrude_poly('Ground',[(-18,-12),(18,-12),(18,11),(-18,11)],-0.12,0.0,GRASS)
extrude_poly('AxisPath',[(-2.2,-12),(2.2,-12),(2.2,11),(-2.2,11)],0.0,0.04,STONE)

# ---- organize + origin ----
root=bpy.data.objects.new('CJC_Hall_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']:
    o.parent=root
root.location=(0,0,0)

# render camera setup
def look_at(obj,target):
    d=Vector(target)-obj.location; obj.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
cam_data=bpy.data.cameras.new('RefCam'); cam=bpy.data.objects.new('RefCam',cam_data); bpy.context.collection.objects.link(cam)
cam.location=(34,-42,26); look_at(cam,(0,0,4.8)); cam_data.type='ORTHO'; cam_data.ortho_scale=34
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(20,-25,35)); sun=bpy.context.object; sun.data.energy=3.4; sun.rotation_euler=(math.radians(48),0,math.radians(35))
bpy.ops.object.light_add(type='AREA',location=(-15,-10,18)); ar=bpy.context.object; ar.data.energy=600; ar.data.size=18
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(0.66,0.72,0.76,1); bg.inputs[1].default_value=1.0
sc=bpy.context.scene
sc.render.engine='BLENDER_EEVEE'
sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.render.filepath=r'C:/Users/18312/GZL1_Project/.dream-loop/cjc_hall_r1.png'
bpy.ops.render.render(write_still=True)

# export module GLB
bpy.ops.object.select_all(action='DESELECT')
for o in [x for x in bpy.context.scene.objects if x.type=='MESH' or x==root]: o.select_set(True)
path=os.path.join(OUT,'CJC_Hall_Module.glb')
bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('GLB',path,os.path.getsize(path))
print('TRIS',sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type=='MESH'))
