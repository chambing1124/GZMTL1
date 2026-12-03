"""Bake station street rights-of-way, developable parcels and regional LODs (metres, east/north).
Run with Python 3.10+ and Shapely 2.1: python scripts/05_city_plan.py [station ...].
The checked-in plans are static game assets. The web build does not need Python or GEOS.
"""
import json
import math
import random
import sys
from pathlib import Path

from shapely import STRtree, affinity, make_valid, union_all
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import nearest_points, substring

ROOT = Path(__file__).resolve().parents[1]
TILES = ROOT / 'data/tiles'
WALKS = {'footway', 'pedestrian', 'cycleway', 'path', 'steps'}
SIDEWALK = {'trunk': 4.2, 'primary': 4.2, 'secondary': 3.4, 'tertiary': 3.0,
            'residential': 2.4, 'living_street': 2.0, 'service': 1.3}
# Street-facing plot frontage, plot depth, minimum space between plots, metres.
DISTRICTS = {'cbd': (35, 34, 8), 'oldtown': (18, 19, 3),
             'dongshan': (21, 18, 5), 'suburb': (34, 23, 7)}


def load(p):
    return json.loads(p.read_text(encoding='utf-8'))


def parts(g, kind='Polygon'):
    if g.is_empty:
        return
    if g.geom_type == kind:
        yield g
    elif hasattr(g, 'geoms'):
        for item in g.geoms:
            yield from parts(item, kind)


def polygon(data):
    return union_all(list(parts(make_valid(Polygon(data['poly'], data.get('holes', []))))))


def coords(seq):
    return [[round(x, 2), round(y, 2)] for x, y in seq]


def shape(poly):
    p = orient(poly, sign=1)
    return dict(poly=coords(list(p.exterior.coords)[:-1]),
                holes=[coords(list(r.coords)[:-1]) for r in p.interiors])


def surfaces(g, tolerance=.12):
    return [shape(p) for p in parts(g.simplify(tolerance)) if p.area > .3]


def strip(line, radius):
    return line.buffer(radius, quad_segs=3, join_style='round')


def tangent(line, d):
    a = line.interpolate(max(0, d - .7)); b = line.interpolate(min(line.length, d + .7))
    return math.atan2(b.y - a.y, b.x - a.x)


def road_system(tile, bounds, entrance_plazas):
    motors, widths, paved, corridors, paths, overhead = [], [], [], [], [], []
    all_clear = []
    for i, road in enumerate(tile['roads']):
        hw = road['hw']; line = LineString(road['pts']); w = road['w']
        if hw == 'waterway':
            all_clear.append(strip(line, w / 2 + 2)); continue
        if road['bridge'] and road['layer'] > 0:
            overhead.append(i); all_clear.append(strip(line, w / 2 + 1)); continue
        if road['layer'] < 0:
            continue
        if hw in WALKS:
            p = strip(line, w / 2); paths.append(p); all_clear.append(p); continue
        roadbed = strip(line, w / 2)
        motors.append((i, line)); widths.append(w); paved.append(roadbed)
        corridors.append(strip(line, w / 2 + SIDEWALK.get(hw, 2.3)))
    # Close the acute corners at junctions to give sidewalks a turning radius.
    asphalt = union_all(paved).buffer(2.8, quad_segs=3).buffer(-2.8, quad_segs=3).intersection(bounds).difference(entrance_plazas)
    corridor = union_all(corridors).intersection(bounds)
    walks = union_all([corridor, *paths, entrance_plazas]).intersection(bounds).difference(asphalt)
    clear = union_all([corridor, *all_clear, entrance_plazas])
    lines = [line for _, line in motors]; tree = STRtree(lines)
    marked, crossings = [], []
    crossing_points = []
    for j, (i, line) in enumerate(motors):
        if widths[j] < 6: continue
        forbidden = []
        for k in tree.query(line, predicate='intersects'):
            if k == j: continue
            for hit in parts(line.intersection(lines[k]), 'Point'):
                d = line.project(hit); other = lines[k].project(hit)
                sine = abs(math.sin(tangent(line, d) - tangent(lines[k], other)))
                if sine < .46: continue
                extent = widths[k] / (2 * sine) + 1.5
                forbidden.append((max(0, d - extent - 5), min(line.length, d + extent + 5)))
                if widths[k] < 6 or tile['roads'][i]['hw'].endswith('_link'): continue
                for sign in [-1, 1]:
                    at = d + sign * (extent + 2)
                    if not 5 < at < line.length - 5: continue
                    p = line.interpolate(at); ang = tangent(line, at)
                    if any(p.distance(q) < 6 for q in crossing_points): continue
                    if entrance_plazas.distance(p) < widths[j] / 2 + 5: continue
                    crossing_points.append(p)
                    crossings.append([*coords([p.coords[0]])[0], round(ang, 5), widths[j], sign, i])
        cursor = 0
        for start, end in sorted(forbidden) + [(line.length, line.length)]:
            if start - cursor > 4:
                segment = substring(line, cursor, start)
                for part in parts(segment.difference(entrance_plazas.buffer(widths[j] / 2)), 'LineString'):
                    if part.length > 4: marked.append(dict(road=i, pts=coords(part.coords)))
            cursor = max(cursor, end)
    return dict(asphalt=surfaces(asphalt), walks=surfaces(walks), markings=marked,
                crossings=crossings, bridges=overhead), clear, union_all(lines), asphalt


