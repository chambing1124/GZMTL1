"""Create six editable station exteriors in Blender. Blender 5.3, Shapely 2.1.
blender -b --factory-startup --python-exit-code 1 -P scripts/21_station_districts.py -- [station ...]
Set GZ_CITY_PYTHON to a directory containing Shapely for Blender's Python if needed.
Local X east, Y north, Z up. All dimensions in metres. No scene lighting is exported.
"""
import json
import math
import os
import random
import sys
from pathlib import Path
from collections import defaultdict

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.append(os.environ.get('GZ_CITY_PYTHON', str(ROOT / '.tmp/urban-python')))
from shapely import constrained_delaunay_triangles, make_valid, union_all
from shapely.geometry import Polygon, Point, LineString, box
from shapely.geometry.polygon import orient
from shapely.strtree import STRtree
from shapely import affinity

# Collection = glTF parent node = Three.js material class. Names are what web/src/world/city/cityMaterials.ts matches.
LAYERS = ('glass', 'concrete', 'road', 'water', 'green', 'tree_close', 'tree_billboard', 'props', 'entrance')
# Material name prefix -> class, so the web side can batch-assign finishes by name (see cityMaterials.ts).
def material_class(key):
    if key.startswith('Glass') or key=='Facade_Glass':return 'glass'
    if key in ('Asphalt','Asphalt_Surface','Paving','Paving_Courses','Paint_White','Paint_Amber'):return 'road'
    if key=='Water':return 'water'
    if key in ('Lawn','Planting_Surface'):return 'green'
    if key.startswith('Metal') or key=='Metro_Red':return 'metal'
    if key=='Roof_Plant':return 'rooftop'
    if key.startswith('Roof'):return 'roof'
    if key=='Entrance_Sign':return 'sign'
    if key in ('Tree_Close','Tree_Billboard','Tree_Bark'):return key.lower()
    return 'concrete'
TEX = ROOT/'textures/surfaces'

def load(p): return json.loads(p.read_text(encoding='utf8'))

def polygons(g):
    if g.is_empty: return
    if g.geom_type == 'Polygon': yield orient(g,1)
    elif hasattr(g,'geoms'):
        for p in g.geoms: yield from polygons(p)

def outline(a): return union_all(list(polygons(make_valid(Polygon(a['poly'],a.get('holes',[]))))))

def largest(g): return max(polygons(g),key=lambda p:p.area,default=Polygon())

def ring(p): return list(p.exterior.coords)[:-1]

def pair(v): return zip(v,v[1:]+v[:1])

def color(hexcode):
    values=bytes.fromhex(hexcode)
    return [((c/255+.055)/1.055)**2.4 if c>10 else c/3294.6 for c in values]+[1]

M={}; layers={}; parents={}

def material(name,hexcode,rough=.8,metal=0,tex=None):
    cls=material_class(name);label=cls if cls.startswith('tree') else cls+'_'+name.lower()
    m=bpy.data.materials.new(label);m.diffuse_color=color(hexcode);m.use_nodes=True;m['city_class']=cls
    bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=m.diffuse_color
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    if tex:
        node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=bpy.data.images.load(str(TEX/(tex+'.png')),check_existing=True)
        # Texture already includes the albedo. No AO, emissive or baked light maps.
        m.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
    M[name]=m;return m

def palette():
    for name,hexcode,r,m in [
      ('Stone_Granite','acaaa1',.82,0),('Stone_Limestone','d6caba',.84,0),('Concrete','b5b6ae',.89,0),
      ('Render_Ivory','e1d6c0',.86,0),('Render_Sage','b2bbad',.87,0),('Brick_Russet','995645',.9,0),
      ('Brick_Ochre','b77a5e',.9,0),('Brick_Grey','858c84',.94,0),('Metal_Bronze','65594c',.42,.55),
      ('Metal_Silver','aeb9b8',.35,.65),('Metal_Verdigris','486760',.51,.4),('Metal_Charcoal','424c50',.46,.5),
      ('Glass_Teal','598487',.19,.42),('Glass_Smoke','405965',.23,.32),('Glass_Sky','7c9cab',.21,.48),
      ('Roof_Slate','626e6e',.85,0),('Roof_Tile','925f4e',.88,0),('Roof_Gravel','8a8c80',.94,0),
      ('Paving','b5ae9e',.92,0),('Asphalt','54595b',.95,0),('Paint_White','e3dfc8',.83,0),('Paint_Amber','d9ab51',.82,0),
      ('Water','527b7d',.22,.18),('Lawn','738567',.95,0),('Bark','6c5b47',.91,0),('Leaves_Shade','436a54',.96,0),
      ('Leaves_Mid','65835a',.94,0),('Leaves_Light','849766',.94,0),('Timber','705540',.78,0),('Metro_Red','ac343a',.56,.12),
      ('Glass_Shop','3f5560',.2,.3),('Roof_Plant','9a9d98',.7,.2)]: material(name,hexcode,r,m)
    for name,t in [('Facade_Res','T_Fac_ResTile'),('Facade_Old','T_Fac_OldRes'),('Facade_Office','T_Fac_Commercial'),('Facade_Glass','T_Fac_Glass')]:
        material(name,'c0c6bf',.31 if 'Glass' in name else .84,.35 if 'Glass' in name else 0,t)

