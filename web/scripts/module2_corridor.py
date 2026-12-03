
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
    img=bpy.data.images.new('TX_Corridor_Brick',512,512,alpha=True); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            row=y//24; off=(row%2)*32; bx=(x+off)%64; by=y%24
            edge=(bx<3 or by<2); v=random.uniform(.46,.58) if not edge else random.uniform(.30,.36)
            i=(y*512+x)*4; px[i]=v; px[i+1]=v*.99; px[i+2]=v*.94; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

def tile_image():
    img=bpy.data.images.new('TX_Corridor_Tile',512,512,alpha=True); px=[0]*(512*512*4)
    for y in range(512):
        for x in range(512):
            g=abs(((x%32)-16)/16.0); v=.22+.13*g+random.uniform(-.02,.02); band=.035 if y%42<2 else 0
            i=(y*512+x)*4; px[i]=v-band; px[i+1]=v-band; px[i+2]=v-band; px[i+3]=1
    img.pixels=px; img.pack(); img.colorspace_settings.name='sRGB'; return img

BR=texmat('COR_Brick',brick_image(),.9); TILE=texmat('COR_Tile',tile_image(),.82)
RIDGE=mat('COR_Ridge',(.018,.024,.022),.92)
RED=mat('COR_RedTimber',(0.42,.075,.055),.62); DARK=mat('COR_DarkTimber',(.14,.075,.045),.8)
GOLD=mat('COR_Gold',(.58,.40,.13),.45,.35)
STONE=mat('COR_Stone',(.18,.18,.165),.92); GRASS=mat('COR_Grass',(.25,.36,.18),.95)

L=24.0; W=3.0; EAVE=3.2; RIDGEH=4.55; BAY=3.0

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

# floor + low wall on back side
extrude_poly('Floor',[(-12,-1.5),(12,-1.5),(12,1.5),(-12,1.5)],0.0,0.18,STONE)
extrude_poly('LowWall',[(-12,1.10),(12,1.10),(12,1.48),(-12,1.48)],0.18,1.30,BR)
extrude_poly('WallCap',[(-12.1,1.05),(12.1,1.05),(12.1,1.53),(-12.1,1.53)],1.30,1.42,STONE)
# low wall pilasters
for x in (-11.8,-8.8,-5.8,-2.8,0.2,3.2,6.2,9.2,11.8):
    extrude_poly('WallPilaster',[(x-0.14,1.02),(x+0.14,1.02),(x+0.14,1.56),(x-0.14,1.56)],0.18,1.48,STONE)

# columns on open side
xs=[-10.5,-7.5,-4.5,-1.5,1.5,4.5,7.5,10.5]
for x in xs:
    bpy.ops.mesh.primitive_cylinder_add(vertices=14,radius=.19,depth=3.0,location=(x,-1.15,1.68)); o=bpy.context.object; o.name='CorCol'; o.data.materials.append(RED)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14,radius=.27,depth=.2,location=(x,-1.15,1.78)); o=bpy.context.object; o.name='CorBase'; o.data.materials.append(STONE)
# beams both sides
extrude_poly('BeamFront',[(-11.4,-1.4),(11.4,-1.4),(11.4,-0.95),(-11.4,-0.95)],2.95,3.22,RED)
extrude_poly('BeamBack',[(-11.4,0.95),(11.4,0.95),(11.4,1.4),(-11.4,1.4)],2.95,3.22,RED)
# rafters linked
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-1.55,3.15)); raf=bpy.context.object; raf.name='CorRafter'; raf.scale=(.07,.9,.07); raf.data.materials.append(DARK)
for i in range(29):
    x=-11.6+i*.83; c=raf.copy(); c.data=raf.data; bpy.context.collection.objects.link(c); c.location=(x,-1.55,3.15)

def roof_z(y):
    t=min(1.0,abs(y)/1.95)
    return EAVE+(RIDGEH-EAVE)*((1-t)**1.25)
ys=[-1.95,-1.6,-1.2,-.7,0,.7,1.2,1.6,1.95]
xs2=[-12+i*.75 for i in range(33)]
verts=[]; faces=[]
for x in xs2:
    for y in ys:
        verts.append((x,y,roof_z(y)))
n=len(ys)
for i in range(len(xs2)-1):
    for j in range(n-1):
        a=i*n+j; b=(i+1)*n+j; c=(i+1)*n+j+1; d=i*n+j+1; faces.append((a,b,c,d))