def reservations(tile, station):
    public = [Point(e['x'], e['y']).buffer(3) for e in tile['entrances']]
    portals = []; landmark_sites=[]; walk_ins=[]
    paths=union_all([LineString(r['pts']) for r in tile['roads'] if r['hw'] in WALKS and not r['bridge'] and r['layer']>=0])
    for e in station['exits']:
        sp = e.get('spawn')
        if not sp: continue
        a = math.radians(sp['heading']); x,y = sp['x'],sp['y']; walk_ins.append(Point(x,y))
        portals.append(strip(LineString([(x - 12 * math.sin(a), y - 12 * math.cos(a)),
                                         (x + 2 * math.sin(a), y + 2 * math.cos(a))]), 3.6))
    for landmark in station['landmarks']:
        if landmark.get('replaceRadius'):
            # Preserve the full rotated corners of the authored model as well as its forecourt.
            dims = load(ROOT / 'assets/export/kit' / (Path(landmark['visual']).stem + '.collision.json'))['footprint']
            keep = affinity.rotate(box(*dims).buffer(3), 180 - landmark['heading'], origin=(0, 0))
            landmark_sites.append(affinity.translate(keep, landmark['x'], landmark['y']))
    for p in station['infoPoints'] + station['checkinSpots']:
        q=Point(p['x'], p['y']); public.append(q.buffer(3.4)); walk_ins.append(q)
    for s in station['shops']:
        a = math.radians(s['heading']); x,y = s['x'],s['y']
        walk_ins.append(Point(x + 2*math.sin(a),y + 2*math.cos(a)))
        public.append(strip(LineString([(x + 2*math.sin(a), y + 2*math.cos(a)),
                                        (x + 5*math.sin(a), y + 5*math.cos(a))]), 1.9))
    for q in walk_ins:
        if not paths.is_empty and q.distance(paths)>.2: public.append(strip(LineString(nearest_points(q,paths)),1.3))
    return union_all(public + portals + landmark_sites), union_all(portals), union_all(landmark_sites)


def largest(g):
    return max(parts(g), key=lambda p: p.area, default=None)


def inset(p, distance):
    for factor in [1, .52, .24]:
        inner = largest(p.buffer(-distance * factor, join_style='bevel'))
        if inner is not None and inner.area > max(12, p.area * .24):
            return inner
    return p