class Mesh:
    def __init__(self):
        self.v=[]; self.faces=[]; self.mats=[]; self.uv=[]; self.ids={}
    def face(self,pts,mat,uv=None):
        ids=[]; uvs=[]
        for j,p in enumerate(pts):
            v=tuple(round(float(c),5) for c in p)
            i=self.ids.get(v)
            if i is None: i=len(self.v);self.ids[v]=i;self.v.append(v)
            if i not in ids:
                ids.append(i);uvs.append(uv[j] if uv else (v[0]/4,v[1]/4))
        if len(ids)<3: return
        a,b,c=[Vector(self.v[i]) for i in ids[:3]]
        if (b-a).cross(c-a).length_squared < 1e-12: return
        if uv is None:
            normal=(b-a).cross(c-a);axis=max(range(3),key=lambda j:abs(normal[j]));axes=[j for j in range(3) if j!=axis];uvs=[(self.v[i][axes[0]]/3,self.v[i][axes[1]]/3) for i in ids]
        self.faces.append(ids);self.mats.append(mat);self.uv.extend(uvs)
    def cap(self,g,z,mat):
        for p in polygons(g):
            for tri in constrained_delaunay_triangles(p).geoms:
                self.face([(x,y,z) for x,y in ring(orient(tri,1))],mat)
    def skin(self,g,z0,z1,mat):
        for p in polygons(g):
            for r in [p.exterior,*p.interiors]:
                coords=list(r.coords)
                for a,b in zip(coords,coords[1:]):
                    w=math.dist(a,b)/7.2
                    self.face([(*a,z0),(*b,z0),(*b,z1),(*a,z1)],mat,[(0,z0/6.4),(w,z0/6.4),(w,z1/6.4),(0,z1/6.4)])
    def box(self,x,y,z,w,d,h,mat,angle=0):
        co,si=math.cos(angle),math.sin(angle)
        xy=[(x+co*u-si*v,y+si*u+co*v) for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
        self.face([(*p,z+h) for p in xy],mat)
        self.face([(*p,z) for p in reversed(xy)],mat)
        for a,b in pair(xy):self.face([(*a,z),(*b,z),(*b,z+h),(*a,z+h)],mat,[(0,0),(math.dist(a,b),0),(math.dist(a,b),h),(0,h)])
    def beam(self,a,b,r,mat,sides=6,r2=None):
        a,b=Vector(a),Vector(b);axis=b-a
        if axis.length<.001:return
        axis.normalize();u=axis.orthogonal().normalized();v=axis.cross(u);lo=[];hi=[]
        for j in range(sides):
            n=u*math.cos(math.tau*j/sides)+v*math.sin(math.tau*j/sides);lo.append(a+r*n);hi.append(b+(r if r2 is None else r2)*n)
        self.face(lo[::-1],mat);self.face(hi,mat)
        for j in range(sides): k=(j+1)%sides;self.face([lo[j],lo[k],hi[k],hi[j]],mat)
    def object(self,name,layer):
        if not self.faces:return None
        if layer=='building':
            # One lot = two objects: curtain wall + glazing in 'glass', everything else in 'concrete'.
            parts={'glass':Mesh(),'concrete':Mesh()}
            for f,mat,uvs in zip(self.faces,self.mats,self.loop_uvs()):
                parts['glass' if material_class(mat)=='glass' else 'concrete'].face([self.v[i] for i in f],mat,uvs)
            objs=[parts[k].object(name+('_glass' if k=='glass' else ''),k) for k in parts]
            return next((o for o in reversed(objs) if o),None)
        me=bpy.data.meshes.new(name);me.from_pydata(self.v,[],self.faces);me.update()
        used=list(dict.fromkeys(self.mats));indexes={s:i for i,s in enumerate(used)}
        for m in used:me.materials.append(M[m])
        me.polygons.foreach_set('material_index',[indexes[m] for m in self.mats]);uv=me.uv_layers.new(name='MetricUV');uv.uv.foreach_set('vector',[v for q in self.uv for v in q]);
        o=bpy.data.objects.new(name,me);layers[layer].objects.link(o);o.parent=parents[layer];return o

def _loop_uvs(self):
    k=0
    for f in self.faces:
        yield self.uv[k:k+len(f)];k+=len(f)
Mesh.loop_uvs=_loop_uvs

class Front:
    def __init__(self,a,b):
        self.a=a;self.length=math.dist(a,b);self.tx=(b[0]-a[0])/self.length;self.ty=(b[1]-a[1])/self.length;self.angle=math.atan2(self.ty,self.tx)
    def at(self,s,out):return (self.a[0]+s*self.tx+out*self.ty,self.a[1]+s*self.ty-out*self.tx)
    def box(self,m,s,out,z,w,d,h,mat):m.box(*self.at(s,out),z,w,d,h,mat,self.angle)

def hip(m,p,z,mat):
    # A ridge field clipped to the actual footprint keeps eaves inside the plot.
    rect=ring(p.minimum_rotated_rectangle);a,b=max(pair(rect),key=lambda ab:math.dist(*ab));f=Front(a,b)
    local=affinity.rotate(p,-math.degrees(f.angle),origin=(0,0));x0,y0,x1,y1=local.bounds
    mid=(y0+y1)/2;rise=min(3.4,(y1-y0)*.265)
    def height(x,y):return z+rise*(1-abs((y-mid)/max(.01,(y1-y0)/2)))
    for part in [local.intersection(box(x0-1,y0-1,x1+1,mid)),local.intersection(box(x0-1,mid,x1+1,y1+1))]:
        for face in polygons(part):
            for tri in constrained_delaunay_triangles(face).geoms:
                pts=[]
                for x,y in ring(orient(tri,1)):
                    pts.append((x*f.tx-y*f.ty,x*f.ty+y*f.tx,height(x,y)))
                m.face(pts,mat)
    for a,b in pair(ring(p)):
        # Close the gable beneath each roof plane, splitting any edge at the ridge.
        points=[a,b];ya=-a[0]*f.ty+a[1]*f.tx;yb=-b[0]*f.ty+b[1]*f.tx
        if (ya-mid)*(yb-mid)<0:
            t=(mid-ya)/(yb-ya);points.insert(1,(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])))
        for c,d in zip(points,points[1:]):
            hd=height(0,-d[0]*f.ty+d[1]*f.tx);hc=height(0,-c[0]*f.ty+c[1]*f.tx)
            m.face([(*c,z),(*d,z),(*d,hd),(*c,hc)],'Render_Ivory')


def band(m,p,z,width,height,mat):
    inner=p.buffer(-width,join_style='mitre');m.cap(p.difference(inner),z+height,mat);m.skin(p,z,z+height,mat);
    for hole in polygons(inner):
        for a,b in pair(ring(hole)):m.face([(*b,z),(*a,z),(*a,z+height),(*b,z+height)],mat)

