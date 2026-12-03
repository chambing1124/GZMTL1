
import bpy, os, math
from mathutils import Vector
OUT=r"C:/Users/18312/GZL1_Project/.dream-loop"
DIR=r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
files=['Chenjiaci','Guangxiao','Martyrs','Tianhuan','Steel','Dongshan']
for f in files:
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DIR,f+'.glb'))
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
    # bounds
    mn=Vector((1e9,1e9,1e9)); mx=Vector((-1e9,-1e9,-1e9))
    for o in objs:
        for c in o.bound_box:
            w=o.matrix_world @ Vector(c)
            mn.x=min(mn.x,w.x); mn.y=min(mn.y,w.y); mn.z=min(mn.z,w.z)
            mx.x=max(mx.x,w.x); mx.y=max(mx.y,w.y); mx.z=max(mx.z,w.z)
    ctr=(mn+mx)/2; size=(mx-mn)
    # camera 3/4
    cam_data=bpy.data.cameras.new('cam'); cam=bpy.data.objects.new('cam',cam_data); bpy.context.collection.objects.link(cam)
    cam.location=(ctr.x-size.x*0.9, ctr.y-size.y*0.95, ctr.z+max(size.z,size.x)*0.75)
    d=ctr-cam.location
    cam.rotation_euler=d.to_track_quat('-Z','Y').to_euler()
    cam_data.lens=52
    bpy.context.scene.camera=cam
    # light
    bpy.ops.object.light_add(type='SUN', location=(ctr.x+30,ctr.y-30,ctr.z+50))
    sun=bpy.context.object; sun.data.energy=3.0; sun.rotation_euler=(math.radians(45),0,math.radians(35))
    bpy.ops.object.light_add(type='AREA', location=(ctr.x-20,ctr.y-10,ctr.z+20))
    ar=bpy.context.object; ar.data.energy=800; ar.data.size=30
    # world
    world=bpy.data.worlds.get('World') or bpy.data.worlds.new('World'); bpy.context.scene.world=world
    world.use_nodes=True
    bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(0.72,0.78,0.82,1); bg.inputs[1].default_value=1.0
    sc=bpy.context.scene
    try: sc.render.engine='BLENDER_EEVEE_NEXT'
    except: sc.render.engine='BLENDER_WORKBENCH'
    sc.render.resolution_x=900; sc.render.resolution_y=600; sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    sc.render.filepath=os.path.join(OUT,'blender_'+f+'.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED',f,os.path.exists(sc.render.filepath))
print('PREVIEWS DONE')