roof=mesh_obj('CorRoof',verts,faces,TILE)
sol=roof.modifiers.new('th','SOLIDIFY'); sol.thickness=.18; sol.offset=1; bpy.context.view_layer.objects.active=roof; bpy.ops.object.modifier_apply(modifier=sol.name)
# gable ends
for sx in (-12,12):
    v=[(sx,-1.95,EAVE),(sx,1.95,EAVE),(sx,0,RIDGEH)]; f=[(0,1,2)] if sx<0 else [(2,1,0)]; mesh_obj('CorGable',v,f,BR)

def tile_strip(sign):
    ys2=[-1.95+i*.3 for i in range(7)] if sign<0 else [i*.3 for i in range(7)]
    cu=bpy.data.curves.new('CorTileCurve','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=.055; cu.bevel_resolution=2; cu.fill_mode='FULL'
    sp=cu.splines.new('POLY'); sp.points.add(len(ys2)-1)
    for j,y in enumerate(ys2): sp.points[j].co=(0,y,roof_z(y)+.22,1)
    ob=bpy.data.objects.new('CorTileStrip',cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob=bpy.context.object; ob.data.materials.append(TILE); return ob
front=tile_strip(-1); back=tile_strip(1)
for sign,base in [(-1,front),(1,back)]:
    for i in range(86):
        x=-11.9+i*.28; c=base.copy(); c.data=base.data; bpy.context.collection.objects.link(c); c.location=(x,0,0)
    base.hide_render=True; base.hide_viewport=True
# end interface: portal frames and 0.35m insertion collar
for sx in (-12.0,12.0):
    for y in (-1.35,1.25):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.22,depth=3.1,location=(sx,y,1.75)); o=bpy.context.object; o.name='EndPost'; o.data.materials.append(RED)
        bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.3,depth=.18,location=(sx,y,1.86)); o=bpy.context.object; o.name='EndPostBase'; o.data.materials.append(STONE)
    extrude_poly('EndBeam',[(sx-.18,-1.55),(sx+.18,-1.55),(sx+.18,1.45),(sx-.18,1.45)],2.95,3.26,RED)
    # open portal collar: two jambs + head only, no filled panel
    for yy in (-1.45,1.35):
        extrude_poly('EndCollarJamb',[(sx+(.18 if sx>0 else -.42),yy-.09),(sx+(.42 if sx>0 else -.18),yy-.09),(sx+(.42 if sx>0 else -.18),yy+.09),(sx+(.18 if sx>0 else -.42),yy+.09)],0.18,3.0,DARK)
    extrude_poly('EndCollarHead',[(sx+(.18 if sx>0 else -.42),-1.54),(sx+(.42 if sx>0 else -.18),-1.54),(sx+(.42 if sx>0 else -.18),1.44),(sx+(.18 if sx>0 else -.42),1.44)],2.82,3.0,DARK)
    extrude_poly('EndPlinth',[(sx+(.0 if sx>0 else -.55),-1.5),(sx+(.55 if sx>0 else 0),-1.5),(sx+(.55 if sx>0 else 0),1.5),(sx+(.0 if sx>0 else -.55),1.5)],0.0,0.18,STONE)
    extrude_poly('EndWallCap',[(sx+(.18 if sx>0 else -.52),1.02),(sx+(.52 if sx>0 else -.18),1.02),(sx+(.52 if sx>0 else -.18),1.58),(sx+(.18 if sx>0 else -.52),1.58)],1.3,1.46,STONE)
    # 穿枋 and 斗拱 at the end portal
    for z in (2.18,2.48):
        extrude_poly('EndTieBeam',[(sx-.12,-1.45),(sx+.12,-1.45),(sx+.12,1.35),(sx-.12,1.35)],z-0.09,z+0.09,DARK)
    for y in (-1.35,1.25):
        for k in range(3):
            w=.55-k*.1
            extrude_poly('Dougong',[(sx+(.18 if sx>0 else -.18-w),y-w/2),(sx+(.18+w if sx>0 else -.18),y-w/2),(sx+(.18+w if sx>0 else -.18),y+w/2),(sx+(.18 if sx>0 else -.18-w),y+w/2)],2.58+k*.14,2.68+k*.14,RED if k%2 else DARK)
        for k in range(3):
            ax=sx+(.55 if sx>0 else -.55)
            extrude_poly('DougongArm',[(min(sx,ax),y-.08-k*.03),(max(sx,ax),y-.08-k*.03),(max(sx,ax),y+.08+k*.03),(min(sx,ax),y+.08+k*.03)],2.56+k*.14,2.66+k*.14,DARK if k%2 else RED)
        # angled 雀替
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sx+(.28 if sx>0 else -.28),y,2.35)); o=bpy.context.object; o.name='QueTi'; o.scale=(.5,.12,.16); o.rotation_euler[1]=math.radians(18)*(1 if sx>0 else -1); o.data.materials.append(DARK)
# ridge
# continuous dark ridge beam under the caps
extrude_poly('CorRidgeBeam',[(-12.4,-.32),(12.4,-.32),(12.4,.32),(-12.4,.32)],RIDGEH+.04,RIDGEH+.42,RIDGE)
for i in range(7):
    x=-10.5+i*3.5
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,0,RIDGEH+.16)); o=bpy.context.object; o.name='CorRidgeSeg'; o.scale=(1.85,.24,.30); o.data.materials.append(RIDGE)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6,radius=.13,depth=.42,location=(x,0,RIDGEH+.42)); o=bpy.context.object; o.name='CorRidgeKnob'; o.data.materials.append(RIDGE)
for s,sx in ((-1,-12.15),(1,12.15)):
    # continuous upturned ridge sweep, three rising segments
    pts=[(sx,0,RIDGEH+.12),(sx+s*.28,0,RIDGEH+.28),(sx+s*.52,0,RIDGEH+.58),(sx+s*.72,0,RIDGEH+.92),(sx+s*.88,0,RIDGEH+1.18)]
    cu=bpy.data.curves.new('RidgeSweep','CURVE'); cu.dimensions='3D'; cu.resolution_u=3; cu.bevel_depth=.18; cu.bevel_resolution=2; cu.fill_mode='FULL'
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for i,pt in enumerate(pts): sp.bezier_points[i].co=pt; sp.bezier_points[i].handle_left_type='AUTO'; sp.bezier_points[i].handle_right_type='AUTO'
    ob=bpy.data.objects.new('CorRidgeSweep',cu); bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob=bpy.context.object; ob.data.materials.append(RIDGE)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=.17,location=(sx+s*.88,0,RIDGEH+1.18)); o=bpy.context.object; o.name='RidgePearl'; o.data.materials.append(GOLD)
    bpy.ops.mesh.primitive_cube_add(size=1,location=(sx,0,RIDGEH+.12)); o=bpy.context.object; o.name='CorRidgeEnd'; o.scale=(.65,.34,.40); o.data.materials.append(RIDGE)
    for i in range(3):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(sx+s*(.28+i*.22),0,RIDGEH+.35+i*.28)); o=bpy.context.object; o.name='RidgeSweepBlock'; o.scale=(.35,.26,.18); o.rotation_euler[1]=s*0.35; o.data.materials.append(RIDGE)

