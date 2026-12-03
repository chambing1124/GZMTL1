# -*- coding: utf-8 -*-
"""
GZ Metro Line 1 roaming project - OSM pre-processing (run with system Python:  python -I 00_osm_process.py)
Reads  data/osm_raw/osm_<KEY>.json  (OpenStreetMap, ODbL)  and writes  data/tiles/<KEY>.json
in local metric coordinates (metres, X=east, Y=north), origin = station node of each tile.
Tile placement in the corridor: 'origin_global' = offset of station from Gongyuanqian (公园前) station.
No third-party packages required.
"""
import json, math, os, sys, hashlib

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "osm_raw")
OUT = os.path.join(ROOT, "data", "tiles")
os.makedirs(OUT, exist_ok=True)

# station nodes (from OSM railway=station, subway=yes)
STATIONS = {
    "XL":   dict(zh="西塱",   en="Xilang",            lat=23.068602, lon=113.226659, style="suburb"),
    "CJC":  dict(zh="陈家祠", en="Chen Clan Academy", lat=23.128747, lon=113.241384, style="oldtown"),
    "XMK":  dict(zh="西门口", en="Ximenkou",          lat=23.127960, lon=113.250350, style="oldtown"),
    "LSLY": dict(zh="烈士陵园", en="Martyrs' Park",   lat=23.129327, lon=113.280107, style="oldtown"),
    "DSK":  dict(zh="东山口", en="Dongshankou",       lat=23.126486, lon=113.290164, style="dongshan"),
    "TYXL": dict(zh="体育西路", en="Tiyu Xilu",       lat=23.133818, lon=113.316135, style="cbd"),
}
UNDERGROUND_STATION_NAMES = {"花地湾", "芳村", "黄沙", "长寿路", "陈家祠", "西门口", "公园前", "农讲所", "烈士陵园", "东山口", "杨箕", "体育西路", "体育中心", "体育中心南", "天河南", "天河路", "广州东站"}
LAT0, LON0 = 23.128100, 113.258849          # 公园前 Gongyuanqian = corridor origin
HALF = 400.0                                  # tile half size (m)

phi = math.radians(LAT0)
M_LAT = 111132.954 - 559.822 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
M_LON = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi) + 0.118 * math.cos(5 * phi)


def proj(lat, lon):
    return ((lon - LON0) * M_LON, (lat - LAT0) * M_LAT)


def hrand(*keys):
    h = hashlib.md5("|".join(map(str, keys)).encode()).hexdigest()
    return int(h[:8], 16) / 0xFFFFFFFF


def area2(poly):
    a = 0.0
    for i in range(len(poly)):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % len(poly)]
        a += x1 * y2 - x2 * y1
    return a * 0.5


def centroid(poly):
    a = area2(poly)
    if abs(a) < 1e-9:
        xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
        return (sum(xs) / len(xs), sum(ys) / len(ys))
    cx = cy = 0.0
    for i in range(len(poly)):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % len(poly)]
        f = x1 * y2 - x2 * y1
        cx += (x1 + x2) * f; cy += (y1 + y2) * f
    return (cx / (6 * a), cy / (6 * a))


def simplify(poly, min_len=0.35, ang_tol_deg=4.0, closed=True):
    pts = [tuple(p) for p in poly]
    if closed and len(pts) > 1 and math.dist(pts[0], pts[-1]) < 1e-6:
        pts = pts[:-1]
    # drop near-duplicates
    out = []
    for p in pts:
        if not out or math.dist(out[-1], p) >= min_len:
            out.append(p)
    if closed and len(out) > 2 and math.dist(out[0], out[-1]) < min_len:
        out.pop()
    if not closed or len(out) < 4:
        return out
    changed = True
    while changed and len(out) > 3:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            v1 = (b[0] - a[0], b[1] - a[1]); v2 = (c[0] - b[0], c[1] - b[1])
            l1 = math.hypot(*v1); l2 = math.hypot(*v2)
            if l1 < 1e-9 or l2 < 1e-9:
                out.pop(i); changed = True; break
            cr = (v1[0] * v2[1] - v1[1] * v2[0]) / (l1 * l2)
            dt = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)
            if abs(math.degrees(math.atan2(cr, dt))) < ang_tol_deg:
                out.pop(i); changed = True; break
    return out


