
import bpy, math, os, random
OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass

def mat(n,c,r=.85):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; return m

def brick_tex():
    im=bpy.data.images.new('SIDE_Brick',512,512); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            row=y//24; off=(row%2)*32; bx=(x+off)%64; by=y%24; e=(bx<3 or by<2)
            v=random.uniform(.36,.48) if not e else random.uniform(.24,.30)
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.99; px[i+2]=v*.94; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im
def tile_tex():
    im=bpy.data.images.new('SIDE_Tile',512,512); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            g=abs(((x%32)-16)/16); v=.22+.13*g; band=.03 if y%42<2 else 0
            i=(y*512+x)*4; px[i]=v-band; px[i+1]=v-band; px[i+2]=v-band; px[i+3]=1
    im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; return im
def texmat(n,im):
    m=mat(n,(1,1,1),.9); t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color']); return m
BR=texmat('SIDE_Brick',brick_tex()); TILE=texmat('SIDE_Tile',tile_tex()); RED=mat('SIDE_Red',(.42,.075,.055),.65); DARK=mat('SIDE_Dark',(.10,.06,.04),.8); STONE=mat('SIDE_Stone',(.19,.19,.18),.92); RIDGE=mat('SIDE_Ridge',(.02,.025,.023),.9)
W,D,EAVE,RIDGEH=10.0,8.0,5.2,7.3

def mesh(name,v,f,m):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); o.data.materials.append(m); return o
def extrude(name,pts,z0,z1,m):
    n=len(pts); v=[(x,y,z0) for x,y in pts]+[(x,y,z1) for x,y in pts]; f=[]
    for i in range(n): f.append((i,(i+1)%n,(i+1)%n+n,i+n))
    f.append(tuple(range(n-1,-1,-1))); f.append(tuple(range(n,2*n))); return mesh(name,v,f,m)
# plinth/body
extrude('SidePlinth',[(-5.3,-4.5),(5.3,-4.5),(5.3,4.5),(-5.3,4.5)],0,.42,STONE)
# hollow shell (the old solid box hid every interior): 2.4 x 2.7 m doorway in the front wall
extrude('SideFrontW',[(-5.0,-3.0),(-1.2,-3.0),(-1.2,-2.6),(-5.0,-2.6)],.42,5.2,BR)
extrude('SideFrontE',[(1.2,-3.0),(5.0,-3.0),(5.0,-2.6),(1.2,-2.6)],.42,5.2,BR)
extrude('SideFrontHead',[(-1.2,-3.0),(1.2,-3.0),(1.2,-2.6),(-1.2,-2.6)],3.12,5.2,BR)
extrude('SideBackWall',[(-5.0,4.6),(5.0,4.6),(5.0,5.0),(-5.0,5.0)],.42,5.2,BR)
extrude('SideWallW',[(-5.0,-2.6),(-4.6,-2.6),(-4.6,5.0),(-5.0,5.0)],.42,5.2,BR)
extrude('SideWallE',[(4.6,-2.6),(5.0,-2.6),(5.0,5.0),(4.6,5.0)],.42,5.2,BR)
for x in (-3.6,3.6):
    extrude('SideWindow',[(x-.9,-3.06),(x+.9,-3.06),(x+.9,-2.96),(x-.9,-2.96)],2.5,4.2,DARK)
# columns 3-bay
for x in (-3.7,0,3.7):
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.21,depth=4.6,location=(x,-3.7,2.7)); o=bpy.context.object; o.data.materials.append(RED)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.29,depth=.18,location=(x,-3.7,2.9)); o=bpy.context.object; o.data.materials.append(STONE)
extrude('SideBeam',[(-4.2,-3.95),(4.2,-3.95),(4.2,-3.4),(-4.2,-3.4)],4.85,5.2,RED)
# hip roof (different from the central gable halls)
A=(-5.6,-4.3,EAVE); B=(5.6,-4.3,EAVE); C=(5.6,4.3,EAVE); D=(-5.6,4.3,EAVE)
R1=(-3.1,0,RIDGEH); R2=(3.1,0,RIDGEH)
vv=[A,B,C,D,R1,R2]; ff=[(0,1,5,4),(3,2,5,4),(0,4,3),(1,2,5)]
roof=mesh('SideHipRoof',vv,ff,TILE); sol=roof.modifiers.new('th','SOLIDIFY'); sol.thickness=.16; sol.offset=1; bpy.context.view_layer.objects.active=roof; bpy.ops.object.modifier_apply(modifier=sol.name)
# hip ridges
for p0,p1 in [(A,R1),(B,R2)]:
    cu=bpy.data.curves.new('HipRidge','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.09; cu.fill_mode='FULL'
    sp=cu.splines.new('POLY'); sp.points.add(1); sp.points[0].co=(*p0,1); sp.points[1].co=(*p1,1)
    o=bpy.data.objects.new('HipRidge',cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.data.materials.append(RIDGE)
# front/back tile strips
for sign in (-1,1):
    for i in range(19):
        x=-3.0+i*.33
        cu=bpy.data.curves.new('HipTile','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=.05; cu.fill_mode='FULL'
        sp=cu.splines.new('POLY'); sp.points.add(1)
        sp.points[0].co=(x,sign*4.3,EAVE+.12,1); sp.points[1].co=(x*0.72,0,RIDGEH+.12,1)
        o=bpy.data.objects.new('HipTile',cu); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.data.materials.append(TILE)
# ridge
extrude('SideRidge',[(-3.1,-.16),(3.1,-.16),(3.1,.16),(-3.1,.16)],RIDGEH+.02,RIDGEH+.30,RIDGE)
for sx in (-3.1,3.1):
    bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=.22,radius2=.02,depth=.8,location=(sx,0,RIDGEH+.3)); o=bpy.context.object; o.rotation_euler[1]=math.radians(55)*(1 if sx>0 else -1); o.data.materials.append(RIDGE)
root=bpy.data.objects.new('SideHallRoot',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root
bpy.ops.object.select_all(action='SELECT'); path=os.path.join(OUT,'CJC_SideHall_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True); print('SIDE GLB',os.path.getsize(path))
