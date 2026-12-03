
import bpy, os, math
ROOT=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT,'CJC_WallGate_Module.glb'))
for o in list(bpy.context.scene.objects):
    if o.name.startswith(('GateLeaf','GateBar','ArchLower','ArchTop')):
        bpy.data.objects.remove(o,do_unlink=True)
# passage floor, slightly above street
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,.10)); o=bpy.context.object; o.name='GatePassageFloor'; o.scale=(3.2,1.2,.18)
m=bpy.data.materials.new('GatePassageStone'); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value=(.32,.31,.28,1); b.inputs['Roughness'].default_value=.9; o.data.materials.append(m)
# warm gate lanterns
for x in (-2.2,2.2):
    bpy.ops.object.light_add(type='POINT',location=(x,0,3.2)); l=bpy.context.object; l.data.energy=90; l.data.color=(1.0,.62,.30)
root=bpy.data.objects.new('CJC_WallGate_Interior_Root',None); bpy.context.collection.objects.link(root)
for ob in [x for x in bpy.context.scene.objects if x.type=='MESH']: ob.parent=root; ob.select_set(True)
bpy.context.view_layer.objects.active=root; root.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT,'CJC_WallGate_Interior_Module.glb'),export_format='GLB',use_selection=True,export_yup=True)
print('GATE INTERIOR DONE')