def build_lot(key,b,spawns,featured):
    site=largest(outline(b));upper=largest(outline(b['upper']));crown=largest(outline(b['crown']))
    if min(site.area,upper.area,crown.area)<3:return
    rng=random.Random(b['id']); h=max(4.6,b['h']);hero=b['id'] in featured
    near=min(site.distance(q) for q in spawns)<106 or hero
    villa=key=='DSK' and (h<=18 or featured.get(b['id']) in ['Dongshan_Villa','Tung_Shan_Church']);old=key in ['CJC','XMK'] and h<=27
    shed=key=='XL' and (b['id']==102832618 or (site.area>1900 and h<=14))
    office=(key=='TYXL' and h>55) or b['style']=='glass';m=Mesh()
    wall='Facade_Glass' if office else ('Facade_Old' if old else 'Facade_Office' if h>42 else 'Facade_Res')
    plaster=rng.choice(['Render_Ivory','Render_Sage','Stone_Limestone']);brick=rng.choice(['Brick_Russet','Brick_Ochre']);glass=rng.choice(['Glass_Teal','Glass_Smoke','Glass_Sky'])
    plinth=min(5.8 if office else 3.85,h*.41);top=h-min(h*.18,8 if office else 3.6)
    # Recess the ground-floor envelope and carry the upper floor on street-facing piers.
    arcade=(old or villa or hero) and site.area>110
    base=largest(site.buffer(-1.45,join_style='bevel')) if arcade else site
    if base.area<40:base=site
    m.skin(base,.015,plinth,'Stone_Granite' if not villa else brick);m.cap(site.difference(upper),plinth,'Roof_Gravel')
    if arcade: m.cap(site.difference(base),plinth-.14,'Stone_Limestone');m.skin(site,plinth-.18,plinth,'Stone_Limestone')
    m.skin(upper,plinth,top,brick if villa and near else wall);m.cap(upper.difference(crown),top,'Roof_Gravel');m.skin(crown,top,h,brick if villa and near else wall)
    if villa or b['style']=='lingnan':hip(m,crown,h,'Roof_Tile' if villa else 'Roof_Slate')
    else:m.cap(crown,h,'Roof_Surface');band(m,crown,h,.24,.38,'Metal_Silver' if office else 'Stone_Granite')
    for a,end in pair(ring(site)):
        if math.dist(a,end)<5:continue
        f=Front(a,end); count=max(1,int(f.length/(4.3 if near else 7)));step=f.length/count
        if not near:continue
        for j in range(count):
            s=(j+.5)*step
            if arcade:
                f.box(m,s, -.22,0,.48,.52,plinth-.18,'Stone_Limestone');f.box(m,s,-.22,plinth-.67,.87,.70,.47,plaster)
            else:
                f.box(m,s,.036,.42,step*.79,.085,plinth-.84,glass)
                f.box(m,s,.11,.42,.065,.11,plinth-.84,'Metal_Charcoal')
                f.box(m,s,.09,plinth-.85,step*.79,.12,.095,'Metal_Bronze')
    for a,end in pair(ring(upper)):
        length=math.dist(a,end)
        if length<5:continue
        f=Front(a,end)
        if office:
            spacing=5.4 if near else 9.4;count=max(1,int(length/spacing));step=length/count
            for j in range(count):f.box(m,(j+.5)*step,.04,plinth,.25,.45,top-plinth,'Metal_Silver')
            for z in range(int(plinth)+10,int(top)-1,14):f.box(m,length/2,.04,z,length,.28,.42,'Metal_Verdigris')
        elif near and (villa or old):
            floors=max(1,round((top-plinth)/3.25));floor=(top-plinth)/floors;bays=max(1,int(length/3.35));bay=length/bays
            for k in range(floors):
                z=plinth+k*floor;f.box(m,length/2,.04,z,length,.35,.20,'Stone_Limestone')
                if not villa or (not hero and site.area>1300):continue
                for j in range(bays):
                    s=(j+.5)*bay;ww=min(1.55,bay*.59);wh=min(2.15,floor*.73)
                    f.box(m,s,.035,z+.64,ww+.32,.14,wh+.23,'Render_Ivory');f.box(m,s,.14,z+.73,ww,.10,wh,'Glass_Smoke');f.box(m,s,.21,z+.73,.075,.10,wh,'Timber');f.box(m,s,.18,z+.55,ww+.42,.44,.17,'Stone_Limestone')
        elif near and length>13:
            for z in range(int(plinth)+3,int(top),6): f.box(m,length*.50,.12,z,length*.62,.78,.24,'Stone_Limestone')
    if featured.get(b['id']) in ('Revolution_History_Museum','Culture_Gallery'):
        p=crown.representative_point();radius=min(7.5,p.distance(crown.boundary)*.80)
        if radius>1.6:
            m.beam((p.x,p.y,h),(p.x,p.y,h+2.8),radius,'Render_Ivory',16)
            m.beam((p.x,p.y,h+2.8),(p.x,p.y,h+5.4),radius*1.08,'Roof_Slate',16,radius*.68)
            m.beam((p.x,p.y,h+5.4),(p.x,p.y,h+6.5),radius*.68,'Metal_Verdigris',16,.24)
    if old and near:
        a,bend=max(pair(ring(site)),key=lambda ab:math.dist(*ab));front=Front(a,bend);count=max(1,int(front.length/4.3));step=front.length/count
        for j in range(count-1):
            center=(j+1)*step;radius=step*.44
            for k in range(7):
                p0=math.pi*k/7;p1=math.pi*(k+1)/7
                pts=[(*front.at(center+math.cos(t)*radius,-.13),plinth-1.0+math.sin(t)*.78) for t in [p0,p1]]
                m.face([pts[0],pts[1],(pts[1][0],pts[1][1],plinth-.16),(pts[0][0],pts[0][1],plinth-.16)],'Stone_Limestone')
    if not villa and not shed and featured.get(b['id']) not in ('TeeMall','Revolution_History_Museum','Culture_Gallery'):
        p=crown.representative_point();rad=p.distance(crown.boundary);w=min(10,rad*1.05);d=min(7,rad*.96)
        if w>1.1:
            m.box(p.x,p.y,h,w,d,min(3,h*.09),'Metal_Verdigris' if office else 'Concrete');m.box(p.x,p.y,h+min(3,h*.09),w+.18,d+.18,.2,'Roof_Slate')
            # rooftop plant layer: condenser units and (on housing) a water tank beside the plant room
            for j in range(3 if near else 1):
                ux=p.x+(j-1)*1.6+rng.uniform(-.3,.3);uy=p.y-d/2-1.2
                if crown.contains(Point(ux,uy).buffer(.8)):m.box(ux,uy,h,1.1,.8,.9,'Roof_Plant')
            if not office and rad>4:
                tx,ty=p.x+w/2+1.6,p.y
                if crown.contains(Point(tx,ty).buffer(1.2)):m.beam((tx,ty,h),(tx,ty,h+2.1),.95,'Roof_Plant',10)
    if featured.get(b['id'])=='TeeMall':
        q=crown.representative_point();radius=min(24,q.distance(crown.boundary)*.83)
        if radius>4:
            # Faceted glazed atrium on a continuous oval drum, above a terraced retail podium.
            def oval(j,t):
                a=j*math.tau/24;return(q.x+radius*math.cos(a)*t,q.y+radius*.69*math.sin(a)*t)
            for j in range(24):
                a,eave=oval(j,1),oval(j+1,1);c,d=oval(j+1,.65),oval(j,.65)
                m.face([(*a,h),(*eave,h),(*eave,h+1.5),(*a,h+1.5)],'Stone_Limestone');m.face([(*a,h+1.5),(*eave,h+1.5),(*c,h+3.8),(*d,h+3.8)],'Glass_Teal');m.face([(*d,h+3.8),(*c,h+3.8),(q.x,q.y,h+4.25)],'Glass_Sky');m.beam((*a,h+1.52),(*d,h+3.82),.10,'Metal_Silver',4)
    if shed:
        rect=ring(crown.minimum_rotated_rectangle);a,end=max(pair(rect),key=lambda e:math.dist(*e));f=Front(a,end)
        roof=affinity.rotate(crown,-math.degrees(f.angle),origin=(0,0));x0,y0,x1,y1=roof.bounds
        for j in range(1,max(2,int((y1-y0)/11))):
            y=y0+j*11;cross=roof.intersection(LineString([(x0,y),(x1,y)]));lines=[cross] if cross.geom_type=='LineString' else list(getattr(cross,'geoms',[]))
            for ln in lines:
                if ln.length<9:continue
                q=ln.interpolate(.5,normalized=True);cx=q.x*f.tx-q.y*f.ty;cy=q.x*f.ty+q.y*f.tx
                m.box(cx,cy,h+.01,ln.length*.78,3.4,1.3,'Glass_Teal',f.angle);m.box(cx,cy,h+1.31,ln.length*.79,3.65,.22,'Metal_Silver',f.angle)
    if featured.get(b['id'])=='Tung_Shan_Church':
        q=crown.representative_point();r=min(3,q.distance(crown.boundary)*.65)
        if r>1:
            m.box(q.x,q.y,h,r*2,r*2,5,'Brick_Russet');m.beam((q.x,q.y,h+5),(q.x,q.y,h+9),r*1.52,'Roof_Slate',4,.12);m.box(q.x,q.y,h+9,.13,.14,1.45,'Metal_Bronze');m.box(q.x,q.y,h+9.86,.84,.14,.12,'Metal_Bronze')
    label=featured.get(b['id'],str(b['id']));m.object(f'{key}_{label}','building')
    for o in [ob for ob in bpy.data.objects if ob.name in (f'{key}_{label}',f'{key}_{label}_glass')]:o['osm_id']=b['id'];o['place_name']=b['name'];o['zone']=key;o['hero']=hero