def clip_poly_rect(poly, xmin, ymin, xmax, ymax):
    """Sutherland-Hodgman against axis-aligned rectangle."""
    def clip(pts, inside, inter):
        res = []
        if not pts:
            return res
        prev = pts[-1]
        for cur in pts:
            if inside(cur):
                if not inside(prev):
                    res.append(inter(prev, cur))
                res.append(cur)
            elif inside(prev):
                res.append(inter(prev, cur))
            prev = cur
        return res

    def ix(x0):
        return lambda p, q: (x0, p[1] + (q[1] - p[1]) * (x0 - p[0]) / (q[0] - p[0]))

    def iy(y0):
        return lambda p, q: (p[0] + (q[0] - p[0]) * (y0 - p[1]) / (q[1] - p[1]), y0)
    pts = list(poly)
    pts = clip(pts, lambda p: p[0] >= xmin, ix(xmin))
    pts = clip(pts, lambda p: p[0] <= xmax, ix(xmax))
    pts = clip(pts, lambda p: p[1] >= ymin, iy(ymin))
    pts = clip(pts, lambda p: p[1] <= ymax, iy(ymax))
    return pts


def clip_line_rect(pts, xmin, ymin, xmax, ymax):
    """Return list of polylines inside rect (Liang-Barsky per segment, merged)."""
    out, cur = [], []
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        dx, dy = x1 - x0, y1 - y0
        t0, t1 = 0.0, 1.0
        ok = True
        for p, q in ((-dx, x0 - xmin), (dx, xmax - x0), (-dy, y0 - ymin), (dy, ymax - y0)):
            if abs(p) < 1e-12:
                if q < 0:
                    ok = False; break
            else:
                t = q / p
                if p < 0:
                    t0 = max(t0, t)
                else:
                    t1 = min(t1, t)
        if not ok or t0 > t1:
            if len(cur) > 1:
                out.append(cur)
            cur = []
            continue
        a = (x0 + t0 * dx, y0 + t0 * dy); b = (x0 + t1 * dx, y0 + t1 * dy)
        if not cur:
            cur = [a, b]
        else:
            if math.dist(cur[-1], a) < 1e-6:
                cur.append(b)
            else:
                if len(cur) > 1:
                    out.append(cur)
                cur = [a, b]
        if t1 < 1.0:
            out.append(cur); cur = []
    if len(cur) > 1:
        out.append(cur)
    return out


def assemble_rings(ways):
    """ways: list of lists of (x,y) ; join into closed rings."""
    segs = [list(w) for w in ways if len(w) >= 2]
    rings = []
    while segs:
        ring = segs.pop(0)
        changed = True
        while changed and math.dist(ring[0], ring[-1]) > 0.01:
            changed = False
            for i, s in enumerate(segs):
                if math.dist(ring[-1], s[0]) < 0.01:
                    ring += s[1:]; segs.pop(i); changed = True; break
                if math.dist(ring[-1], s[-1]) < 0.01:
                    ring += s[::-1][1:]; segs.pop(i); changed = True; break
                if math.dist(ring[0], s[-1]) < 0.01:
                    ring = s[:-1] + ring; segs.pop(i); changed = True; break
                if math.dist(ring[0], s[0]) < 0.01:
                    ring = s[::-1][:-1] + ring; segs.pop(i); changed = True; break
        if len(ring) >= 4 and math.dist(ring[0], ring[-1]) <= 0.01:
            rings.append(ring)
    return rings


def point_in_poly(pt, poly):
    x, y = pt; inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if xi > x:
                inside = not inside
    return inside