def develop_parcels(tile, station, clear, streets, bounds, reserved, shore):
    zone = tile['style']; frontage, depth, gap = DISTRICTS[zone]
    areas = [(a['kind'], polygon(a)) for a in tile['areas']]
    rail = union_all([strip(LineString(r['pts']), 2.2) for r in tile['rails']])
    fixed = union_all([reserved, clear.buffer(.8), rail, shore] + [p for kind,p in areas if kind in {'water','pitch','rail_platform'}])
    blocks = bounds.difference(fixed)
    open_space = union_all([p for _,p in areas]); occupied = []
    lots = []; footprints = []; anchors = [Point(s['x'], s['y']) for s in station['shops']]
    def add(site, b):
        # Remove skinny tails from OSM slices before offsetting and triangulating them.
        site = largest(site.buffer(-.65, join_style='mitre').buffer(.65, join_style='mitre').intersection(site))
        if site is None or site.area < 45: return False
        site = orient(largest(site.simplify(.16).intersection(site)), sign=1)
        h = b['h']; tower = h >= 58 and zone == 'cbd'; dist = 3.8 if tower else 1.25 if h > 23 else .65
        upper = inset(site, dist); crown = inset(upper, max(1.6, dist * 1.6))
        edges = list(zip(site.exterior.coords, list(site.exterior.coords)[1:]))
        def score(edge):
            ln = LineString(edge); return streets.distance(ln.interpolate(.5, normalized=True)) + max(0, 6-ln.length)*40
        a,c = min(edges, key=score); entry = coords([a,c])
        lots.append({**b, **shape(site), 'upper': shape(upper), 'crown': shape(crown), 'entry': entry, 'plant': coords([crown.representative_point().coords[0]])[0],
                     'area': round(site.area,1)})
        occupied.append(site.buffer(1.05)); footprints.append(site); return True
    # Named buildings and shop hosts get first choice of the surveyed envelope.
    mapped = [(polygon(b), b) for b in tile['buildings'] if b['min_h'] < 2 and b['style'] != 'canopy']
    mapped.sort(key=lambda pb: (not any(a.distance(pb[0]) < 1.5 for a in anchors), not bool(pb[1]['name']), -pb[0].area))
    for original,b in mapped:
        candidate = original.intersection(blocks)
        touching = [p for p in occupied if candidate.intersects(p)]
        if touching: candidate = candidate.difference(union_all(touching))
        site = largest(candidate)
        if site is None or site.area < max(52, .24 * original.area): continue
        add(site, {k:b[k] for k in ('id','name','style','h','hsrc','roof','btype','levels','part','min_h')})
    # Split the unoccupied street frontage into measured lots. One row faces each public edge;
    # the residual inside the block stays open as a court. All proposals must fit the zoning mask.
    available = blocks.difference(union_all([open_space, *occupied])).buffer(-gap / 2, join_style='bevel')
    rng = random.Random(tile['key']); infill = 0; gardens = []
    for block in sorted(parts(available), key=lambda p: -p.area):
        if block.area < frontage * depth * .65: continue
        used = []
        for i in range(0, math.floor(block.exterior.length), frontage + gap):
            d = (i + frontage/2) % block.exterior.length; p = block.exterior.interpolate(d)
            if streets.distance(p) > 25: continue
            ang = tangent(block.exterior, d); tx,ty = math.cos(ang),math.sin(ang)
            for sign in (-1,1):
                nx,ny = -ty*sign,tx*sign
                def at(s,t): return p.x + tx*s + nx*t, p.y + ty*s + ny*t
                plot = Polygon([at(-frontage/2,1),at(frontage/2,1),at(frontage/2,depth),at(-frontage/2,depth)])
                if not block.covers(Point(at(0,7))) or any(plot.intersects(u) for u in used): continue
                site = largest(plot.intersection(block));
                if site is None or site.area < plot.area * .7: continue
                used.append(plot.buffer(gap/2))
                if rng.random() < .12:
                    gardens.append(site); break
                floors = rng.randint(*{'cbd':(12,38),'suburb':(2,7),'oldtown':(3,7),'dongshan':(2,5)}[zone])
                style = {'cbd':'glass' if floors > 18 else 'commercial','suburb':'concrete','oldtown':'old_res','dongshan':'brick_red'}[zone]
                infill += 1
                add(site, dict(id=-infill, name='', btype='infill', h=round(floors*3.25,1), hsrc='est',
                               style=style, roof='flat', levels=str(floors), part=False, min_h=0)); break
    # Verify the actual footprints, including concavities. GEOS operations run only at bake time.
    tree = STRtree(footprints)
    for i,p in enumerate(footprints):
        assert p.intersection(fixed).area < .6, (tile['key'], lots[i]['id'], 'public space')
        for j in tree.query(p):
            assert i == j or p.intersection(footprints[j]).area < .5, 'overlapping plots'
    return lots, surfaces(union_all(gardens)), len(list(parts(blocks)))