def entrance(key,e):
    sp=e['spawn'];a=math.radians(sp['heading']);m=Mesh(); w=5.2;L=11
    dark='Metal_Charcoal';trim='Metal_Verdigris' if key in ['CJC','XMK','LSLY'] else 'Metal_Silver'
    # Local north points out of the stair mouth. Cross frames carry a shallow barrel vault.
    for side in [-1,1]:
        m.box(side*2.58,0,.02,.32,L,.88,'Stone_Granite');m.box(side*2.58,0,.90,.45,L+.1,.12,'Stone_Limestone');
        for y in [-5,-2.5,0,2.5,5]:
            m.box(side*2.54,y,1.02,.17,.22,1.95,dark);m.box(side*2.48,y,2.93,.37,.32,.18,trim)
        for y in [-3.75,-1.25,1.25,3.75]:m.box(side*2.54,y,1.03,.065,2.32,1.15,'Glass_Teal')
        for y in [-4.8,-1.6,1.6,4.8]:m.beam((side*2.52,y,.90),(side*2.24,y,1.15),.045,trim,5)
        m.beam((side*2.24,-5.1,1.15),(side*2.24,5.1,1.15),.057,trim)
    m.box(0,-5.34,0,5.15,.27,1.04,'Stone_Granite')
    profile=[(-2.95,2.99),(-2.83,3.22),(-1.72,3.58),(0,3.77),(1.72,3.58),(2.83,3.22),(2.95,2.99)]
    for (x,z),(xb,zb) in zip(profile,profile[1:]):
        m.face([(x,5.62,z),(x,-5.62,z),(xb,-5.62,zb),(xb,5.62,zb)],'Glass_Sky' if key in ['TYXL','LSLY','XL'] else trim)
        for y in [-5.6,-2.8,0,2.8,5.6]:m.beam((x,y,z+.035),(xb,y,zb+.035),.057,trim,5)
    m.box(0,5.61,3.0,5.98,.28,.25,dark);m.box(0,5.77,3.03,5.94,.04,.085,'Metro_Red')
    m.box(0,5.60,3.15,5.28,.15,1.28,dark)
    m.face([(2.6,5.685,3.16),(-2.6,5.685,3.16),(-2.6,5.685,4.42),(2.6,5.685,4.42)],'Entrance_Sign',[(0,0),(1,0),(1,1),(0,1)])
    # Treads fall away from the public footway; a raised threshold keeps the first tread visible.
    for j in range(12):m.box(0,5.12-j*.33,.16-j*.132-.14,4.73,.33,.14,'Stone_Granite')
    ob=m.object(f'{key}_Entrance_{e["ref"]}', 'entrance');ob.rotation_euler.z=-a;ob.location=(sp['x']-6.2*math.sin(a),sp['y']-6.2*math.cos(a),0);ob['exit_ref']=e['ref'];return ob


