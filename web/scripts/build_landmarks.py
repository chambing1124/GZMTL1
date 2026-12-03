
import bpy, math, os

OUT = r"C:/Users/18312/GZL1_Project/web/public/assets/export/landmarks"
os.makedirs(OUT, exist_ok=True)

def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for m in list(bpy.data.materials):
        try: bpy.data.materials.remove(m)
        except: pass

def mat(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m

def box(name, size, loc, m, rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.scale = size; o.data.materials.append(m)
    return o

def cyl(name, r, depth, loc, m, rot=(0,0,0), verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name; o.data.materials.append(m); return o

def roof(name, w, d, h, loc, m, rot_z=0):
    # solid twin slopes: reliable normals and real thickness
    import math
    ang = math.atan2(h, max(0.01, d/2))
    length = math.sqrt((d/2)**2 + h**2) + 0.15
    for i,s in enumerate((-1,1)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(loc[0], loc[1] + s*d/4, loc[2] + h/2), rotation=(-s*ang, 0, rot_z))
        o = bpy.context.object; o.name = name + '_slope' + str(i); o.scale = (w, length, 0.22); o.data.materials.append(m)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(loc[0], loc[1], loc[2]+h), rotation=(0,0,rot_z))
    r = bpy.context.object; r.name = name + '_ridge'; r.scale = (w+0.2, 0.28, 0.18); r.data.materials.append(m); return r

def dome(name, rx, ry, rz, loc, m, seg=32, rings=12, yaw=0):
    verts=[]; faces=[]
    for j in range(rings+1):
        phi = (math.pi/2) * j/rings
        for i in range(seg):
            th = 2*math.pi*i/seg
            verts.append((rx*math.cos(th)*math.cos(phi), ry*math.sin(th)*math.cos(phi), rz*math.sin(phi)))
    for j in range(rings):
        for i in range(seg):
            a=j*seg+i; b=j*seg+(i+1)%seg; c=(j+1)*seg+(i+1)%seg; d=(j+1)*seg+i
            faces.append((a,b,c,d))
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    o.location=loc; o.rotation_euler[2]=yaw; o.data.materials.append(m); return o

def tree(x,y,s=1):
    trunk=mat('trunk',(0.30,0.20,0.12),0.95)
    leaf=mat('leaf',(0.20,0.34,0.17),0.9)
    cyl('trunk',0.35*s,3.5*s,(x,y,1.75*s),trunk,verts=8)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=2.1*s, location=(x,y,4.4*s))
    o=bpy.context.object; o.scale=(1.0,1.0,0.8); o.data.materials.append(leaf)

def export(name):
    # apply scale, weld seams, simple box UVs, consistent normals (QA gate)
    for o in [x for x in bpy.context.scene.objects if x.type=='MESH']:
        bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for o in [x for x in bpy.context.scene.objects if x.type=='MESH']:
        me=o.data
        bm=__import__('bmesh').new(); bm.from_mesh(me)
        __import__('bmesh').ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        __import__('bmesh').ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free(); me.update()
        if not me.uv_layers:
            uv=me.uv_layers.new(name='UVMap')
            # dominant-axis planar projection
            for poly in me.polygons:
                n=poly.normal
                ax=0 if abs(n.x)>=abs(n.y) and abs(n.x)>=abs(n.z) else (1 if abs(n.y)>=abs(n.z) else 2)
                for li in poly.loop_indices:
                    v=me.vertices[me.loops[li].vertex_index].co
                    if ax==0: u,vv=v.y,v.z
                    elif ax==1: u,vv=v.x,v.z
                    else: u,vv=v.x,v.y
                    uv.data[li].uv=(u*0.25+0.5, vv*0.25+0.5)
    # sub-centimetre de-coplanar offsets kill z-fighting between stacked primitives
    import random
    random.seed(17)
    for o in [x for x in bpy.context.scene.objects if x.type=='MESH']:
        o.location.x += random.uniform(-0.02,0.02)
        o.location.y += random.uniform(-0.006,0.006)
        o.location.z += random.uniform(-0.015,0.015)
    bpy.ops.object.select_all(action='SELECT')
    path=os.path.join(OUT, name+'.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True)
    print('EXPORTED', path, os.path.getsize(path))

# ---------- materials common ----------
GREY=(0.52,0.52,0.49); DARKGREY=(0.22,0.25,0.24); GREENROOF=(0.22,0.33,0.29)
RED=(0.55,0.16,0.12); CREAM=(0.82,0.75,0.62); STONE=(0.56,0.55,0.51)
WOOD=(0.35,0.22,0.14); GOLD=(0.60,0.43,0.18); GLASS=(0.22,0.42,0.48)
RUST=(0.40,0.23,0.15); BRICK=(0.48,0.24,0.18); WHITE=(0.86,0.84,0.78)

def guangxiao():
    mg=mat('gx_grey',GREY,.9); mgr=mat('gx_roof',GREENROOF,.8); mw=mat('gx_wood',WOOD,.8)
    mc=mat('gx_cream',CREAM,.9); mr=mat('gx_red',RED,.75); ml=mat('gx_leaf',(0.20,0.34,0.17),.9)
    # enclosure
    box('wall_w',(1,48,3),(-35,0,1.5),mg); box('wall_e',(1,48,3),(35,0,1.5),mg)
    # entrance gate (front -Y)
    for x in (-8,-3.2,3.2,8): box('gate_pier',(1.4,3.4,5.2),(x,-22,2.6),mw)
    box('gate_lintel',(19,2.2,1.4),(0,-22,5.0),mr)
    roof('gate_roof',23,8,2.6,(0,-22,5.6),mgr)
    box('gate_step',(18,2.4,0.5),(0,-24.0,0.25),mc)
    # main hall
    box('main_hall',(20,12,6.5),(0,0,3.25),mw)
    for x in (-7,-3.5,0,3.5,7): box('main_col',(0.5,0.5,5.8),(x,-6.0,2.9),mr)
    roof('main_roof',23,15,3.2,(0,0,6.5),mgr)
    box('main_plinth',(23,15,0.7),(0,0,0.35),mc)
    # side halls
    for sx in (-18,18):
        box('side_hall',(7,20,5),(sx,0,2.5),mw)
        roof('side_roof',9,22,2.2,(sx,0,5.0),mgr,rot_z=math.pi/2)
        box('side_plinth',(9,22,0.5),(sx,0,0.25),mc)
    # rear hall
    box('rear_hall',(22,8,7),(0,17,3.5),mw)
    roof('rear_roof',25,10,2.8,(0,17,7.0),mgr)
    # pagoda
    px,py=22,12; box('pag_base',(6,6,1.2),(px,py,0.6),mc)
    for i in range(7):
        r=2.4-i*0.23; z=1.2+i*2.2
        cyl('pag_body',r,1.7,(px,py,z+0.85),mr,verts=8)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=r+0.8, radius2=0, depth=0.8, location=(px,py,z+1.9))
        o=bpy.context.object; o.name='pag_roof'; o.data.materials.append(mgr)
    cyl('pag_spire',0.18,2.2,(px,py,1.2+7*2.2+1.4),mat('pag_gold',GOLD,.5,.3),verts=8)
    # courtyards and paths
    mp=mat('gx_path',(0.62,0.55,0.45),.95); mgreen=mat('gx_grass',(0.33,0.44,0.24),.95)
    box('path_axis',(6,34,0.06),(0,-7,0.03),mp)
    for x in (-18,18): box('grass',(10,14,0.05),(x,-7,0.02),mgreen)
    for x,y in [(-25,-16),(25,-16),(-26,4),(26,4),(-14,17),(14,17)]: tree(x,y,1.1)

def chenjiaci():
    mg=mat('cj_grey',(0.58,0.57,0.53),.92); mgr=mat('cj_roof',(0.18,0.25,0.23),.8); mw=mat('cj_wood',(0.28,0.16,0.10),.82)
    mr=mat('cj_red',(0.55,0.14,0.10),.75); mc=mat('cj_cream',(0.80,0.74,0.61),.9); mgreen=mat('cj_grass',(0.30,0.43,0.22),.95)
    # walls
    box('wall_w',(1,40,3.2),(-30,0,1.6),mg); box('wall_e',(1,40,3.2),(30,0,1.6),mg)
    # gate house
    box('gate_base',(22,5,1.0),(0,-19,0.5),mc)
    box('gate_wall',(22,2.4,6.2),(0,-19,4.1),mg)
    box('gate_door',(4.5,0.4,4.6),(0,-20.3,2.6),mr)
    roof('gate_roof',24,7,3.0,(0,-19,7.2),mgr)
    # first courtyard
    box('court1',(18,10,0.05),(0,-12,0.02),mgreen)
    box('mid_hall',(20,7,6.8),(0,-3,3.4),mg)
    roof('mid_roof',22,9,3.0,(0,-3,7.0),mgr)
    for x in (-7,-3,0,3,7): box('mid_door',(1.8,0.4,4.0),(x,-7.0,2.2),mw)
    # second courtyard
    box('court2',(18,9,0.05),(0,4,0.02),mgreen)
    # rear hall
    box('rear_hall',(24,8,7.4),(0,13,3.7),mg)
    roof('rear_roof',26,10,3.2,(0,13,7.4),mgr)
    # side halls and corridors
    for sx in (-22,22):
        box('side_hall',(6,24,6),(sx,0,3.0),mg)
        roof('side_roof',8,26,2.6,(sx,0,6.0),mgr,rot_z=math.pi/2)
        box('corridor',(3,24,3.2),(sx-(4 if sx>0 else -4),0,1.6),mg)
    # side gates and relief panels
    for sx in (-12,12):
        box('side_gate',(6,2,4.2),(sx,-19,2.1),mg)
        roof('side_gate_roof',7,4,1.6,(sx,-19,4.8),mgr)
    for x in (-24,-20,20,24): tree(x,-14,0.8)

def martyrs():
    mg=mat('ls_stone',(0.58,0.58,0.53),.9); mc=mat('ls_cream',(0.80,0.76,0.66),.85)
    mr=mat('ls_red',(0.62,0.17,0.13),.75); mo=mat('ls_orange',(0.72,0.36,0.15),.8)
    mw=mat('ls_white',(0.84,0.82,0.76),.75); mgrass=mat('ls_grass',(0.32,0.45,0.24),.95)
    # gate four piers
    for x in (-11,-4,4,11): box('pier',(1.6,2.2,8.5),(x,-18,4.25),mg)
    box('beam',(24,1.4,1.2),(0,-18,6.6),mr); box('beam2',(24,1.0,0.7),(0,-18,7.4),mg)
    for x in (-7,0,7):
        for i in range(7): box('bar',(0.12,0.12,4.2),(x-2.4+i*0.8,-17.4,2.3),mr)
    # plaza and axis
    box('axis',(7,42,0.06),(0,-4,0.03),mc)
    box('platform',(26,1,0.7),(0,-15,0.35),mc)
    # memorial hall
    box('hall',(14,10,6.4),(0,5,3.2),mw)
    for x in (-4.5,-1.5,1.5,4.5): box('col',(0.6,0.6,5.6),(x,-0.2,2.8),mc)
    roof('hall_roof',17,12,3.0,(0,5,6.4),mc)
    box('entablature',(14,1.2,0.8),(0,0,6.2),mc)
    # pediment triangle
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=8, radius2=0, depth=3.0, location=(0,0,8.0), rotation=(0,0,math.pi/2))
    o=bpy.context.object; o.name='pediment'; o.scale=(1,0.35,1); o.data.materials.append(mc)
    # obelisk
    box('obelisk_base',(7,7,1.5),(0,20,0.75),mg)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=2.4, radius2=0.9, depth=27, location=(0,20,14.5), rotation=(0,0,math.pi/4))
    o=bpy.context.object; o.name='obelisk'; o.data.materials.append(mc)
    cyl('obelisk_tip',0.5,4,(0,20,30),mc,verts=8)
    # pool and gardens
    mp=mat('water',(0.25,0.50,0.57),.1,.25); box('pool',(9,20,0.08),(0,12,0.04),mp)
    for x in (-18,18):
        box('garden',(10,26,0.05),(x,4,0.02),mgrass)
        for y in (-6,8,18): tree(x,y,0.9)