def parse_num(s):
    if s is None:
        return None
    try:
        s = str(s).replace("m", "").replace(",", ".").strip().split(";")[0]
        return float(s)
    except ValueError:
        return None


ROAD_W = {"motorway": 26, "trunk": 24, "primary": 20, "secondary": 15, "tertiary": 11,
          "unclassified": 8, "residential": 7, "living_street": 5.5, "service": 4.5,
          "pedestrian": 7, "footway": 2.6, "path": 2.0, "cycleway": 2.5, "track": 3.0,
          "motorway_link": 9, "trunk_link": 9, "primary_link": 8, "secondary_link": 7, "tertiary_link": 6}
ROAD_SKIP = {"steps", "proposed", "construction", "elevator", "corridor", "platform", "bus_stop", "raceway"}


def facade_style(style, btype, h, area, name):
    n = name or ""
    if any(k in n for k in ("寺", "殿", "祠", "山门", "钟楼", "鼓楼")) or btype in ("temple", "shrine"):
        return "lingnan"
    if btype == "church":
        return "brick_red"
    if btype == "roof":
        return "canopy"
    if style == "cbd":
        if h >= 40:
            return "glass"
        return "commercial" if btype in ("commercial", "retail", "office") else "res_tile"
    if style == "dongshan":
        if h <= 13 and area < 450:
            return "brick_red"
        if h >= 60 and btype not in ("apartments", "residential"):
            return "glass"
    if btype in ("commercial", "retail", "office", "wholesale") and h >= 35:
        return "glass"
    if btype in ("commercial", "retail", "wholesale", "train_station", "public"):
        return "commercial"
    if h >= 45:
        return "res_tile"
    if btype in ("industrial", "warehouse"):
        return "concrete"
    return "old_res" if style in ("oldtown", "dongshan") else "res_tile"


def estimate_height(key, style, t, area, osm_id):
    h = parse_num(t.get("height"))
    lv = parse_num(t.get("building:levels"))
    minh = parse_num(t.get("min_height"))
    minlv = parse_num(t.get("building:min_level"))
    src = "tag"
    if h is None and lv is not None:
        h = lv * 3.2 + 0.8
    if h is None:
        src = "est"
        r = hrand(key, osm_id)
        bt = t.get("building", "yes")
        if bt in ("roof",):
            h = 5.5
        elif bt in ("house", "detached", "villa", "hut", "shed", "garage", "kiosk"):
            h = 3.3 * (2 + int(r * 2)) + 0.6
        elif bt in ("temple", "church", "shrine"):
            h = 9 + r * 5
        elif area < 60:
            h = 3.2 * (1 + int(r * 3)) + 0.6
        elif area < 250:
            h = 3.2 * ((3 if style != "cbd" else 4) + int(r * 5)) + 0.6
        elif area < 900:
            base = {"oldtown": 6, "dongshan": 5, "suburb": 7, "cbd": 9}[style]
            h = 3.2 * (base + int(r * 4)) + 0.8
        elif area < 3000:
            base = {"oldtown": 7, "dongshan": 6, "suburb": 8, "cbd": 10}[style]
            h = 3.2 * (base + int(r * 8)) + 1.0
        else:
            h = 3.6 * (4 + int(r * 4)) + 1.0
    mh = 0.0
    if minh is not None:
        mh = minh
    elif minlv is not None:
        mh = minlv * 3.2
    return max(2.5, h), max(0.0, mh), src