def place_streets(tile,plan,station):
    layers_mesh={k:Mesh() for k in ['Pavement','Asphalt','Markings','Kerbs','Quays','Gardens','Water','Bridges','Rails']}
    m=layers_mesh; wells=[]
    for e in station['exits']:
        if not e.get('spawn'):continue
        sp=e['spawn'];ang=math.radians(sp['heading']);p=affinity.rotate(box(-2.44,-5.18,2.44,5.25),-sp['heading'],origin=(0,0));wells.append(affinity.translate(p,sp['x']-6.2*math.sin(ang),sp['y']-6.2*math.cos(ang)))
    void=union_all(wells);wet=union_all([outline(a) for a in tile['areas'] if a['kind']=='water']);h=tile['half']
    m['Pavement'].cap(box(-h,-h,h,h).difference(void.union(wet)),-.035,'Paving')
    for tag,part,z,mat in [('asphalt','Asphalt',.045,'Asphalt_Surface'),('walks','Pavement',.145,'Paving_Courses'),('promenade','Quays',.158,'Paving_Courses'),('gardens','Gardens',.156,'Planting_Surface')]:
        for p in plan[tag]:m[part].cap(outline(p).difference(void),z,mat)
    for a in tile['areas']:
        kind=a['kind']; p=outline(a).difference(void)
        if kind=='water':m['Water'].cap(p,.015,'Water')
        elif kind in ('park','wood','grass','pitch'):m['Gardens'].cap(p.difference(wet),.013,'Lawn')
        elif kind in ('parking','railyard','rail_platform','heritage','sport','plaza'):m['Pavement'].cap(p,.018,'Stone_Granite')
    for pts in plan['curbs']:
        ln=LineString(pts);m['Kerbs'].skin(ln.buffer(.105,cap_style='flat',join_style='bevel'),.045,.16,'Concrete');m['Kerbs'].cap(ln.buffer(.105,cap_style='flat',join_style='bevel'),.16,'Concrete')
    for pts in plan['shore']:
        ln=LineString(pts);geo=ln.buffer(.22,cap_style='flat');m['Quays'].skin(geo,.02,.32,'Stone_Granite');m['Quays'].cap(geo,.32,'Stone_Limestone')
        for a,b in zip(pts,pts[1:]):m['Quays'].beam((*a,1.06),(*b,1.06),.047,'Metal_Verdigris',5)
        for d in range(0,int(ln.length),4):p=ln.interpolate(d);m['Quays'].box(p.x,p.y,.3,.085,.085,.77,'Metal_Charcoal')
    def stripe(f,s,o,length,width,mat,z=.055):
        m['Markings'].face([(*f.at(s+du,o+dv),z) for du,dv in [(-length/2,width/2),(length/2,width/2),(length/2,-width/2),(-length/2,-width/2)]],mat)
    for seg in plan['markings']:
        road=tile['roads'][seg['road']];lanes=max(1 if road['oneway'] else 2,round(road['w']/3.25));acc=0
        for a,b in zip(seg['pts'],seg['pts'][1:]):
            if math.dist(a,b)<.05:continue
            f=Front(a,b)
            for j in range(1,lanes):
                off=road['w']*(j/lanes-.5)
                if not road['oneway'] and j==lanes//2:stripe(f,f.length/2,off,f.length,.16,'Paint_Amber');continue
                start=-(acc%8)
                while start<f.length:
                    lo=max(0,start);hi=min(f.length,start+3)
                    if hi>lo:stripe(f,(lo+hi)/2,off,hi-lo,.14,'Paint_White')
                    start+=8
            acc+=f.length
    for x,y,ang,w,sign,idx in plan['crossings']:
        f=Front((x,y),(x+math.cos(ang),y+math.sin(ang)));off=-w/2+.58
        while off<w/2-.3:stripe(f,0,off,3.25,.43,'Paint_White',.064);off+=.88
        road=tile['roads'][idx];inbound=not road['oneway'] or (sign==1 if road['oneway']=='-1' else sign==-1)
        if inbound:
            span=w if road['oneway'] else w/2; o=0 if road['oneway'] else -sign*w/4
            stripe(f,sign*2.9,o,.3,span-.5,'Paint_White',.066)
            if w>=9:
                stripe(f,sign*7.9,o,2.1,.18,'Paint_White');m['Markings'].face([(*f.at(sign*s,o+v),.066) for s,v in ([(5.7,0),(7.2,.52),(7.2,-.52)] if sign==1 else [(5.7,0),(7.2,-.52),(7.2,.52)])],'Paint_White')
    for i in plan['bridges']:
        r=tile['roads'][i];line=LineString(r['pts']);count=max(2,math.ceil(line.length/4));last=None
        for j in range(count+1):
            d=line.length*j/count;q=line.interpolate(d);v=line.interpolate(min(line.length,d+.1));u=line.interpolate(max(0,d-.1));f=Front(u.coords[0],v.coords[0]);z=.058+min(max(1,r['layer'])*5.3,d*.12 if r.get('ramp0') else 100,(line.length-d)*.12 if r.get('ramp1') else 100)
            pts=[(q.x+f.ty*side*r['w']/2,q.y-f.tx*side*r['w']/2,z) for side in [-1,1]]
            if last:
                m['Bridges'].face([last[0],last[1],pts[1],pts[0]],'Asphalt');
                for a,b in zip(last,pts):m['Bridges'].face([(a[0],a[1],a[2]-.38),(b[0],b[1],b[2]-.38),(b[0],b[1],b[2]+.35),(a[0],a[1],a[2]+.35)],'Concrete')
            if j%8==4 and z>1:m['Bridges'].box(q.x,q.y,0,1.1,1.4,z,'Concrete')
            last=pts
    for r in tile['rails']:
        line=LineString(r['pts']);m['Rails'].cap(line.buffer(1.5,cap_style='flat'),.063,'Roof_Gravel');
        for d in [-.7175,.7175]:m['Rails'].cap(line.offset_curve(d).buffer(.042,cap_style='flat'),.17,'Metal_Silver')
    for r in tile['roads']:
        if r['hw']=='waterway':m['Water'].cap(LineString(r['pts']).buffer(r['w']/2),.023,'Water')
    for n,mesh in m.items():mesh.object(n,'water' if n=='Water' else 'green' if n=='Gardens' else 'road')
    return void


def ellipsoid(m,c,r,mat,segs=12,rings=7,rng=None,jitter=0.):
    """Low-poly UV ellipsoid (segs x rings), optional radial jitter so lobes are not perfect spheres."""
    cx,cy,cz=c;rx,ry,rz=r;pts=[]
    for k in range(1,rings):
        t=math.pi*k/rings;row=[]
        for j in range(segs):
            a=math.tau*j/segs;f=1+(rng.uniform(-jitter,jitter) if rng else 0)
            row.append((cx+rx*f*math.sin(t)*math.cos(a),cy+ry*f*math.sin(t)*math.sin(a),cz+rz*f*math.cos(t)))
        pts.append(row)
    top=(cx,cy,cz+rz);bot=(cx,cy,cz-rz)
    for j in range(segs):
        l=(j+1)%segs;m.face([top,pts[0][j],pts[0][l]],mat);m.face([bot,pts[-1][l],pts[-1][j]],mat)
        for k in range(rings-2):m.face([pts[k][j],pts[k+1][j],pts[k+1][l],pts[k][l]],mat)