def tianhuan():
    mg=mat('th_white',(0.86,0.85,0.80),.5); mgold=mat('th_gold',(0.62,0.46,0.22),.4,.3)
    mgl=mat('th_glass',(0.25,0.48,0.52),.15,.2); mgreen=mat('th_green',(0.28,0.43,0.23),.9)
    mp=mat('th_pave',(0.66,0.63,0.56),.9)
    # four retail blocks around a plaza
    for ix,sx in enumerate((-15,15)):
        for iy,cy in enumerate((-9,9)):
            box('retail',(16,10,5.6),(sx,cy,2.8),mgl)
            box('roofdeck',(17,11,0.5),(sx,cy,5.8),mgreen)
            # white curved wing canopy
            dome('wing',11,7,3.4,(sx,cy,6.0),mg,yaw=0.3 if sx<0 else -0.3)
            # gold ribs around canopy
            for i in range(3):
                bpy.ops.mesh.primitive_torus_add(major_radius=7.5-i*1.5, minor_radius=0.12, location=(sx,cy,7.0+i*0.9), rotation=(math.pi/2,0,0))
                o=bpy.context.object; o.name='th_rib'; o.scale=(1.25,0.9,1); o.data.materials.append(mgold)
    # central open plaza, steps and pool
    box('plaza',(22,18,0.2),(0,0,0.1),mp)
    box('sunken',(10,8,0.4),(0,0,0.2),mat('th_dark',(0.18,0.22,0.23),.7))
    box('pool',(6,4,0.08),(0,0,0.42),mat('th_water',(0.24,0.48,0.56),.1,.2))
    for x,y in [(-28,-14),(28,-14),(-28,14),(28,14)]: tree(x,y,0.7)
    # entrance pylons
    for x in (-13,13): box('pylon',(0.8,0.8,4.5),(x,-15,2.25),mgold)

