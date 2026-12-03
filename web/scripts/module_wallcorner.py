
import bpy, os, random, math
OUT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    try: bpy.data.materials.remove(m)
    except: pass
def mat(n,c,r=.9):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=next(x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; return m
im=bpy.data.images.new('C_Brick',256,256); px=[0]*(256*256*4)
for y in range(256):
    for x in range(256):
        row=y//24; off=(row%2)*32; bx=(x+off)%64; by=y%24; e=(bx<3 or by<2)
        v=random.uniform(.36,.48) if not e else random.uniform(.24,.30); i=(y*256+x)*4; px[i]=v; px[i+1]=v*.99; px[i+2]=v*.94; px[i+3]=1
im.pixels=px; im.pack(); im.colorspace_settings.name='sRGB'
BR=mat('C_BrickMat',(1,1,1),.9); t=BR.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; bs=next(n for n in BR.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); BR.node_tree.links.new(t.outputs[0],bs.inputs['Base Color'])
STONE=mat('C_Stone',(.19,.19,.18),.92); TILE=mat('C_Tile',(.13,.19,.18),.82); RIDGE=mat('C_Ridge',(.02,.025,.023),.9)
def box(n,sx,sy,sz,z0,z1,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,(z0+z1)/2)); o=bpy.context.object; o.name=n; o.scale=(sx,sy,z1-z0); o.data.materials.append(m); return o
box('CornerBase',1.5,1.5,.35,0,.35,STONE)
box('CornerShaft',1.25,1.25,3.8,.35,4.15,BR)
box('CornerBand',1.45,1.45,.18,4.15,4.33,STONE)
# pyramidal cap
bpy.ops.mesh.primitive_cone_add(vertices=4,radius1=1.05,radius2=.05,depth=.55,location=(0,0,4.6)); o=bpy.context.object; o.rotation_euler[2]=math.pi/4; o.data.materials.append(TILE)
bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=4,radius=.12,location=(0,0,4.92)); o=bpy.context.object; o.data.materials.append(RIDGE)
root=bpy.data.objects.new('CornerRoot',None); bpy.context.collection.objects.link(root)
for o in [x for x in bpy.context.scene.objects if x.type=='MESH']: o.parent=root
bpy.ops.object.select_all(action='SELECT'); path=os.path.join(OUT,'CJC_WallCorner_Module.glb'); bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_yup=True); print('CORNER',os.path.getsize(path))