# Close-range street tree: tapered trunk, two limbs, 4-5 smooth overlapping ellipsoid lobes.
# Crown ~4.2 m across, tree ~6.5 m tall; ~650 triangles. Lobe material only tags the pigment.
CLOSE_TREES=[
  (3.0,[((0,0,1.35),(1.55,1.5,1.2),'Leaves_Mid'),((1.0,.35,.75),(1.05,1.0,.85),'Leaves_Shade'),((-.85,.55,.85),(1.0,.95,.8),'Leaves_Mid'),((.1,-.95,.8),(1.0,1.0,.82),'Leaves_Shade'),((.2,.1,2.15),(.95,.9,.72),'Leaves_Light')]),
  (2.7,[((0,0,1.2),(1.45,1.4,1.1),'Leaves_Mid'),((.95,-.4,.7),(.95,.95,.8),'Leaves_Shade'),((-.8,-.5,.8),(1.0,.95,.82),'Leaves_Shade'),((-.15,.9,1.75),(.95,.9,.75),'Leaves_Light')]),
  (3.3,[((0,0,1.45),(1.35,1.35,1.35),'Leaves_Mid'),((.75,.6,.85),(.95,.9,.8),'Leaves_Shade'),((-.7,-.6,.95),(.95,.95,.8),'Leaves_Mid'),((.6,-.7,1.9),(.85,.85,.7),'Leaves_Light'),((-.5,.55,2.1),(.8,.8,.65),'Leaves_Light')]),
]
# linear RGB per lobe tag
TREE_HUE={'shade':(.060,.135,.070),'mid':(.085,.170,.075),'light':(.120,.205,.080)}

def close_tree_model(variant):
    m=Mesh();rng=random.Random(301+variant);h,lobes=CLOSE_TREES[variant]
    m.beam((0,0,0),(.05,0,h+.4),.17,'Bark',8,.10)
    for a,lift in [(.6,.0),(3.1,.25)]:
        m.beam((.03,0,h-.9+lift),(.9*math.cos(a),.9*math.sin(a),h+.55+lift),.075,'Bark',5,.04)
    for (x,y,z),r,mat in lobes:ellipsoid(m,(x,y,h+z),r,mat,12,7,rng,.05)
    return m

def close_palette(obj,variant):
    """Pigment per corner: lobe hue, darker toward the crown base and inside, lighter on top.
    Crown normals are bent toward the crown centre so light wraps softly like foliage, not hard spheres."""
    mesh=obj.data;h,lobes=CLOSE_TREES[variant]
    z0=min(h+z-r[2] for (_,_,z),r,_ in lobes);z1=max(h+z+r[2] for (_,_,z),r,_ in lobes)
    centre=Vector((0,0,(z0+z1)/2));colors=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='CORNER');values=[]
    normals=[Vector(v.normal) for v in mesh.vertices]
    for face in mesh.polygons:
        tag=mesh.materials[face.material_index].name.rsplit('_',1)[-1];leaf=tag in TREE_HUE
        face.use_smooth=leaf
        for li in face.loop_indices:
            v=mesh.vertices[mesh.loops[li].vertex_index].co
            if leaf:
                base=TREE_HUE[tag];t=max(0,min(1,(v.z-z0)/(z1-z0)));out=min(1,(v-centre).length/2.2)
                k=(.55+.6*t)*(.7+.3*out);values.extend([base[0]*k,base[1]*k,base[2]*k,1])
            else:values.extend([.115,.085,.06,1])
            if leaf:
                vi=mesh.loops[li].vertex_index;d=Vector(v)-centre
                if d.length>.3:normals[vi]=(Vector(mesh.vertices[vi].normal)*.45+d.normalized()*.55).normalized()
    colors.data.foreach_set('color',values);mesh.materials.clear();mesh.materials.append(M['Tree_Close']);mesh.polygons.foreach_set('material_index',[0]*len(mesh.polygons))
    mesh.normals_split_custom_set_from_vertices(normals)

# Mid/far tree: two crossed alpha cards (u 0..0.9 of T_Leaf_Card) over a separate 6-sided trunk.
# Three.js yaws the cross toward the camera (see cityTrees.ts), so the cards never go edge-on.
CARD_W,CARD_H,CARD_Z=5.4,5.0,2.35
def billboard_tree_model():
    m=Mesh();w=CARD_W/2;z0=CARD_Z;z1=CARD_Z+CARD_H;uv=[(0,0),(.9,0),(.9,1),(0,1)]
    m.face([(-w,0,z0),(w,0,z0),(w,0,z1),(-w,0,z1)],'Tree_Billboard',uv)
    m.face([(0,w,z0),(0,-w,z0),(0,-w,z1),(0,w,z1)],'Tree_Billboard',uv)
    m.beam((0,0,0),(0,0,CARD_Z+1.4),.15,'Tree_Bark',6,.09)
    return m