def steel():
    mbrick=mat('st_brick',(0.46,0.22,0.16),.9); mrust=mat('st_rust',(0.38,0.22,0.14),.7,.25)
    msteel=mat('st_steel',(0.20,0.21,0.20),.5,.4); mconc=mat('st_concrete',(0.58,0.56,0.50),.9)
    # long workshop
    box('workshop',(30,12,7),(-12,0,3.5),mbrick)
    roof('ws_roof',32,14,2.2,(-12,0,7),msteel)
    for i in range(8):
        box('saw',(2.6,0.2,3.2),(-24+i*3.4,0,8.3),mrust,rot=(0,0.35,0))
    for i in range(6):
        for y in (-5.5,-2.5,0.5,3.5): box('win',(1.8,0.15,1.3),(-22+i*4.0,y,4.2),mat('st_win',(0.10,0.12,0.12),.4))
    # blast furnace + lattice
    fx,fy=10,2
    for sx in (-1,1):
        for sy in (-1,1):
            box('leg',(0.5,0.5,22),(fx+sx*3.2, fy+sy*2.6, 11),msteel,rot=(sy*0.05,0,sx*0.05))
    for z in (4,9,14,19):
        box('brace_x',(7,0.25,0.25),(fx,fy-2.6,z),msteel); box('brace_y',(0.25,5.6,0.25),(fx-3.2,fy,z),msteel)
    cyl('furnace',3.2,16,(fx,fy,9),mrust,verts=16)
    cyl('furnace_top',1.3,5,(fx,fy,19.5),msteel,verts=12)
    box('platform',(7,7,0.4),(fx,fy,17.5),msteel)
    # chimneys
    for x in (18,23):
        cyl('chimney',1.1,30,(x,-6,15),mbrick,verts=16)
        for z in (5,11,17,23): cyl('band',1.25,0.5,(x,-6,z),mconc,verts=16)
    # hot stoves
    for x in (6.5,9.5):
        cyl('stove',2.2,10,(x,-10,5),mrust,verts=16)
        cyl('stove_top',1.2,3,(x,-10,11),msteel,verts=12)
    # conveyor and rail viaduct
    box('conveyor',(26,2.0,2.2),(0,6,6.5),mrust,rot=(0,0,0.42))
    for x in (-10,-4,2,8): box('support',(1,4,1),(x,6,3),mconc)
    for i in range(9): box('rail_pier',(1.0,1.0,5),(-20+i*5,-8,2.5),mconc)
    box('rail_deck',(42,3,0.6),(-2,-8,5.3),msteel)
    # overgrowth
    for x,y in [(-24,-8),(-18,7),(-5,-7),(4,8),(18,4),(24,-2)]: tree(x,y,0.7)

