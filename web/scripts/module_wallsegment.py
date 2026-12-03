
import bpy, os, random, math
OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass
def mat(n,c,r=.9):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; return m
def tex(n,im):
    m=mat(n,(1,1,1),.9); t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color']); return m
im=bpy.data.images.new('W_Brick',512,512); px=[0]*(512*512*4)
for y in range(512):
    for x in range(512):
        row=y//24; off=(row%2)*32; bx=(x+off)%64; by=y%24; e=(bx<3 or by<2)
        v=random.uniform(.36,.48) if not e else random.uniform(.24,.30); i=(y*512+x)*4; px[i]=v; px[i+1]=v*.99; px[i+2]=v*.94; px[i+3]=1
im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'; BR=tex('W_Brick',im)
tile=mat('W_Tile',(.13,.19,.18),.82); stone=mat('W_Stone',(.19,.19,.18),.92); dark=mat('W_Ridge',(.02,.025,.023),.9)
W,H,T=12,4.2,.9
def mesh(n,v,f,m):
    me=bpy.data.meshes.new(n); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(n,me); bpy.context.collection.objects.link(o); o.data.materials.append(m); return o
def ext(n,pts,z0,z1,m):
    k=len(pts); v=[(x,y,z0) for x,y in pts]+[(x,y,z1) for x,y in pts]; f=[]
    for i in range(k): f.append((i,(i+1)%k,(i+1)%k+k,i+k))
    f.append(tuple(range(k-1,-1,-1))); f.append(tuple(range(k,2*k))); return mesh(n,v,f,m)
ext('Wall',[(-6,-.45),(6,-.45),(6,.45),(-6,.45)],0,H,BR)
for k in range(3):
    z=H-.02+k*.10; d=.62+k*.08; ext('Shoulder',[(-6.05,-d),(6.05,-d),(6.05,d),(-6.05,d)],z,z+.10,BR)
ext('CapBase',[(-6.25,-.72),(6.25,-.72),(6.25,.72),(-6.25,.72)],H+.28,H+.38,stone)
for s in (-1,1):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,s*.34,H+.52),rotation=(s*.36,0,0)); o=bpy.context.object; o.scale=(12.5,.8,.12); o.data.materials.append(tile)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,H+.7)); o=bpy.context.object; o.scale=(12.6,.2,.14); o.data.materials.append(dark)
root=bpy.data.objects.new('WallSegRoot',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root
bpy.ops.object.select_all(action='SELECT'); path=os.path.join(OUT,'CJC_WallSegment_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True); print('WALL GLB',os.path.getsize(path))