def process(key):
    info = STATIONS[key]
    sx, sy = proj(info["lat"], info["lon"])
    d = json.load(open(os.path.join(RAW, f"osm_{key}.json"), encoding="utf-8"))
    els = d["elements"]

    def L(geom):
        return [(round(proj(g["lat"], g["lon"])[0] - sx, 3), round(proj(g["lat"], g["lon"])[1] - sy, 3)) for g in geom]

    nodes_count = {}
    for e in els:
        if e["type"] == "way" and "highway" in e.get("tags", {}):
            for nid in e.get("nodes", []):
                nodes_count[nid] = nodes_count.get(nid, 0) + 1

    buildings, parts, roads, rails, areas, entrances, pois = [], [], [], [], [], [], []
    for e in els:
        t = e.get("tags", {})
        typ = e["type"]
        if typ == "node":
            xy = (proj(e["lat"], e["lon"])[0] - sx, proj(e["lat"], e["lon"])[1] - sy)
            if t.get("railway") == "subway_entrance":
                entrances.append(dict(id=e["id"], x=round(xy[0], 2), y=round(xy[1], 2), ref=t.get("ref", ""), name=t.get("name", "")))
            continue
        # polygons
        rings_outer, rings_inner = [], []
        if typ == "way" and "geometry" in e:
            g = L(e["geometry"])
            if len(g) >= 4 and math.dist(g[0], g[-1]) < 0.01:
                rings_outer = [g]
            line = g
        elif typ == "relation":
            outers = [L(m["geometry"]) for m in e.get("members", []) if m.get("role") == "outer" and "geometry" in m]
            inners = [L(m["geometry"]) for m in e.get("members", []) if m.get("role") == "inner" and "geometry" in m]
            rings_outer = assemble_rings(outers); rings_inner = assemble_rings(inners)
            line = None
        else:
            continue

        if "building" in t or "building:part" in t:
            is_part = "building:part" in t and "building" not in t
            # underground metro station boxes are mapped as buildings; they must not be extruded.
            # (Xilang is a real at-grade station hall and is kept.)
            nm = t.get("name", "")
            lay = parse_num(t.get("layer"))
            if key != "XL" and (t.get("building") == "train_station" or t.get("location") == "underground"
                                or (lay is not None and lay < 0) or nm.endswith("（建设中）")
                                or (nm and nm.rstrip("站") in UNDERGROUND_STATION_NAMES)):
                continue
            for ring in rings_outer:
                poly = simplify(ring)
                if len(poly) < 3:
                    continue
                if area2(poly) < 0:
                    poly = poly[::-1]
                a = area2(poly)
                if a < 6.0:
                    continue
                c = centroid(poly)
                if abs(c[0]) > HALF - 5 or abs(c[1]) > HALF - 5:
                    continue
                holes = []
                for hr in rings_inner:
                    hp = simplify(hr)
                    if len(hp) >= 3 and point_in_poly(centroid(hp), poly):
                        if area2(hp) > 0:
                            hp = hp[::-1]
                        holes.append(hp)
                h, mh, src = estimate_height(key, info["style"], t, a, e["id"])
                bt = t.get("building", t.get("building:part", "yes"))
                name = t.get("name", "")
                rec = dict(id=e["id"], name=name, btype=bt, h=round(h, 2), min_h=round(mh, 2), hsrc=src,
                           area=round(a, 1), poly=[[round(p[0], 2), round(p[1], 2)] for p in poly],
                           holes=[[[round(p[0], 2), round(p[1], 2)] for p in hp] for hp in holes],
                           style=facade_style(info["style"], bt, h, a, name),
                           roof=t.get("roof:shape", ""), levels=t.get("building:levels", ""), part=is_part)
                (parts if is_part else buildings).append(rec)
            continue

        if typ == "way" and "highway" in t and line is not None:
            hw = t["highway"]
            if hw in ROAD_SKIP or t.get("area") == "yes" and hw != "pedestrian":
                continue
            if t.get("tunnel") in ("yes", "building_passage") or parse_num(t.get("layer")) is not None and parse_num(t.get("layer")) < 0:
                continue
            w = ROAD_W.get(hw, 4.0)
            lanes = parse_num(t.get("lanes"))
            if lanes and hw in ("motorway", "trunk", "primary", "secondary", "tertiary"):
                w = max(w * 0.6, min(lanes * 3.5 + 1.5, 40))
            if t.get("oneway") == "yes" and hw in ("trunk", "primary", "secondary") and not lanes:
                w *= 0.6
            bridge = t.get("bridge") in ("yes", "viaduct")
            layer = parse_num(t.get("layer")) or (1 if bridge else 0)
            nds = e.get("nodes", [])
            for seg in clip_line_rect(L(e["geometry"]), -HALF, -HALF, HALF, HALF):
                seg = simplify(seg, min_len=0.5, ang_tol_deg=1.0, closed=False)
                if len(seg) < 2:
                    continue
                roads.append(dict(id=e["id"], hw=hw, name=t.get("name", ""), w=round(w, 2), bridge=bridge,
                                  layer=layer, oneway=t.get("oneway", ""),
                                  pts=[[round(p[0], 2), round(p[1], 2)] for p in seg],
                                  n0=nds[0] if nds else 0, n1=nds[-1] if nds else 0))
            continue

        if typ == "way" and "railway" in t and line is not None:
            rw = t["railway"]
            if rw in ("subway", "rail", "light_rail") and t.get("tunnel") != "yes" and (parse_num(t.get("layer")) or 0) >= 0:
                for seg in clip_line_rect(L(e["geometry"]), -HALF, -HALF, HALF, HALF):
                    rails.append(dict(id=e["id"], name=t.get("name", ""), service=t.get("service", ""),
                                      pts=[[round(p[0], 2), round(p[1], 2)] for p in simplify(seg, 0.5, 1.0, False)]))
            if rw == "platform" and rings_outer and t.get("layer") in (None, "0"):
                for ring in rings_outer:
                    poly = clip_poly_rect(simplify(ring), -HALF, -HALF, HALF, HALF)
                    if len(poly) >= 3:
                        areas.append(dict(id=e["id"], kind="rail_platform", name=t.get("name", ""),
                                          poly=[[round(p[0], 2), round(p[1], 2)] for p in poly], holes=[]))
            continue

        kind = None
        if t.get("natural") == "water" or t.get("waterway") == "riverbank" or t.get("water"):
            kind = "water"
        elif t.get("leisure") in ("park", "garden") or t.get("landuse") in ("grass", "recreation_ground", "village_green"):
            kind = "park"
        elif t.get("landuse") == "forest" or t.get("natural") == "wood":
            kind = "wood"
        elif t.get("leisure") in ("pitch",):
            kind = "pitch"
        elif t.get("leisure") in ("stadium", "track", "sports_centre"):
            kind = "sport"
        elif t.get("leisure") == "playground":
            kind = "plaza"
        elif t.get("amenity") == "parking":
            kind = "parking"
        elif t.get("landuse") in ("religious",) or t.get("amenity") == "place_of_worship":
            kind = "religious"
        elif t.get("landuse") == "railway":
            kind = "railyard"
        elif t.get("landuse") == "retail" or t.get("highway") == "pedestrian" or t.get("place") == "square":
            kind = "plaza"
        elif t.get("historic") or t.get("tourism") in ("museum", "attraction"):
            kind = "heritage"
        if kind and rings_outer:
            for ring in rings_outer:
                sp = simplify(ring, 0.5, 2.0)
                if len(sp) < 3:
                    continue
                if area2(sp) < 0:
                    sp = sp[::-1]
                poly = clip_poly_rect(sp, -HALF, -HALF, HALF, HALF)
                if len(poly) >= 3 and abs(area2(poly)) > 20:
                    areas.append(dict(id=e["id"], kind=kind, name=t.get("name", ""),
                                      poly=[[round(p[0], 2), round(p[1], 2)] for p in poly], holes=[]))
        if typ == "way" and t.get("waterway") in ("stream", "canal", "river", "drain") and line is not None and not rings_outer:
            for seg in clip_line_rect(L(e["geometry"]), -HALF, -HALF, HALF, HALF):
                roads.append(dict(id=e["id"], hw="waterway", name=t.get("name", ""), w=6.0 if t["waterway"] != "drain" else 3.0,
                                  bridge=False, layer=0, oneway="", pts=[[round(p[0], 2), round(p[1], 2)] for p in seg], n0=0, n1=0))
        if t.get("name") and (t.get("historic") or t.get("tourism") or t.get("amenity") == "place_of_worship"):
            ring = rings_outer[0] if rings_outer else None
            if ring:
                c = centroid(simplify(ring))
                pois.append(dict(id=e["id"], name=t.get("name"), kind=t.get("historic") or t.get("tourism") or t.get("amenity"),
                                 x=round(c[0], 2), y=round(c[1], 2), area=round(abs(area2(simplify(ring))), 1)))

    # building outlines that contain building:parts -> drop outline, keep parts
    keep = []
    for b in buildings:
        has_part = any(point_in_poly(centroid(p["poly"]), b["poly"]) for p in parts)
        if not has_part:
            keep.append(b)
    buildings = keep + parts

    # bridge ramps: endpoints of bridge ways that connect to non-bridge highway ways
    bridge_nodes = {}
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and "highway" in t and t.get("bridge") in ("yes", "viaduct"):
            for nid in (e["nodes"][0], e["nodes"][-1]):
                bridge_nodes.setdefault(nid, 0)
                bridge_nodes[nid] += 1
    ground_nodes = set()
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and "highway" in t and t.get("bridge") not in ("yes", "viaduct") and t.get("tunnel") != "yes":
            ground_nodes.update(e.get("nodes", []))
    for r in roads:
        r["ramp0"] = bool(r["bridge"] and r["n0"] in ground_nodes)
        r["ramp1"] = bool(r["bridge"] and r["n1"] in ground_nodes)

    gx, gy = sx, sy
    tile = dict(key=key, zh=info["zh"], en=info["en"], lat=info["lat"], lon=info["lon"], style=info["style"],
                origin_global=[round(gx, 2), round(gy, 2)], half=HALF,
                buildings=buildings, roads=roads, rails=rails, areas=areas, entrances=entrances, pois=pois,
                attribution="© OpenStreetMap contributors, ODbL 1.0")
    json.dump(tile, open(os.path.join(OUT, f"{key}.json"), "w", encoding="utf-8"), ensure_ascii=False)
    hs = [b["h"] for b in buildings]
    print(f"{key} {info['zh']}: global=({gx:.0f},{gy:.0f})  buildings={len(buildings)} (parts {len(parts)}) "
          f"tagged_h={sum(1 for b in buildings if b['hsrc']=='tag')} maxH={max(hs) if hs else 0:.0f}  roads={len(roads)} "
          f"bridges={sum(1 for r in roads if r['bridge'])} rails={len(rails)} areas={len(areas)} entrances={len(entrances)} pois={len(pois)}")
    return tile