def dongshan():
    mbrick=mat('ds_brick',(0.48,0.22,0.16),.9); mstone=mat('ds_stone',(0.55,0.55,0.50),.85)
    mcream=mat('ds_cream',(0.78,0.72,0.60),.85); mdark=mat('ds_dark',(0.12,0.18,0.20),.35)
    # red brick canted villa
    box('brick_main',(12,10,11),(-6,0,5.5),mbrick)
    box('brick_bay',(5,2.2,11),(-6,-6.2,5.5),mbrick)
    for z in (2.5,6.0,9.0):
        for x in (-10,-7.5,-4.5): box('win',(1.5,0.15,2.0),(x,-5.05,z),mdark)
    box('brick_base',(13,11,1.2),(-6,0,0.6),mstone)
    roof('brick_roof',13,11,1.8,(-6,0,11),mstone)
    # grey stone arcade wing
    box('stone_main',(10,10,11),(7,0,5.5),mstone)
    for z in (2.4,5.6,8.8):
        for x in (3.4,6.0,8.6):
            box('arch_recess',(1.6,1.0,2.2),(x,-5.6,z),mdark)
            bpy.ops.mesh.primitive_torus_add(major_radius=0.9, minor_radius=0.16, location=(x,-5.0,z+1.0), rotation=(math.pi/2,0,0))
            o=bpy.context.object; o.name='arch'; o.data.materials.append(mcream)
            box('balcony',(2.2,1.4,0.25),(x,-4.7,z-1.2),mcream)
    roof('stone_roof',11,11,1.6,(7,0,11),mstone)
    # garden wall and gate
    box('garden_wall',(34,1,1.4),(0,-8,0.7),mcream)
    for x in (-14,14): box('gate_pier',(1.4,1.4,3),(x,-8.8,1.5),mstone)
    for x,y in [(-16,6),(-14,7),(16,6),(18,7)]: tree(x,y,0.8)

models=[('Guangxiao',guangxiao),('Chenjiaci',chenjiaci),('Martyrs',martyrs),('Tianhuan',tianhuan),('Steel',steel),('Dongshan',dongshan)]
for name,fn in models:
    clear()
    fn()
    export(name)
print('ALL DONE')