def furniture(tile,plan,station,void):
    rng=random.Random(tile['key']);blocked=[outline(p) for p in plan['buildings']+plan['noProps']]+[void];index=STRtree(blocked)
    asphalt=union_all([outline(p) for p in plan['asphalt']]);grid=defaultdict(list);prototypes={};cells={}
    def free(x,y,r):
        q=Point(x,y)
        return abs(x)<397 and abs(y)<397 and not len(index.query(q,predicate='dwithin',distance=r)) and not asphalt.covers(q)
    def add(name,x,y,rot,s,mesh,layer):
        if name not in prototypes:
            obj=mesh().object(name,layer)
            if layer=='tree_close':close_palette(obj,int(name[-1]))
            prototypes[name]=obj.data
        else:
            obj=bpy.data.objects.new(name,prototypes[name]);layers[layer].objects.link(obj);obj.parent=parents[layer]
        cell=(layer,math.floor(x/180),math.floor(y/180))
        if cell not in cells:
            parent=bpy.data.objects.new(f'{layer}_Cell_{cell[1]}_{cell[2]}',None);layers[layer].objects.link(parent);parent.parent=parents[layer];cells[cell]=parent
        obj.parent=cells[cell];obj.location=(x,y,.12);obj.rotation_euler.z=rot;obj.scale=(s,s,s)
    def tree(x,y,street=True):
        cell=math.floor(x/6),math.floor(y/6)
        if not free(x,y,2) or any(math.hypot(x-a,y-b)<6.5 for i in range(cell[0]-2,cell[0]+3) for j in range(cell[1]-2,cell[1]+3) for a,b in grid.get((i,j),[])):return
        grid[cell].append((x,y))
        # street rows: close-range lobed trees (swapped to cards past ~75 m at runtime); parks and gardens: cards
        if street:v=rng.randrange(3);add('Tree_Close_'+str(v),x,y,rng.random()*math.tau,rng.uniform(.88,1.12),lambda:close_tree_model(v),'tree_close')
        else:add('Tree_Card',x,y,0,rng.uniform(.8,1.2),billboard_tree_model,'tree_billboard')
    def lamp():
        m=Mesh();m.beam((0,0,0),(0,0,7.1),.115,'Metal_Charcoal',7,.069);m.beam((0,0,5.85),(.8,0,7.34),.055,'Metal_Charcoal');m.beam((0,0,7.08),(1.55,0,7.48),.073,'Metal_Silver');m.box(1.51,0,7.38,.76,.31,.14,'Metal_Charcoal');m.box(1.51,0,7.35,.68,.25,.033,'Render_Ivory');return m
    for r in tile['roads']:
        if r['bridge'] or r['hw'] not in ('trunk','primary','secondary','tertiary','residential','unclassified','pedestrian'):continue
        ln=LineString(r['pts']);d=rng.uniform(4,12);i=0
        while d<ln.length-2:
            q=ln.interpolate(d);p=ln.interpolate(d+.3);angle=math.atan2(p.y-q.y,p.x-q.x);off=r['w']/2+1.65
            for side in [-1,1]:tree(q.x-math.sin(angle)*off*side,q.y+math.cos(angle)*off*side)
            if i%3==0 and r['w']>=7:
                x=q.x-math.sin(angle)*(off-.99);y=q.y+math.cos(angle)*(off-.99)
                if free(x,y,.45):add('Street_Lantern',x,y,angle-math.pi/2,1,lamp,'props')
            d+=13;i+=1
    for g in [outline(p) for p in plan['gardens']]+[outline(p) for p in tile['areas'] if p['kind'] in ('wood','park')]:
        if g.is_empty:continue
        x0,y0,x1,y1=g.bounds
        for _ in range(min(400,int((x1-x0)*(y1-y0)/88))):
            x=rng.uniform(x0,x1);y=rng.uniform(y0,y1)
            if g.covers(Point(x,y)):tree(x,y,False)


def district_landmark(key,plan):
    if key!='TYXL': return
    for name,(x,y,h,w) in zip(['IFC_West','CTF_East','Canton_Tower'],plan['region']['landmarks']):
        m=Mesh()
        if name=='Canton_Tower':
            def column(j,t):
                a=math.tau*j/28;b=a+2.42
                return (w*((1-t)*math.cos(a)*.71+t*math.cos(b)*.55),w*((1-t)*math.sin(a)*.53+t*math.sin(b)*.45),h*.752*t+5)
            m.beam((0,0,0),(0,0,5),w,'Stone_Granite',40,w*.91);m.beam((0,0,5),(0,0,10),w*.83,'Stone_Limestone',40,w*.75)
            m.beam((0,0,8),(0,0,h*.747),w*.13,'Glass_Teal',18,w*.14)
            for j in range(28):
                m.beam(column(j,0),column(j,1),.9,'Metal_Silver',5)
                for f in range(1,23):
                    m.beam(column(j,f/22),column(j+1,f/22),.53,'Metal_Silver',4)
                    if f%2:m.beam(column(j,(f-1)/22),column(j+1,f/22),.44,'Metal_Charcoal',4)
            m.beam((0,0,h*.74),(0,0,h*.753),w*.45,'Glass_Smoke',32);m.beam((0,0,h*.75),(0,0,h*.85),4,'Metal_Silver',8,2.7);m.beam((0,0,h*.85),(0,0,h),2,'Metal_Silver',7,.35)
        else:
            west=name=='IFC_West';sides=24 if west else 8;tiers=[(0,1),(.065,1),(.07,.84),(.69,.91),(.91,.72),(1,.53)] if west else [(0,1.15),(.08,1.15),(.081,1),(.57,1),(.59,.89),(.77,.89),(.79,.76),(.94,.76),(.97,.61),(1,.61)]
            def xy(j,r):
                a=math.tau*j/sides+math.pi/8;scale=1+.13*math.cos(3*a) if west else 1
                return (math.cos(a)*w*.59*r*scale,math.sin(a)*w*.56*r*scale)
            for (z,r),(z1,r1) in zip(tiers,tiers[1:]):
                for j in range(sides):
                    a,b=xy(j,r),xy(j+1,r);c,d=xy(j+1,r1),xy(j,r1);m.face([(*a,z*h),(*b,z*h),(*c,z1*h),(*d,z1*h)],'Glass_Teal' if west else 'Glass_Sky');m.beam((*a,z*h),(*d,z1*h),.53,'Metal_Silver',4)
            m.face([(*xy(j,tiers[-1][1]),h) for j in range(sides)],'Roof_Slate')
        m.object(name,'building')
        for o in [ob for ob in bpy.data.objects if ob.name in (name,name+'_glass')]:o.location=(x,y,-.48);o['hero']=True

def add_context(key,plan,station):
    # The editable file includes its skyline context. This collection is swapped for the Three.js regional instancer at runtime.
    c=bpy.data.collections.new('Context_ThreeJS');bpy.context.scene.collection.children.link(c);layers['Context']=c
    parent=bpy.data.objects.new('Context_ThreeJS',None);c.objects.link(parent);parents['Context']=parent
    r=plan['region'];m=Mesh()
    for x,y,w,d,h,v in r['buildings']:
        angle=math.radians(r['angle']);m.box(x,y,-.48,w,d,h*.18,'Stone_Granite',angle);m.box(x,y,h*.18-.48,w*.84,d*.82,h*.82,'Glass_Sky' if h>65 else 'Render_Sage',angle)
    m.object('Reference_massings','Context');m=Mesh()
    for k,z,mat in [('water',-.06,'Water'),('park',-.16,'Lawn'),('roads',-.23,'Asphalt'),('bridges',4.6,'Asphalt')]:
        for p in r[k]:m.cap(outline(p),z,mat)
    x0,y0,x1,y1=r['bounds'];m.cap(box(x0,y0,x1,y1),-.52,'Paving');m.object('Regional_ground','Context')
    if key=='CJC':
        lm=station['landmarks'][0];asset=ROOT/'assets/export/kit'/Path(lm['visual']).name
        before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(asset));new=set(bpy.data.objects)-before
        anchor=bpy.data.objects.new('Chen_Clan_Academy_Runtime_Kit',None);c.objects.link(anchor);anchor.parent=parent;anchor.location=(lm['x'],lm['y'],lm.get('lift',0));anchor.rotation_euler.z=math.radians(180-lm['heading'])
        for o in new:
            for col in list(o.users_collection):col.objects.unlink(o)
            c.objects.link(o)
            if not o.parent:o.parent=anchor
    return c