def route():
    """Line 1 alignment from route relation 7480669 (西塱 -> 广州东站), members chained in relation order."""
    d = json.load(open(os.path.join(RAW, "osm_route_rel.json"), encoding="utf-8"))
    rel = next(e for e in d["elements"] if e["type"] == "relation")
    segs = [[proj(g["lat"], g["lon"]) for g in m["geometry"] if g]
            for m in rel["members"] if m["type"] == "way" and m.get("role", "") in ("", "route") and "geometry" in m]
    segs = [s for s in segs if len(s) >= 2]
    chain = list(segs[0])
    if len(segs) > 1 and min(math.dist(chain[0], segs[1][0]), math.dist(chain[0], segs[1][-1])) <             min(math.dist(chain[-1], segs[1][0]), math.dist(chain[-1], segs[1][-1])):
        chain = chain[::-1]
    for s_ in segs[1:]:
        if math.dist(s_[-1], chain[-1]) < math.dist(s_[0], chain[-1]):
            s_ = s_[::-1]
        chain += s_[1:]
    segs = []
    chain = simplify(chain, 3.0, 0.5, closed=False)
    stations_all = [("西塱", "Xilang", 23.068602, 113.226659), ("坑口", "Kengkou", 23.081681, 113.227127),
                    ("花地湾", "Huadiwan", 23.089776, 113.228678), ("芳村", "Fangcun", 23.101276, 113.230577),
                    ("黄沙", "Huangsha", 23.111929, 113.234968), ("长寿路", "Changshou Lu", 23.121048, 113.236701),
                    ("陈家祠", "Chen Clan Academy", 23.128747, 113.241384), ("西门口", "Ximenkou", 23.12796, 113.25035),
                    ("公园前", "Gongyuanqian", 23.1281, 113.258849), ("农讲所", "Peasant Movement Institute", 23.129194, 113.270205),
                    ("烈士陵园", "Martyrs' Park", 23.129327, 113.280107), ("东山口", "Dongshankou", 23.126486, 113.290164),
                    ("杨箕", "Yangji", 23.130085, 113.302609), ("体育西路", "Tiyu Xilu", 23.133818, 113.316135),
                    ("体育中心", "Tianhe Sports Center", 23.137436, 113.322855), ("广州东站", "Guangzhou East Railway Station", 23.153749, 113.319046)]
    st = [dict(zh=z, en=en, xy=[round(c, 2) for c in proj(la, lo)]) for z, en, la, lo in stations_all]
    length = sum(math.dist(chain[i], chain[i + 1]) for i in range(len(chain) - 1))
    json.dump(dict(route=[[round(p[0], 2), round(p[1], 2)] for p in chain], stations=st, colour="#F3D03E",
                   origin_latlon=[LAT0, LON0], attribution="© OpenStreetMap contributors, ODbL 1.0"),
              open(os.path.join(OUT, "route_L1.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"route: {len(chain)} pts, length {length/1000:.2f} km (official 18.497 km), remaining unjoined segs {len(segs)}")


def corridor():
    f = os.path.join(RAW, "osm_corridor.json")
    if not os.path.exists(f):
        print("corridor: not downloaded (skip)"); return
    d = json.load(open(f, encoding="utf-8"))
    roads, water = [], []
    for e in d["elements"]:
        t = e.get("tags", {})
        if e["type"] == "way" and "highway" in t and "geometry" in e:
            g = [proj(p["lat"], p["lon"]) for p in e["geometry"] if p]
            g = simplify(g, 8.0, 3.0, closed=False)
            if len(g) >= 2 and t.get("tunnel") != "yes":
                roads.append(dict(hw=t["highway"], name=t.get("name", ""), pts=[[round(x, 1), round(y, 1)] for x, y in g]))
        if e["type"] in ("way", "relation") and (t.get("natural") == "water" or t.get("waterway") == "river"):
            if e["type"] == "way" and "geometry" in e:
                g = [proj(p["lat"], p["lon"]) for p in e["geometry"] if p]
                closed = len(g) > 3 and math.dist(g[0], g[-1]) < 0.5
                water.append(dict(kind="poly" if closed else "line", pts=[[round(x, 1), round(y, 1)] for x, y in simplify(g, 5.0, 2.0, closed)]))
            elif e["type"] == "relation":
                outers = [[proj(p["lat"], p["lon"]) for p in m["geometry"] if p] for m in e.get("members", []) if m.get("role") == "outer" and "geometry" in m]
                for ring in assemble_rings(outers):
                    water.append(dict(kind="poly", pts=[[round(x, 1), round(y, 1)] for x, y in simplify(ring, 5.0, 2.0)]))
    json.dump(dict(roads=roads, water=water), open(os.path.join(OUT, "corridor.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"corridor: roads {len(roads)} water {len(water)}")


if __name__ == "__main__":
    keys = sys.argv[1:] or list(STATIONS)
    for k in keys:
        if k in STATIONS:
            process(k)
    route()
    corridor()