def region(tile, local, corridor):
    cbd = tile['style'] == 'cbd'; ox,oy = tile['origin_global']
    outer = box(-1750,-4100,1750,1700) if cbd else box(-1450,-1450,1450,1450)
    ring = outer.difference(local); rng = random.Random(tile['key']+'region')
    def nearby(data):
        xy = [(x-ox,y-oy) for x,y in data['pts']]
        return xy if len(xy) >= 2 and LineString(xy).envelope.intersects(outer) else None
    wet = []; major = []
    for w in corridor['water']:
        xy = nearby(w)
        if xy and len(xy) >= 3 and w['kind'] == 'poly': wet.extend(parts(make_valid(Polygon(xy))))
    for r in corridor['roads']:
        xy = nearby(r)
        if xy: major.append(strip(LineString(xy), 8 if r['hw']=='trunk' else 6))
    # Short extrapolation closes the seam where the source station cuts a lake/river at the tile edge.
    for a in tile['areas']:
        if a['kind'] != 'water': continue
        p = polygon(a)
        for edge,dx,dy in [(LineString([(-400,-400),(-400,400)]),-1,0), (LineString([(400,-400),(400,400)]),1,0),
                           (LineString([(-400,-400),(400,-400)]),0,-1), (LineString([(-400,400),(400,400)]),0,1)]:
            for ln in parts(p.intersection(edge),'LineString'):
                a0,b0=ln.coords[0],ln.coords[-1]; wet.append(Polygon([a0,b0,(b0[0]+dx*120,b0[1]+dy*120),(a0[0]+dx*120,a0[1]+dy*120)]))
    water = union_all(wet).intersection(ring); major_roads = union_all(major).intersection(ring)
    # A planted island and the public park below the observation tower frame the Pearl River view.
    island = Polygon([(-60,-2195),(140,-2200),(620,-2155),(910,-2188),(730,-2280),(315,-2320),(8,-2287)]) if cbd else Polygon()
    island = island.intersection(water)
    water = water.difference(island)
    tower_park = Point(275,-3050).buffer(142,quad_segs=6) if cbd else Polygon()
    axis = box(210,-2340,340,-960) if cbd else Polygon()
    landmarks = [(125,-1510,439,63), (400,-1450,530,68), (275,-3050,600,63)] if cbd else []
    reserved = union_all([water.buffer(28), major_roads.buffer(3), axis, island, tower_park] + [Point(x,y).buffer(w*1.3) for x,y,h,w in landmarks])
    # A lower-detail ring continues street alignments and grades to haze beyond the playable tile.
    angle = {'cbd':3,'oldtown':7,'dongshan':-13,'suburb':-19}[tile['style']]; blocks=[]; masses=[]; tree_sites=[]; greens=[]
    for i in range(-17,18):
        for j in range(-39,17):
            cx,cy = i*114,j*116
            cell = affinity.rotate(box(cx-49,cy-51,cx+49,cy+51),angle,origin=(0,0))
            if not ring.intersects(cell): continue
            parcel = cell.intersection(ring).difference(reserved)
            blocks.extend(parts(parcel))
            # Street walls, paired residential slabs, courtyard groups and single office plots.
            layouts = [ [(-28,0,24,76),(19,-25,40,28),(19,23,34,34)],
                        [(-25,0,27,72),(25,0,27,70)],
                        [(0,28,68,26),(-25,-19,24,42),(23,-20,29,41)],
                        [(0,0,51,46)], [(-25,-25,30,29),(23,-24,32,27),(-23,25,35,30),(22,25,28,32)] ]
            pattern=rng.choice(layouts); within=[]
            for ax,ay,w,d in pattern:
                x,y = cx+ax,cy+ay; w*=rng.uniform(.87,1.06); d*=rng.uniform(.88,1.07)
                footprint = affinity.rotate(box(x-w/2,y-d/2,x+w/2,y+d/2),angle,origin=(0,0))
                if not parcel.covers(footprint): continue
                within.append(footprint); p=footprint.centroid
                if cbd:
                    peak=math.exp(-((p.x-260)/670)**2-((p.y+1530)/550)**2)
                    h=(15+peak*155)*rng.uniform(.55,1.55) + rng.uniform(3,33)
                    if water.distance(p)<140: h *= .51
                else: h=rng.uniform(8,31) * (rng.uniform(1.5,3.3) if rng.random()<.17 else 1)
                masses.append([round(p.x,1),round(p.y,1),round(w),round(d),round(h),rng.randrange(4)])
            planted=parcel.buffer(-4).difference(union_all(within).buffer(3.8))
            if not planted.is_empty and rng.random()<.76:
                greens.extend(parts(planted))
                for ax,ay in [(-42,-33),(-42,0),(-42,32),(40,30),(14,40)]:
                    tree=affinity.rotate(Point(cx+ax,cy+ay),angle,origin=(0,0))
                    if planted.covers(tree): tree_sites.append([round(tree.x),round(tree.y),rng.randrange(5,10)])
    park=axis.union(tower_park).union(island.buffer(-4)).union(water.buffer(23).difference(water)).intersection(ring)
    for p in parts(park):
        boundary=p.buffer(-4)
        for piece in parts(boundary):
            for step in range(0,int(piece.exterior.length),15):
                tree=piece.exterior.interpolate(step)
                if outer.boundary.distance(tree)>4: tree_sites.append([round(tree.x),round(tree.y),rng.randrange(5,9)])
    blockland=union_all(blocks)
    regional_roads = ring.difference(blockland).difference(union_all([water.buffer(23), axis, island, tower_park]))
    road_surfaces = []
    for x in range(-2000,2000,500):
        for y in range(-4500,2000,500):
            road_surfaces += surfaces(regional_roads.intersection(box(x,y,x+500,y+500)),.6)
    return dict(angle=angle, buildings=masses, landmarks=landmarks, water=surfaces(water,1.2),
                roads=road_surfaces,
                park=surfaces(park,1)+[shape(p.simplify(.8)) for p in greens if p.area>20], trees=tree_sites,
                promenade=surfaces(water.buffer(5.5).difference(water).intersection(ring),.7),
                bridges=surfaces(major_roads.intersection(water.buffer(12)),.8),
                bounds=list(outer.bounds))