FEATURES={'XL':{102832618:'Depot_Workshop',394890801:'Liuxiang_Market'},'CJC':{1191607409:'Culture_Gallery'},'XMK':{395681236:'Fubang_Arcade',299232286:'Zhongliu_Arcade'},'LSLY':{294832093:'Revolution_History_Museum',294677944:'China_Plaza'},'TYXL':{240498649:'TeeMall',312565413:'Book_Centre'},'DSK':{}}

def author(key):
    bpy.ops.wm.read_factory_settings(use_empty=True);M.clear();parents.clear();layers.clear();palette()
    material('Entrance_Sign','f1eee6',.68,0,'../signage/T_City_EntranceName_'+key)
    tree=material('Tree_Close','628060',.92);node=tree.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name='Pigment';tree.node_tree.links.new(node.outputs['Color'],next(n for n in tree.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'])
    card=material('Tree_Billboard','ffffff',.9,0,'T_Leaf_Card');bsdf=next(n for n in card.node_tree.nodes if n.type=='BSDF_PRINCIPLED');img=next(n for n in card.node_tree.nodes if n.type=='TEX_IMAGE')
    # alpha through Greater Than (0.5) so the glTF exporter writes alphaMode MASK; cards are double sided
    cut=card.node_tree.nodes.new('ShaderNodeMath');cut.operation='GREATER_THAN';cut.inputs[1].default_value=.5
    card.node_tree.links.new(img.outputs['Alpha'],cut.inputs[0]);card.node_tree.links.new(cut.outputs[0],bsdf.inputs['Alpha']);card.use_backface_culling=False
    material('Tree_Bark','5e4f3f',.9)
    material('Paving_Courses','b7b8af',.92,0,'T_Ground_Plaza');material('Asphalt_Surface','58605d',.94,0,'T_Road_Asphalt');material('Roof_Surface','93988d',.95,0,'T_Roof_Flat');material('Planting_Surface','6e8a62',.97,0,'T_Ground_Grass');
    scene=bpy.context.scene;scene.name='Guangzhou · '+key;scene.unit_settings.system='METRIC';scene.unit_settings.length_unit='METERS';scene.unit_settings.scale_length=1
    view=scene.display.shading;view.color_type='MATERIAL';view.light='STUDIO';view.show_cavity=True;view.cavity_type='WORLD';view.show_shadows=True
    for layer in LAYERS:
        col=bpy.data.collections.new(layer);scene.collection.children.link(col);layers[layer]=col
        ob=bpy.data.objects.new(key+'_'+layer,None);col.objects.link(ob);parents[layer]=ob;ob['city_layer']=layer;ob.empty_display_size=.25
    tile=load(ROOT/f'data/tiles/{key}.json');plan=load(ROOT/f'data/tiles/urban/{key}.json');station=load(ROOT/f'data/content/stations/{key}.json')
    spawns=[Point(e['spawn']['x'],e['spawn']['y']) for e in station['exits'] if e.get('spawn')];featured=FEATURES[key].copy()
    if key=='DSK':
        for lm,name in zip(station['landmarks'],['Tung_Shan_Church','Dongshan_Villa']):
            q=Point(lm['x'],lm['y']);b=min(plan['buildings'],key=lambda b:outline(b).distance(q));featured[b['id']]=name
    for b in plan['buildings']:build_lot(key,b,spawns,featured)
    void=place_streets(tile,plan,station);furniture(tile,plan,station,void);district_landmark(key,plan)
    for e in station['exits']:
        if e.get('spawn'):entrance(key,e)
    context=add_context(key,plan,station)
    scene['projection']='Local metres, X east, Y north, Z up';scene['attribution']=tile['attribution'];scene['runtime_context']='Three.js owns extended route and regional residential instances.'
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active;space.clip_end=12000;space.shading.color_type='MATERIAL';space.overlay.show_overlays=False
            rv=space.region_3d;rv.view_distance=660 if key!='TYXL' else 2320;rv.view_location=(0,0,12) if key!='TYXL' else (240,-1820,110);rv.view_rotation=Vector((.26,1,-.62)).to_track_quat('-Z','Y');rv.view_perspective='PERSP'
    src=ROOT/'assets/blender/city';src.mkdir(parents=True,exist_ok=True);bpy.context.preferences.filepaths.save_version=0
    bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(src/f'{key}.blend'),compress=True)
    # Preserve the individual building objects in the master; batch static shells only in the shipping GLB.
    bpy.context.view_layer.update(); batches=defaultdict(list)
    for o in [*layers['glass'].objects,*layers['concrete'].objects]:
        if o.type=='MESH' and not o.get('hero'):
            center=sum((o.matrix_world@Vector(c) for c in o.bound_box),Vector())/8
            batches[o.users_collection[0].name,math.floor(center.x/240),math.floor(center.y/240)].append(o)
    for (cls,x,y),objects in batches.items():
        if len(objects)<2:continue
        with bpy.context.temp_override(active_object=objects[0],selected_editable_objects=objects):bpy.ops.object.join()
        objects[0].name=f'{key}_{cls}_block_{x}_{y}'
    bpy.ops.object.select_all(action='DESELECT')
    for layer in LAYERS:
        for ob in layers[layer].objects:ob.select_set(True)
    out=ROOT/'assets/export/raw/city';out.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(out/f'{key}.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=False,export_skins=False,export_morph=False,export_lights=False,export_cameras=False,export_extras=True,export_gpu_instances=True,export_apply=False,export_materials='EXPORT')
    print('DISTRICT_READY',key,flush=True)

if __name__=='__main__':
    keys=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    for key in keys or ['XL','CJC','XMK','LSLY','DSK','TYXL']:author(key)