# ground
extrude_poly('CorGround',[(-15,-6),(15,-6),(15,6),(-15,6)],-.12,0.,GRASS)
extrude_poly('CorPath',[(-12.5,-4.0),(12.5,-4.0),(12.5,-1.2),(-12.5,-1.2)],0.,.02,STONE)

# root
root=bpy.data.objects.new('CJC_Corridor_Root',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root

# render
def look_at(o,t):
    d=Vector(t)-o.location; o.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('RefCam'); cam=bpy.data.objects.new('RefCam',camd); bpy.context.collection.objects.link(cam)
cam.location=(30,-32,18); look_at(cam,(0,0,2.4)); camd.type='ORTHO'; camd.ortho_scale=30
bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='SUN',location=(20,-20,30)); sun=bpy.context.object; sun.data.energy=3.2; sun.rotation_euler=(math.radians(48),0,math.radians(35))
bpy.ops.object.light_add(type='AREA',location=(-12,-10,14)); ar=bpy.context.object; ar.data.energy=500; ar.data.size=16
world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world; world.use_nodes=True
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.66,.72,.76,1); bg.inputs[1].default_value=1.
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=1400; sc.render.resolution_y=900; sc.render.resolution_percentage=100; sc.render.image_settings.file_format='PNG'
sc.render.filepath=r'C:/Users/18312/GZL1_Project/.dream-loop/cjc_corridor_r1.png'
bpy.ops.render.render(write_still=True)
# export
bpy.ops.object.select_all(action='DESELECT')
for o in [x for x in bpy.context.scene.objects if x.type=='MESH' or x==root]: o.select_set(True)
path=os.path.join(OUT,'CJC_Corridor_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True)
print('GLB',path,os.path.getsize(path))