def bake(tile, station, corridor):
    half=tile['half']; bounds=box(-half,-half,half,half)
    reserved,portals,landmarks=reservations(tile,station)
    roads,clear,streets,asphalt=road_system(tile,bounds,portals)
    if not landmarks.is_empty:
        roads['walks']=surfaces(union_all([polygon(a) for a in roads['walks']]).difference(landmarks))
    water=union_all([polygon(a) for a in tile['areas'] if a['kind']=='water'])
    waterfront=water.buffer(8,quad_segs=3).difference(water).intersection(bounds).difference(clear)
    promenade=water.buffer(3.8,quad_segs=3).difference(water).intersection(waterfront)
    lots,gardens,blocks=develop_parcels(tile,station,clear,streets,bounds,reserved,waterfront)
    curb = asphalt.boundary.intersection(bounds.buffer(-.2)).difference(portals.buffer(.4))
    # Trees, lamps and street furniture also respect rail yards, open station wells and water.
    no_props=union_all([reserved,water] + [polygon(a) for a in tile['areas'] if a['kind'] in {'railyard','pitch','rail_platform'}])
    plan=dict(**roads, curbs=[coords(p.simplify(.16).coords) for p in parts(curb,'LineString')],
              gardens=gardens+surfaces(waterfront.difference(promenade)), promenade=surfaces(promenade),
              shore=[] if water.is_empty else [coords(l.simplify(.2).coords) for l in parts(water.boundary.intersection(bounds.buffer(-.2)).difference(clear),'LineString')],
              buildings=lots, noProps=surfaces(no_props), region=region(tile,bounds,corridor))
    output=TILES/'urban'/f"{tile['key']}.json"; output.parent.mkdir(exist_ok=True)
    output.write_text(json.dumps(plan,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print(f"{tile['key']}: {blocks} blocks, {len(lots)} lots, {len(plan['crossings'])} crossings, {len(plan['region']['buildings'])} background buildings",flush=True)


if __name__ == '__main__':
    reference=load(TILES/'corridor.json')
    for key in sys.argv[1:] or ['XL','CJC','XMK','LSLY','DSK','TYXL']:
        bake(load(TILES/f'{key}.json'),load(ROOT/f'data/content/stations/{key}.json'),reference)
