# -*- coding: utf-8 -*-
"""
Content authoring for GZL1 (system Python):  python -I scripts/03_author_content.py
Writes data/content/line.json, stations/<KEY>.json, npcs/<KEY>.json, commerce.json (docs/CONTENT.md).

Sources: official exit guide data (Guangzhou Metro public map API -> data/research/exits_official.json),
OpenStreetMap tiles (data/tiles), Wikipedia (Line 1 opening dates, A1 rolling stock, Chen Clan Academy).
Shops/products are DEMO placeholders until the project owner supplies real merchants and links.
Placement helpers snap shop doors onto building facades and keep points out of building footprints.
"""
import json, math, os, sys

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILES = os.path.join(ROOT, "data", "tiles")
OUT = os.path.join(ROOT, "data", "content")
OFF = json.load(open(os.path.join(ROOT, "data", "research", "exits_official.json"), encoding="utf-8"))


def L(zh, en):
    return {"zh": zh, "en": en}


# ------------------------------------------------------------------ geometry helpers
def load_tile(key):
    return json.load(open(os.path.join(TILES, f"{key}.json"), encoding="utf-8"))


def pip(x, y, poly):
    ins = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            ins = not ins
        j = i
    return ins


def inside_building(tile, x, y, pad=0.0):
    for b in tile["buildings"]:
        if pip(x, y, b["poly"]):
            return b
        if pad:
            for dx, dy in ((pad, 0), (-pad, 0), (0, pad), (0, -pad)):
                if pip(x + dx, y + dy, b["poly"]):
                    return b
    return None


def free_point(tile, x, y, pad=1.0, step=1.0):
    """Nearest point to (x,y) that is not inside a building (spiral search)."""
    if not inside_building(tile, x, y, pad):
        return (round(x, 1), round(y, 1))
    for r in range(1, 40):
        for k in range(16):
            a = 2 * math.pi * k / 16
            px, py = x + math.cos(a) * r * step, y + math.sin(a) * r * step
            if not inside_building(tile, px, py, pad):
                return (round(px, 1), round(py, 1))
    raise RuntimeError(f"no free point near {x},{y}")


# Entrance canopy as web/src/world/city/entrance.ts builds it and CityScene places it: centre 6.2 m behind
# the spawn, 5.2 m x 11 m plus roof overhang, opening facing the spawn heading.
CANOPY_BACK, CANOPY_W, CANOPY_L = 6.2, 5.8 + 0.6, 11.4 + 0.6  # 0.3 m clearance all round
MAIN_ROADS = {"motorway", "trunk", "trunk_link", "primary", "primary_link", "secondary", "secondary_link", "tertiary", "tertiary_link"}


def _seg_x(a, b, c, d):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def _poly_hit(p, q):
    if any(pip(x, y, q) for x, y in p) or any(pip(x, y, p) for x, y in q):
        return True
    return any(_seg_x(p[i], p[(i + 1) % len(p)], q[k], q[(k + 1) % len(q)]) for i in range(len(p)) for k in range(len(q)))


def _seg_dist(px, py, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy or 1e-9
    t = max(0.0, min(1.0, ((px - a[0]) * dx + (py - a[1]) * dy) / l2))
    return math.hypot(px - a[0] - t * dx, py - a[1] - t * dy)


def canopy_rect(x, y, hd):
    a = math.radians(hd)
    fx, fy = math.sin(a), math.cos(a)
    rx, ry = fy, -fx
    cx, cy = x - fx * CANOPY_BACK, y - fy * CANOPY_BACK
    return [(cx + rx * sx * CANOPY_W / 2 + fx * sz * CANOPY_L / 2, cy + ry * sx * CANOPY_W / 2 + fy * sz * CANOPY_L / 2)
            for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def exit_ok(tile, x, y, hd, clear_ahead=8.0):
    """True if the canopy stands clear of buildings and carriageways, the spawn is outside buildings with
    a little room, and nothing blocks the first `clear_ahead` metres of the view."""
    rect = canopy_rect(x, y, hd)
    for b in tile["buildings"]:
        if b["poly"] and _poly_hit(rect, b["poly"]):
            return False
    if inside_building(tile, x, y, pad=1.0):
        return False
    pts = rect + [((rect[0][0] + rect[2][0]) / 2, (rect[0][1] + rect[2][1]) / 2)]
    for r in tile["roads"]:
        if r.get("hw") not in MAIN_ROADS or r.get("bridge") or r.get("tunnel"):
            continue
        half = max(1.2, (r.get("w") or 4)) / 2
        for i in range(len(r["pts"]) - 1):
            if any(_seg_dist(px, py, r["pts"][i], r["pts"][i + 1]) < half for px, py in pts):
                return False
    a = math.radians(hd)
    for k in range(1, int(clear_ahead * 2) + 1):
        if inside_building(tile, x + math.sin(a) * k * 0.5, y + math.cos(a) * k * 0.5):
            return False
    return True


def view_clear(tile, x, y, hd, far=40.0, step=2.0):
    """Metres of open view straight ahead (up to `far`), so the player does not step out facing a wall."""
    a = math.radians(hd)
    fx, fy = math.sin(a), math.cos(a)
    ex, ey = x + fx * far, y + fy * far
    x0, x1, y0, y1 = min(x, ex), max(x, ex), min(y, ey), max(y, ey)
    near = [b for b in tile["buildings"] if b["poly"] and min(p[0] for p in b["poly"]) <= x1 and max(p[0] for p in b["poly"]) >= x0
            and min(p[1] for p in b["poly"]) <= y1 and max(p[1] for p in b["poly"]) >= y0]
    d = step
    while d <= far:
        if any(pip(x + fx * d, y + fy * d, b["poly"]) for b in near):
            return d
        d += step
    return far


def place_exit(tile, x, y, hd):
    """Spawn (position, heading) close to the authored one with a clear canopy (exit_ok), preferring a long
    open view ahead: cost = metres moved + degrees turned * 0.06 + 0.4 per metre of view short of 25 m."""
    def cost_of(px, py, h, r, dh):
        return r + abs(dh) * 0.06 + max(0.0, 25.0 - view_clear(tile, px, py, h)) * 0.4
    best = None
    if exit_ok(tile, x, y, hd):
        best = (cost_of(x, y, hd, 0, 0), x, y, hd)
        if best[0] == 0:
            return x, y, hd
    for dh in (0, 15, -15, 30, -30, 45, -45, 60, -60, 90, -90, 120, -120, 150, -150, 180):
        h = (hd + dh) % 360
        for r in range(0, 21):
            if best and r + abs(dh) * 0.06 >= best[0]:
                break
            for k in range(max(1, r * 4)):
                a = 2 * math.pi * k / max(1, r * 4)
                rx_, ry_ = round(x + math.cos(a) * r, 1), round(y + math.sin(a) * r, 1)
                if not exit_ok(tile, rx_, ry_, h):
                    continue
                c = cost_of(rx_, ry_, h, r, dh)
                if not best or c < best[0]:
                    best = (c, rx_, ry_, h)
    if not best:
        raise RuntimeError(f"no clear exit spawn near {x},{y}")
    return best[1], best[2], best[3]


def facade_door(tile, x, y, want_name=None):
    """Snap (x,y) to the closest building facade; returns door point (on the facade, 0.2 m out) + heading."""
    best = None
    for b in tile["buildings"]:
        if want_name and b["name"] != want_name:
            continue
        poly = b["poly"]
        n = len(poly)
        for i in range(n):
            ax, ay = poly[i]; bx, by = poly[(i + 1) % n]
            dx, dy = bx - ax, by - ay
            l2 = dx * dx + dy * dy
            if l2 < 4.0:
                continue
            t = max(0.15, min(0.85, ((x - ax) * dx + (y - ay) * dy) / l2))
            px, py = ax + dx * t, ay + dy * t
            d = math.hypot(x - px, y - py)
            if best is None or d < best[0]:
                ln = math.sqrt(l2)
                nx, ny = dy / ln, -dx / ln          # outward for CCW polygons
                best = (d, px + nx * 0.2, py + ny * 0.2, nx, ny, b)
    if best is None:
        raise RuntimeError("no facade")
    _, px, py, nx, ny, b = best
    heading = (math.degrees(math.atan2(nx, ny)) + 360) % 360
    return round(px, 2), round(py, 2), round(heading, 1), b


def official_letters(key):
    out = {}
    for x in OFF[key]["letters"]:
        guides = x.get("listGuideCn") or []
        guides_en = x.get("listGuideEn") or []
        out.setdefault(x["letter"], (x.get("nameCn", ""), guides, guides_en))
    return out


EXIT_TEXT = {  # verified corrections to the operator's exit-guide text (see .tmp/factcheck_corrections.md)
    ("DSK", "A"): ("中山二路（暂时关闭）", "Zhongshan 2nd Road (temporarily closed)"),
    ("TYXL", "C"): (None, "Tianhenan 1 Lu / Teemall (South Gate)"),
    ("TYXL", "E"): (None, "Tianhe Office of Guangzhou Nansha Notary Office / Guangzhou Tianhe Sports Center"),
}
FW = str.maketrans({"，": ", ", "（": " (", "）": ")", "；": "; ", "：": ": ", "、": ", "})


def fix_exit_text(key, letter, zh, en):
    fz, fe = EXIT_TEXT.get((key, letter), (None, None))
    zh = fz or zh
    en = fe or en
    if en:
        en = " ".join(en.translate(FW).split()).replace("( ", "(").replace(" )", ")").replace(" ,", ",")
    return zh, en


def exits_for(key, tile, scene_spawns, status_override=None):
    """Exit list from the official guide data; OSM entrance positions where mapped."""
    osm = {}
    for e in tile["entrances"]:
        ref = e["ref"].split("(")[0].split(" ")[0]
        osm.setdefault(ref, [e["x"], e["y"]])
    res = []
    for letter, (name, g, ge) in sorted(official_letters(key).items()):
        st = "open"
        if "关闭" in name or "封闭" in name or "暂时关闭" in "".join(g):
            st = "closed"
        if status_override and letter in status_override:
            st = status_override[letter]
        zh = "、".join(g) if g else name
        en = " / ".join(s.strip().replace("  ", " ") for s in ge) if ge else ""
        if st == "closed" and not g:
            zh = name.replace("（", "（").strip()
            en = en or "Closed temporarily"
        zh, en = fix_exit_text(key, letter, zh, en)
        ex = {"ref": letter, "status": st, "leadsTo": L(zh, en or zh), "scene": letter in scene_spawns, "osm": osm.get(letter)}
        if letter in scene_spawns:
            sx, sy, hd = scene_spawns[letter]
            px, py = free_point(tile, sx, sy, pad=0.6)
            px, py, hd = place_exit(tile, px, py, hd)
            if (px, py, hd) != (sx, sy, scene_spawns[letter][2]):
                print(f"  exit {key} {letter}: spawn {sx},{sy} hd {scene_spawns[letter][2]} -> {px},{py} hd {hd}")
            ex["spawn"] = {"x": px, "y": py, "heading": hd}
        res.append(ex)
    return res


def shop(tile, sid, near, name, cat, facade, products, address, kind="shop", building=None):
    x, y, hd, b = facade_door(tile, near[0], near[1], building)
    return {"id": sid, "name": name, "category": cat, "x": x, "y": y, "heading": hd, "facade": facade, "kind": kind,
            "realAddress": address, "source": f"https://www.openstreetmap.org/way/{b['id']}", "products": products}


def pt(tile, x, y, pad=0.8):
    return free_point(tile, x, y, pad)


# ================================================================== line
STATIONS = [("XL", "西塱", "Xilang"), ("KK", "坑口", "Kengkou"), ("HDW", "花地湾", "Huadiwan"), ("FC", "芳村", "Fangcun"),
            ("HS", "黄沙", "Huangsha"), ("CSL", "长寿路", "Changshou Lu"), ("CJC", "陈家祠", "Chen Clan Academy"),
            ("XMK", "西门口", "Ximenkou"), ("GYQ", "公园前", "Gongyuanqian"), ("NJS", "农讲所", "Peasant Movement Institute"),
            ("LSLY", "烈士陵园", "Martyrs' Park"), ("DSK", "东山口", "Dongshankou"), ("YJ", "杨箕", "Yangji"),
            ("TYXL", "体育西路", "Tiyu Xilu"), ("TYZX", "体育中心", "Tianhe Sports Center"), ("GZDZ", "广州东站", "Guangzhou East Railway Station")]
TRANSFERS = {"XL": ["GF", "10", "22"], "FC": ["11", "22"], "HS": ["6"], "CJC": ["8"], "GYQ": ["2"], "DSK": ["6"], "YJ": ["5"], "TYXL": ["3"], "GZDZ": ["3", "11"]}
EXPLORABLE = {"XL", "CJC", "XMK", "LSLY", "DSK", "TYXL"}

MEMORIES = [
    ("M01", "1997", "XL-KK", L("第一班车", "The first train"),
     L("1997年6月28日，1号线西塱至黄沙段开通，广州从此有了地铁。两年后的1999年6月28日，全线贯通至广州东站。",
       "On 28 June 1997 the Xilang-Huangsha section of Line 1 opened: Guangzhou had a metro. Two years later, on 28 June 1999, the full line to Guangzhou East Railway Station opened.")),
    ("M02", "1997", "KK-HDW", L("阳光里的地铁", "A metro in the sunshine"),
     L("西塱到坑口一段在地面行驶，车窗外是芳村的厂房、花圃与车辆段。全线只有西塱、坑口两站在地面，这是乘客在1号线上看得到日光的一段。",
       "Between Xilang and Kengkou the trains run at ground level, past Fangcun's workshops, nurseries and the depot. Only these two stations on Line 1 are above ground, so this is the stretch where riders see daylight.")),
    ("M03", "1997", "HDW-FC", L("“大西”列车", "The 'Daxi' trains"),
     L("1号线最早的A1型列车由德国Adtranz与西门子在1996至1998年间制造，常被昵称为“大西”。",
       "Line 1's first A1 cars were built by Adtranz and Siemens between 1996 and 1998. They are often nicknamed 'Daxi'.")),
    ("M04", "1997", "FC-HS", L("穿过珠江", "Under the Pearl River"),
     L("列车在芳村与黄沙之间从珠江底下穿过，由珠江南岸的芳村进入老城西关。",
       "Between Fangcun and Huangsha the line dives beneath the Pearl River, from Fangcun on the south bank into the old western city.")),
    ("M05", "1999", "CSL-CJC", L("西关小姐", "Xiguan ladies"),
     L("长寿路、陈家祠一带属于西关。老广常说“东山少爷，西关小姐”，西关大屋与趟栊门曾是富商人家的标志，骑楼街上则商铺林立。",
       "Changshou Lu and Chen Clan Academy lie in Xiguan. An old Cantonese saying pairs 'Dongshan young masters' with 'Xiguan young ladies': Xiguan was the merchants' quarter of grand houses and arcades.")),
    ("M06", "1999", "XMK-GYQ", L("老城中轴", "The old city axis"),
     L("公园前站位于北京路与中山路一带，是广州老城的中心。后来2号线开通，这里成为广州最早的地铁换乘站之一。",
       "Gongyuanqian sits by Beijing Lu and Zhongshan Lu, the heart of the old city. Once Line 2 opened it became one of Guangzhou's first metro interchanges.")),
    ("M07", "1999", "LSLY-DSK", L("东山少爷", "Dongshan young masters"),
     L("东山口以东山洋楼闻名。二十世纪初，传教士、归国华侨与官员在这里兴建了一片红砖小楼和花园。",
       "Dongshankou is known for its red-brick villas, built in the early 20th century by missionaries, returning overseas Chinese and officials.")),
    ("M08", "1999", "YJ-TYXL", L("从农田到天河", "From fields to Tianhe"),
     L("1987年第六届全国运动会在新建的天河体育中心举行，周边从田野逐步变成今天的天河中央商务区。",
       "In 1987 the 6th National Games were held at the new Tianhe Sports Center; the fields around it gradually became today's Tianhe CBD.")),
    ("M09", "1999", "TYXL-TYZX", L("天河城", "Teemall"),
     L("1996年开业的天河城常被称为“中国第一Mall”，天河路商圈随之兴旺起来。",
       "Teemall opened in 1996. Often called 'China's first mall', it helped the Tianhe Road shopping district take off.")),
    ("M10", "1999", "DSK-YJ", L("黄色的1号线", "Yellow Line 1"),
     L("1号线的线路色是黄色。从线路图到站内导向标识，这一抹黄色帮乘客一眼认出1号线。",
       "Line 1's colour is yellow. On maps and station signs, that yellow tells riders at a glance which line they are on.")),
]


def build_line():
    r = load_tile("route_L1") if os.path.exists(os.path.join(TILES, "route_L1.json")) else None
    old = json.load(open(os.path.join(OUT, "line.json"), encoding="utf-8"))
    xy = {s["key"]: s["xy"] for s in old["stations"]}
    segs = old["segments"]
    stations = []
    for i, (k, zh, en) in enumerate(STATIONS):
        stations.append({"key": k, "name": L(zh, en), "order": i, "explorable": k in EXPLORABLE,
                         "level": "ground" if k in ("XL", "KK") else "underground", "transfers": TRANSFERS.get(k, []), "xy": xy[k]})
    return {"id": "L1", "name": L("广州地铁1号线", "Guangzhou Metro Line 1"), "colour": "#F3D03E", "opened": "1997-06-28",
            "stations": stations, "segments": segs,
            "memories": [{"id": i, "year": y, "segment": sg, "title": t, "body": b} for i, y, sg, t, b in MEMORIES]}


# ================================================================== stations
def dsk():
    t = load_tile("DSK")
    exits = exits_for("DSK", t, {"F": (-25.0, -46.0, 196), "E": (20.0, -50.0, 230)}, {"A": "closed"})
    villa_corner = pt(t, -82.0, -214.0)
    shops = [
        shop(t, "DSK-S1", (-96.0, -205.0), L("红砖手信（示例店铺）", "Red Brick Gifts (demo shop)"), L("文创手信", "Gifts & crafts"), "brick",
             ["DSK-P1", "DSK-P2", "DSK-P3", "DSK-P4"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed")),
        shop(t, "DSK-S2", (-58.0, -228.0), L("东山茶室（示例餐厅）", "Dongshan Tea Room (demo restaurant)"), L("粤式茶点", "Cantonese dim sum"), "brick",
             ["DSK-D1", "DSK-D2", "DSK-D3", "DSK-D4", "DSK-D5", "DSK-D6", "DSK-D7", "DSK-D8"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant"),
    ]
    info = [
        ("DSK-I1", (-28.0, -62.0), "", L("东山口：东山的路口", "Dongshankou: the way into Dongshan"),
         L("“东山”一名可追溯到明代：成化年间，太监韦眷在老城东面的小山岗上建了东山寺，这一带由此得名。二十世纪初，这里还是城郊，随着道路修通和新式住宅兴起，东山逐渐成为广州的高级住宅区，“东山口”就是进入这片街区的路口。\n出站后沿署前路往南走，就进入了东山洋楼最集中的一带。",
           "The name Dongshan, 'East Hill', goes back to the Ming dynasty, when the eunuch Wei Juan built Dongshan Temple on a low hill east of the old city. In the early 20th century new roads and modern houses turned the suburb into one of Guangzhou's most desirable neighbourhoods; Dongshankou, 'the mouth of Dongshan', is the way in.\nWalk south along Shuqian Lu to reach the densest cluster of Dongshan's villas.")),
        ("DSK-I2", (-88.0, -222.0), "1920s-1930s", L("东山洋楼", "The red-brick villas of Dongshan"),
         L("庙前西街、龟岗大马路、恤孤院路一带保存着大量民国时期的红砖小楼。它们多建于二十世纪二三十年代，主人有归国华侨、政界人物和教会人士。红砖清水墙、拱形窗、外廊和带围墙的小花园，是这些建筑的共同特点。\n老广说“东山少爷，西关小姐”，前半句说的就是住在这里的富家子弟，后半句则指城西西关的商户千金。",
           "Around Miaoqian Xijie, Guigang Damalu and Xuguyuan Lu stand many Republic-era red-brick villas, mostly built in the 1920s and 1930s for returning overseas Chinese, officials and church families. Fair-faced red brick, arched windows, verandas and small walled gardens are their signature.\nThe old saying 'Dongshan young masters, Xiguan young ladies' pairs the well-off sons of these households with the merchants' daughters of Xiguan in the west of the city.")),
        ("DSK-I3", (165.0, -150.0), "early 1900s", L("教会与东山的开发", "Missionaries and the making of Dongshan"),
         L("二十世纪初，美国南方浸信会的传教士在东山建起教堂、学校和医院，周边道路和住宅随之兴起。今天的基督教东山堂就在寺贝通津一带，红砖教堂是东山街区的地标之一。",
           "In the early 1900s American Southern Baptist missionaries built a church, schools and a hospital in Dongshan, and roads and houses followed. The red-brick Tung Shan church near Sibei Tongjin is still one of the neighbourhood's landmarks.")),
        ("DSK-I4", (168.0, -205.0), "", L("百年名校", "Century-old schools"),
         L("培正、培道两所浸信会学校早在二十世纪初就落户东山，至今已逾百年；培道女中的校园后来成为广州市第七中学。两校校园里仍留存着不少老建筑，讲述着这段教育历史。",
           "The Baptist schools Pui Ching and Pui To settled in Dongshan in the early 1900s, more than a century ago; Pui To's campus is now Guangzhou No.7 Middle School. Both campuses keep many historic buildings that tell this story.")),
        ("DSK-I5", (112.0, -318.0), "1923", L("恤孤院路与中共三大", "Xuguyuan Lu and the CPC's Third Congress"),
         L("1923年6月12日至20日，中国共产党第三次全国代表大会在广州东山恤孤院后街31号（今恤孤院路3号）召开。会址原建筑后来毁于日军轰炸，今天的中共三大会址纪念馆就建在原址上；附近新河浦的春园，据记载曾是部分代表的住所。",
           "From 12 to 20 June 1923 the Communist Party of China held its Third National Congress at what is now 3 Xuguyuan Lu in Dongshan. The original building was later destroyed by Japanese bombing; a memorial museum now stands on the site, and the nearby Chunyuan villa on Xinhepu is recorded as housing some of the delegates.")),
        ("DSK-I6", (-62.0, -150.0), "", L("老东山的日常", "Everyday Dongshan"),
         L("署前路一带是东山街坊买菜、逛街的地方。老百货商店、街市和小吃店是几代人的共同记忆；如今红砖楼里又开出了咖啡店、书店和设计师小店，老街区有了新的生活。",
           "Shuqian Lu is where Dongshan residents have long shopped: old department stores, the wet market and snack shops are shared memories. Today the old villas also house cafés, bookshops and designer stores, giving the neighbourhood a new life.")),
    ]
    return t, {
        "key": "DSK", "name": L("东山口", "Dongshankou"), "level": "underground", "platformType": "island", "transfers": ["6"],
        "intro": L("东山洋楼与新河浦的红砖小巷，老洋房里开满了小店。可换乘6号线。", "Red-brick villas and quiet lanes of Dongshan, now full of small shops. Interchange with Line 6."),
        "story": {"title": L("东山少爷的街区", "The quarter of the Dongshan young masters"),
                  "body": L("从东山口F口出站，沿署前路往南走一两百米，楼房慢慢变矮，红砖小楼和老树出现在路两边。一百年前，这里是城东的新住宅区；1999年，1号线把它和整座城市连在了一起。",
                            "Leave by exit F and walk a couple of hundred metres south along Shuqian Lu: the buildings get lower and red-brick villas and old trees appear. A century ago this was the city's new eastern suburb; in 1999 Line 1 joined it to the rest of the city.")},
        "tile": "DSK", "exits": exits,
        "infoPoints": [{"id": i, "title": tt, "body": bd, "era": era, "x": pt(t, *p)[0], "y": pt(t, *p)[1], "anchor": tt} for i, p, era, tt, bd in info],
        "checkinSpots": [{"id": "DSK-CK1", "name": L("庙前西街 · 红砖洋楼", "Miaoqian Xijie · red-brick villas"), "x": villa_corner[0], "y": villa_corner[1],
                          "radius": 12, "stamp": {"motif": L("红砖洋楼与外廊", "Red-brick villa with veranda"), "colour": "#B5473A"}}],
        "landmarks": [{"id": "DSK-L1", "name": L("基督教东山堂", "Tung Shan Church"), "x": 181.0, "y": -128.0, "built": "1900s", "kind": "church", "visual": "red brick church"},
                      {"id": "DSK-L2", "name": L("东山洋楼群", "Dongshan villas"), "x": -95.0, "y": -222.0, "built": "1920s-1930s", "kind": "villa", "visual": "2-3 storey red brick villas"}],
        "shops": shops,
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org", "https://en.wikipedia.org/wiki/Line_1_(Guangzhou_Metro)"],
    }


def xl():
    t = load_tile("XL")
    exits = exits_for("XL", t, {"E": (80.0, -78.0, 300)})
    return t, {
        "key": "XL", "name": L("西塱", "Xilang"), "level": "ground", "platformType": "island", "transfers": ["GF", "10", "22"],
        "intro": L("1号线西端起点，地面车站，旁边就是西塱车辆段。可换乘广佛线、10号线和22号线。", "Western terminus at ground level beside the Xilang depot. Interchange with the Guangfo Line, Line 10 and Line 22."),
        "story": {"title": L("从这里出发", "Where it all started"),
                  "body": L("1997年6月28日，1号线首段从西塱开到黄沙。近三十年来，列车每天从这片露天的站台出发，驶过芳村，钻入珠江底。",
                            "On 28 June 1997 the first section of Line 1 opened from Xilang to Huangsha. For nearly thirty years trains have left these open-air platforms every day, crossed Fangcun and dived under the Pearl River.")},
        "tile": "XL", "exits": exits,
        "infoPoints": [
            {"id": "XL-I1", "title": L("1号线的起点", "Start of Line 1"), "era": "1997",
             "body": L("西塱站是1号线的西端起点。1997年6月28日西塱至黄沙段开通，1999年6月28日全线贯通到广州东站，全长约18.5公里，共16座车站。",
                       "Xilang is the western terminus of Line 1. The Xilang-Huangsha section opened on 28 June 1997 and the full 18.5 km line with 16 stations on 28 June 1999."),
             "x": pt(t, 66.0, -58.0)[0], "y": pt(t, 66.0, -58.0)[1], "anchor": L("西塱站", "Xilang station")},
            {"id": "XL-I2", "title": L("地面段", "The open-air section"), "era": "1997-",
             "body": L("西塱至坑口之间的线路在地面上行驶，乘客能在车窗里看到阳光、厂房和车辆段。1号线其余各站都在地下，这段露天线路近三十年来一直是它的一张名片。",
                       "Between Xilang and Kengkou the line runs at ground level, with sunlight, workshops and the depot outside the windows. Every other station on Line 1 is underground, so for nearly thirty years this open-air stretch has been one of the line's signatures."),
             "x": pt(t, 40.0, 10.0)[0], "y": pt(t, 40.0, 10.0)[1], "anchor": L("露天轨道", "Open-air tracks")},
            {"id": "XL-I3", "title": L("西塱车辆段", "Xilang depot"),
             "body": L("站台旁的大片厂房属于西塱车辆段，1号线的列车在这里停放、检修和清洗。", "The large sheds beside the platforms belong to the Xilang depot, where Line 1 trains are stabled, serviced and washed."),
             "x": pt(t, 70.0, 20.0)[0], "y": pt(t, 70.0, 20.0)[1], "anchor": L("车辆段", "Depot"), "era": ""},
            {"id": "XL-I4", "title": L("花地", "Huadi, the flower land"),
             "body": L("西塱所在的芳村，花地一带早在九世纪就以花圃闻名，种花育苗的传统延续至今。如今的花地大道、花地湾站都沿用了这个地名。", "Fangcun, where Xilang lies, has been known for the flower nurseries of Huadi since as early as the 9th century, and the trade continues today. Huadi Avenue and Huadiwan station carry the name."),
             "x": pt(t, 120.0, -150.0)[0], "y": pt(t, 120.0, -150.0)[1], "anchor": L("花地大道", "Huadi Avenue"), "era": ""},
        ],
        "checkinSpots": [{"id": "XL-CK1", "name": L("西塱 · 地面段", "Xilang · open-air section"), "x": pt(t, 52.0, -20.0)[0], "y": pt(t, 52.0, -20.0)[1], "radius": 14,
                          "stamp": {"motif": L("地面行驶的列车与花", "Train at ground level, with flowers"), "colour": "#B5473A"}}],
        "landmarks": [],
        "shops": [
            shop(t, "XL-S1", (71.5, -64.0), L("花地手信（示例店铺）", "Huadi Gifts (demo shop)"), L("花卉手信", "Flower gifts"), "brick",
                 ["XL-P1", "XL-P2", "XL-P3"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed")),
            shop(t, "XL-S2", (56.2, -116.5), L("芳村茶居（示例餐厅）", "Fangcun Tea House (demo restaurant)"), L("粤式茶点", "Cantonese dim sum"), "brick",
                 ["XL-D1", "XL-D2", "XL-D3", "XL-D4", "XL-D5"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant"),
        ],
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org", "https://en.wikipedia.org/wiki/Line_1_(Guangzhou_Metro)"],
    }


def cjc():
    t = load_tile("CJC")
    exits = exits_for("CJC", t, {"E": (-52.0, 36.0, 310), "D": (-96.0, -12.0, 340)})
    s1 = shop(t, "CJC-S1", (-10.0, -62.0), L("广彩广绣坊（示例店铺）", "Canton Porcelain & Embroidery (demo shop)"), L("岭南工艺", "Lingnan crafts"), "lingnan",
              ["CJC-P1", "CJC-P2", "CJC-P3"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed"))
    s2 = shop(t, "CJC-S2", (-91.4, -64.9), L("西关茶楼（示例餐厅）", "Xiguan Teahouse (demo restaurant)"), L("粤式茶点", "Cantonese dim sum"), "brick",
              ["CJC-D1", "CJC-D2", "CJC-D3", "CJC-D4", "CJC-D5"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant")
    return t, {
        "key": "CJC", "name": L("陈家祠", "Chen Clan Academy"), "level": "underground", "platformType": "island", "transfers": ["8"],
        "intro": L("西关的门户。出站即是陈氏书院，岭南工艺的殿堂。可换乘8号线。", "Gateway to Xiguan, steps from the Chen Clan Academy, a hall of Lingnan crafts. Interchange with Line 8."),
        "story": {"title": L("七十二县的书院", "An academy of 72 counties"),
                  "body": L("陈家祠由广东七十二县的陈姓宗亲合资兴建，1888年开始筹建，1893年落成（一说1894年），既是合族祠，也是族中子弟赴省城应考时落脚的书院。",
                            "The Chen Clan Academy was funded by Chen families from 72 counties of Guangdong. Planning began in 1888 and the hall was completed in 1893 (some sources say 1894): an ancestral hall and a lodging for young clansmen sitting the examinations in the provincial capital.")},
        "tile": "CJC", "exits": exits,
        "infoPoints": [
            {"id": "CJC-I1", "title": L("陈氏书院", "Chen Clan Academy"), "era": "1888-1893",
             "body": L("陈家祠又称陈氏书院，位于中山七路。它由广东七十二县陈姓宗亲合资兴建，清光绪十四年（1888年）开始筹建，光绪十九年（1893年）落成（一说1894年）。1988年被列为全国重点文物保护单位。",
                       "Also called the Chen Clan Academy, the hall on Zhongshan 7th Road was funded by Chen families from 72 counties. Planning began in 1888 and it was completed in 1893 (some sources say 1894). It was listed as a Major National Heritage Site in 1988."),
             "x": pt(t, -128.0, 58.0)[0], "y": pt(t, -128.0, 58.0)[1], "anchor": L("头门", "Main gate")},
            {"id": "CJC-I2", "title": L("屋脊上的城市", "A city on the roof ridges"), "era": "",
             "body": L("陈家祠以“三雕两塑一铸一画”闻名：木雕、石雕、砖雕，灰塑、陶塑，铜铁铸和彩绘。屋脊上的陶塑人物、楼阁和花果多达数百个，讲述着戏曲和民间故事。",
                       "The academy is famed for its 'three carvings, two sculptures, one casting and one painting': wood, stone and brick carving, lime-plaster and ceramic sculpture, cast bronze and iron, and painting. Hundreds of ceramic figures, pavilions and fruits crowd the ridges, acting out operas and folk tales."),
             "x": pt(t, -100.0, 70.0)[0], "y": pt(t, -100.0, 70.0)[1], "anchor": L("屋脊陶塑", "Ridge ceramics")},
            {"id": "CJC-I3", "title": L("广东民间工艺博物馆", "Guangdong Folk Arts Museum"), "era": "1959",
             "body": L("1959年，这里辟为广东民间工艺馆（1994年更名为广东民间工艺博物馆），收藏和展示广彩、广绣、牙雕、木雕等岭南工艺。",
                       "In 1959 the hall became the Guangdong Folk Arts Hall, renamed the Guangdong Folk Arts Museum in 1994. It collects and shows Canton porcelain, Canton embroidery, ivory and wood carving and other Lingnan crafts."),
             "x": pt(t, -150.0, 60.0)[0], "y": pt(t, -150.0, 60.0)[1], "anchor": L("博物馆", "Museum")},
            {"id": "CJC-I4", "title": L("西关", "Xiguan"), "era": "",
             "body": L("陈家祠一带属于西关，是广州老城西门外的商业与居住区。西关大屋、趟栊门、满洲窗和骑楼街，是西关人家的典型风貌。",
                       "This is Xiguan, the merchant and residential quarter outside the old city's west gate. Grand Xiguan houses, sliding-bar 'tanglong' doors, coloured-glass 'Manchurian' windows and arcade streets mark its character."),
             "x": pt(t, -40.0, 0.0)[0], "y": pt(t, -40.0, 0.0)[1], "anchor": L("陈家祠广场", "Academy square")},
        ],
        "checkinSpots": [{"id": "CJC-CK1", "name": L("陈家祠 · 聚贤堂", "Chen Clan Academy · Juxian Hall"), "x": -128.7, "y": 115.1, "radius": 4,
                          "stamp": {"motif": L("书院屋脊", "The academy's roof ridge"), "colour": "#B5473A"}}],
        "landmarks": [{"id": "CJC-L1", "name": L("陈家祠", "Chen Clan Academy"), "x": -128.5, "y": 116.3, "heading": 189, "replaceRadius": 45, "built": "1888-1893", "kind": "chen_hall", "visual": "/assets/export/kit/SM_ChenHall.glb"}],
        "shops": [s1, s2],
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org", "https://en.wikipedia.org/wiki/Chen_Clan_Ancestral_Hall"],
    }


def xmk():
    t = load_tile("XMK")
    exits = exits_for("XMK", t, {"C": (44.0, 52.0, 0), "D": (-30.0, 22.0, 330)})
    return t, {
        "key": "XMK", "name": L("西门口", "Ximenkou"), "level": "underground", "platformType": "island", "transfers": [],
        "intro": L("广州古城西门所在，光孝寺与骑楼老街就在附近。", "Site of the old city's west gate, near Guangxiao Temple and the arcade streets."),
        "story": {"title": L("城门不在，地名还在", "The gate is gone, the name remains"),
                  "body": L("“西门口”就是明清广州城西门的门口。城墙在二十世纪初拆除修路，地名却一直留到今天，成了1号线的站名。",
                            "Ximenkou means 'at the West Gate' of Ming and Qing Guangzhou. The walls came down in the early 20th century to make way for roads, but the name survived, and became a Line 1 station.")},
        "tile": "XMK", "exits": exits,
        "infoPoints": [
            {"id": "XMK-I1", "title": L("古城西门", "The old West Gate"), "era": "Ming-Qing",
             "body": L("明清时期，广州城的西门就在这一带，城门外便是商业繁盛的西关。二十世纪初广州拆城墙、修马路，城门消失了，“西门口”的名字保留了下来。",
                       "In Ming and Qing times the city's west gate stood here, with the bustling Xiguan district outside. In the early 20th century the walls were pulled down for roads; the gate vanished, the name stayed."),
             "x": pt(t, -10.0, 10.0)[0], "y": pt(t, -10.0, 10.0)[1], "anchor": L("西门口", "Ximenkou")},
            {"id": "XMK-I2", "title": L("未有羊城，先有光孝", "'Guangxiao before the city'"), "era": "",
             "body": L("从C口出站往北就是光孝寺。广州有“未有羊城，先有光孝”的说法，形容这座古寺历史之久。禅宗六祖慧能曾在此剃度。",
                       "North of exit C is Guangxiao Temple. A local saying claims 'Guangxiao came before the city', so old is the temple. Huineng, the Sixth Patriarch of Chan Buddhism, was tonsured here."),
             "x": pt(t, 48.0, 80.0)[0], "y": pt(t, 48.0, 80.0)[1], "anchor": L("光孝路", "Guangxiao Lu")},
        ],
        "checkinSpots": [
            {"id": "XMK-CK1", "name": L("西门口 · 古城西门", "Ximenkou · the old West Gate"), "x": pt(t, 10.0, 30.0)[0], "y": pt(t, 10.0, 30.0)[1], "radius": 14,
             "stamp": {"motif": L("城门与雉堞", "City gate and battlements"), "colour": "#B5473A"}},
            {"id": "XMK-CK2", "name": L("光孝寺 · 山门", "Guangxiao Temple · gate"), "x": 35.5, "y": 47.0, "radius": 8,
             "stamp": {"motif": L("光孝寺大殿与菩提树", "Guangxiao hall and bodhi tree"), "colour": "#B5473A"}},
        ],
        "landmarks": [],
        "shops": [
            shop(t, "XMK-S1", (26.4, 59.8), L("光孝素斋（示例餐厅）", "Guangxiao Vegetarian (demo restaurant)"), L("素菜", "Vegetarian"), "brick",
                 ["XMK-D1", "XMK-D2", "XMK-D3", "XMK-D4", "XMK-D5"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant"),
            shop(t, "XMK-S2", (-5.7, 24.9), L("骑楼手信（示例店铺）", "Arcade Gifts (demo shop)"), L("西关手信", "Xiguan gifts"), "brick",
                 ["XMK-P1", "XMK-P2", "XMK-P3"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed")),
            {"id": "XMK-S3", "name": L("光孝寺（示例寺院）", "Guangxiao Temple (demo temple)"), "category": L("千年古刹", "A thousand-year temple"),
             "x": 40.0, "y": 47.0, "heading": 270.0, "facade": "lingnan", "kind": "temple",
             "realAddress": L("示例寺院，待寺院授权", "Demo temple, permission pending"),
             "source": "https://www.openstreetmap.org/relation/1234567", "products": ["XMK-P4", "XMK-P5", "XMK-P6"]},
        ],
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org"],
    }


def lsly():
    t = load_tile("LSLY")
    exits = exits_for("LSLY", t, {"D": (-63.0, 56.0, 0), "C": (118.0, 4.0, 20)}, {"B": "closed"})
    return t, {
        "key": "LSLY", "name": L("烈士陵园", "Martyrs' Park"), "level": "underground", "platformType": "island", "transfers": [],
        "intro": L("中山路旁的广州起义烈士陵园，木棉与松柏间的城市记忆。", "Guangzhou Uprising Martyrs' Park on Zhongshan Road, a place of remembrance among kapok and pine."),
        "story": {"title": L("1927年的冬天", "Winter, 1927"),
                  "body": L("1927年12月11日，广州起义爆发。为纪念起义中牺牲的人们，1957年这里建成了广州起义烈士陵园。从D口出站，可前往陵园正门。",
                            "On 11 December 1927 the Guangzhou Uprising broke out. The Martyrs' Park was completed here in 1957 in memory of those who died. Exit D leads to the park's main gate.")},
        "tile": "LSLY", "exits": exits,
        "infoPoints": [
            {"id": "LSLY-I1", "title": L("广州起义烈士陵园", "Guangzhou Uprising Martyrs' Park"), "era": "1927",
             "body": L("陵园为纪念1927年12月广州起义中牺牲的烈士而建，1957年建成。园内有起义纪念碑、烈士墓和广东革命历史博物馆，是全国爱国主义教育示范基地。",
                       "The park commemorates those who died in the Guangzhou Uprising of December 1927 and was completed in 1957. It holds the uprising monument, the martyrs' tomb and the Guangdong Museum of Revolutionary History, and is a national patriotic education site."),
             "x": pt(t, -63.0, 75.0)[0], "y": pt(t, -63.0, 75.0)[1], "anchor": L("陵园正门", "Main gate")},
        ],
        "checkinSpots": [{"id": "LSLY-CK1", "name": L("烈士陵园 · 正门", "Martyrs' Park · main gate"), "x": pt(t, -55.0, 70.0)[0], "y": pt(t, -55.0, 70.0)[1], "radius": 14,
                          "stamp": {"motif": L("纪念碑与木棉", "Monument and kapok blossom"), "colour": "#B5473A"}}],
        "landmarks": [],
        "shops": [
            shop(t, "LSLY-S1", (110.3, -2.2), L("陵园茶餐厅（示例餐厅）", "Martyrs' Park Cafe (demo restaurant)"), L("港式茶餐厅", "Hong Kong-style cafe"), "brick",
                 ["LSLY-D1", "LSLY-D2", "LSLY-D3", "LSLY-D4", "LSLY-D5"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant"),
            shop(t, "LSLY-S2", (-60.8, 47.1), L("红花文创（示例店铺）", "Red Flower Studio (demo shop)"), L("红色文创", "Memorial gifts"), "brick",
                 ["LSLY-P1", "LSLY-P2", "LSLY-P3"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed")),
        ],
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org"],
    }


def tyxl():
    t = load_tile("TYXL")
    exits = exits_for("TYXL", t, {"C": (108.0, 30.0, 20), "B": (116.0, -24.0, 120)})
    return t, {
        "key": "TYXL", "name": L("体育西路", "Tiyu Xilu"), "level": "underground", "platformType": "island", "transfers": ["3"],
        "intro": L("天河路商圈的核心，1号线与3号线的换乘大站。", "Heart of the Tianhe Road shopping district and the busy Line 1/Line 3 interchange."),
        "story": {"title": L("从田野到中轴", "From fields to the city's axis"),
                  "body": L("四十多年前，这里还是旧天河机场和城郊田野。1987年天河体育中心建成，1996年天河城开业，1999年1号线通车，天河一步步变成了广州新的城市中心。",
                            "Forty-odd years ago this was an old airfield amid suburban fields. The Tianhe Sports Center opened in 1987 and Teemall in 1996; with Line 1 arriving in 1999, Tianhe grew into Guangzhou's new centre.")},
        "tile": "TYXL", "exits": exits,
        "infoPoints": [
            {"id": "TYXL-I1", "title": L("天河体育中心", "Tianhe Sports Center"), "era": "1987",
             "body": L("天河体育中心为1987年第六届全国运动会而建，它的落成带动了天河从郊区变为城市新中心。", "Built for the 6th National Games in 1987, the Tianhe Sports Center pulled Tianhe from suburb to new city centre."),
             "x": pt(t, 60.0, 80.0)[0], "y": pt(t, 60.0, 80.0)[1], "anchor": L("体育中心", "Sports Center")},
            {"id": "TYXL-I2", "title": L("天河城", "Teemall"), "era": "1996",
             "body": L("C口出站即是天河城南门。1996年开业的天河城常被称为“中国第一Mall”，天河路商圈随之兴旺起来。", "Exit C opens onto Teemall's south gate. Opened in 1996 and often called 'China's first mall', it helped the Tianhe Road shopping district take off."),
             "x": pt(t, 120.0, 40.0)[0], "y": pt(t, 120.0, 40.0)[1], "anchor": L("天河城南门", "Teemall south gate")},
        ],
        "checkinSpots": [{"id": "TYXL-CK1", "name": L("体育西路 · 天河路商圈", "Tiyu Xilu · Tianhe Road"), "x": pt(t, 100.0, 50.0)[0], "y": pt(t, 100.0, 50.0)[1], "radius": 14,
                          "stamp": {"motif": L("城市天际线与体育场弧线", "Skyline and stadium arc"), "colour": "#B5473A"}},
                          {"id": "TYXL-CK2", "name": L("天环广场", "Parc Central"), "x": 112.0, "y": -39.8, "radius": 8,
                           "stamp": {"motif": L("天环广场穹顶", "The Parc Central dome"), "colour": "#B5473A"}},
                          {"id": "TYXL-CK3", "name": L("天河城", "Teemall"), "x": 147.0, "y": -18.5, "radius": 8,
                           "stamp": {"motif": L("天河城与天河路", "Teemall and Tianhe Road"), "colour": "#B5473A"}}],
        "landmarks": [],
        "shops": [
            shop(t, "TYXL-S1", (96.8, -44.1), L("天河茶室（示例餐厅）", "Tianhe Tea Room (demo restaurant)"), L("粤式茶点", "Cantonese dim sum"), "brick",
                 ["TYXL-D1", "TYXL-D2", "TYXL-D3", "TYXL-D4", "TYXL-D5"], L("示例餐厅，待商家入驻", "Demo restaurant, merchant to be confirmed"), kind="restaurant"),
            shop(t, "TYXL-S2", (66.6, -43.4), L("天河手信（示例店铺）", "Tianhe Gifts (demo shop)"), L("城市手信", "City gifts"), "brick",
                 ["TYXL-P1", "TYXL-P2", "TYXL-P3"], L("示例店铺，待商家入驻", "Demo shop, merchant to be confirmed")),
            shop(t, "TYXL-S3", (116.0, -44.0), L("天环广场（示例商场）", "Parc Central (demo mall)"), L("天河商圈 · 商场", "Tianhe retail · mall"), "modern",
                 ["TYXL-P4", "TYXL-P5", "TYXL-P6"], L("示例商场，待商家入驻", "Demo mall, merchants to be confirmed"), kind="mall"),
            {"id": "TYXL-S4", "name": L("天河城（示例商场）", "Teemall (demo mall)"), "category": L("天河商圈 · 商场", "Tianhe retail · mall"),
             "x": 147.0, "y": -22.5, "heading": 0.0, "facade": "modern", "kind": "mall",
             "realAddress": L("示例商场，待商家入驻", "Demo mall, merchants to be confirmed"),
             "source": "https://www.openstreetmap.org/way/585610434", "products": ["TYXL-P7", "TYXL-P8", "TYXL-P9"]},
        ],
        "sources": ["https://cs.gzmtr.com/", "https://www.openstreetmap.org"],
    }


# ================================================================== NPC dialogue
def staff(key, exit_hint, extra_q=None):
    nodes = {
        "greet": {"text": L("你好！需要帮忙吗？", "Hello! Can I help you?"),
                  "options": [
                      {"label": L("我想出站去逛逛，走哪个口？", "Which exit should I take to explore?"), "next": "exit", "action": None},
                      {"label": L("怎么坐车去别的站？", "How do I ride to another station?"), "next": "ride", "action": None},
                      {"label": L("打卡怎么玩？", "How does the stamp passport work?"), "next": "stamp", "action": None},
                      {"label": L("没事了，谢谢！", "Nothing, thanks!"), "next": None, "action": "close"}]},
        "exit": {"text": exit_hint,
                 "options": [{"label": L("帮我打开出口信息", "Show me the exits"), "next": None, "action": "open_exit_board"},
                             {"label": L("还有别的问题", "Another question"), "next": "greet", "action": None}]},
        "ride": {"text": L("在站台上靠近屏蔽门的上车点，选好目的站就能出发。打开线路图也可以选站。", "Go to a boarding point by the platform screen doors and choose a destination. You can also pick a station on the line map."),
                 "options": [{"label": L("打开线路图", "Open the line map"), "next": None, "action": "open_line_map"},
                             {"label": L("好的，谢谢", "Got it, thanks"), "next": None, "action": "close"}]},
        "stamp": {"text": L("从正确的出口出站，走到街上的红色打卡点就能盖章。六个站都集齐有徽章哦。", "Leave by the right exit and walk to the red check-in spot in the street to collect a stamp. Collect all six for a badge."),
                  "options": [{"label": L("看看我的护照", "Show my passport"), "next": None, "action": "open_passport"},
                              {"label": L("明白了", "Understood"), "next": None, "action": "close"}]},
    }
    return {"id": f"{key}-N1", "role": "staff", "name": L("站务员", "Station staff"), "scene": "platform", "shopId": None, "x": 0.0, "y": 0.0, "heading": 0,
            "anchor": "NPC_Staff_01", "dialog": {"start": "greet", "nodes": nodes}}


def clerk(key, sid, nid, name, x, y, hd, greet):
    return {"id": nid, "role": "clerk", "name": name, "scene": "shop", "shopId": sid, "x": x, "y": y, "heading": hd,
            "dialog": {"start": "greet", "nodes": {
                "greet": {"text": greet, "options": [
                    {"label": L("看看店里的东西", "Let me look around"), "next": None, "action": "open_shop"},
                    {"label": L("有什么推荐？", "Anything you'd recommend?"), "next": "rec", "action": None},
                    {"label": L("下次再来", "Maybe next time"), "next": None, "action": "close"}]},
                "rec": {"text": L("店里都是示例商品，商家入驻后会换成真实好物，海外也能直接下单。", "These are demo items for now. Once the merchant joins, real products appear here and can be ordered from overseas too."),
                        "options": [{"label": L("那我先看看", "I'll have a look"), "next": None, "action": "open_shop"}]}}}}


FOOD = {
    "XL": (L("今日有艇仔粥、布拉肠粉，白切鸡和烧鹅都有。", "Today we have sampan congee, rice rolls, poached chicken and roast goose."),
           L("艇仔粥要滚热，鱼片、花生、油条一齐食；布拉肠粉要薄滑，豉油自己调。白切鸡配姜葱蓉，烧鹅趁热食。", "The congee is served hot with fish, peanuts and fried dough; the rice rolls are silky with our own soy. Poached chicken comes with ginger-scallion dip, and the goose is best hot.")),
    "CJC": (L("西关茶楼，今日虾饺、干蒸烧卖、叉烧包都新鲜出炉。", "Xiguan teahouse: har gow, siu mai and char siu bao are fresh from the steamer."),
            L("虾饺要皮薄馅爽，烧卖要猪肉虾仁分明，叉烧包要蜜汁流心。再配一壶普洱，就是西关的早茶。", "Har gow should have a thin skin and springy filling; siu mai needs clear pork and prawn; char siu bao should have a honeyed centre. With a pot of pu'er, that is Xiguan morning tea.")),
    "XMK": (L("光孝素斋，今日罗汉斋、素叉烧、斋肠粉，清净又好味。", "Guangxiao vegetarian: Buddha's delight, vegetarian char siu and rice rolls today."),
            L("罗汉斋用当季时蔬，素叉烧是豆制品，斋肠粉配香菇青菜。光孝寺一带吃素，讲究清而不寡。", "Buddha's delight uses seasonal vegetables; the char siu is bean-curd based; the rice roll comes with mushroom and greens. Near Guangxiao Temple, vegetarian food is clean but never bland.")),
    "LSLY": (L("陵园茶餐厅，干炒牛河、菠萝油、丝袜奶茶，港式做法。", "Martyrs' Park Cafe: beef chow fun, pineapple buns and silk-stocking milk tea, Hong Kong style."),
             L("干炒牛河要有镬气，河粉不断；菠萝油要热包夹冻牛油；奶茶要茶胆够浓，撞奶才滑。", "The chow fun needs wok breath and unbroken noodles; the pineapple bun should be hot with cold butter; the milk tea needs a strong tea base and a smooth pull.")),
    "DSK": (L("今日有白切鸡、深井烧鹅，早茶点心都齐。", "Today we have poached chicken, roast goose and all the dim sum."),
            L("白切鸡要皮爽肉滑，蘸姜葱蓉最香；烧鹅要趁热，皮脆汁香。早茶就一盅两件：一壶茶配两样点心，慢慢倾偈。", "The poached chicken should be silky, with ginger-scallion dip; the roast goose is best hot, crisp-skinned and juicy. For yum cha, a pot of tea and two dim sum, and a long chat.")),
    "TYXL": (L("天河茶室，今日虾饺、烧鹅、白切鸡，写字楼落班都来食。", "Tianhe Tea Room: har gow, roast goose and poached chicken, busy after office hours."),
             L("虾饺一笼四只，烧鹅斩件上，白切鸡配姜葱。最后来碗双皮奶，甜而不腻。", "Four har gow to a basket, goose chopped to order, poached chicken with ginger-scallion. Finish with double-skin milk pudding, sweet but not heavy.")),
}


def waiter(key, sid, nid, x, y, hd):
    intro, sig = FOOD.get(key, FOOD["DSK"])
    return {"id": nid, "role": "owner", "name": L("茶室老板", "Teahouse owner"), "scene": "shop", "shopId": sid, "x": x, "y": y, "heading": hd,
            "dialog": {"start": "greet", "nodes": {
                "greet": {"text": L("欢迎光临！" + intro["zh"] + "先坐低，慢慢睇菜单。", "Welcome! " + intro["en"] + " Take a seat and look at the menu."),
                          "options": [{"label": L("看菜单点菜", "See the menu and order"), "next": None, "action": "open_menu"},
                                      {"label": L("有什么招牌菜？", "What do you recommend?"), "next": "signature", "action": None},
                                      {"label": L("“饮茶”是什么意思？", "What does 'yum cha' mean?"), "next": "yumcha", "action": None},
                                      {"label": L("我只是看看", "Just looking"), "next": None, "action": "close"}]},
                "signature": {"text": L(sig["zh"], sig["en"]),
                              "options": [{"label": L("各来一份", "One of each, please"), "next": None, "action": "open_menu"},
                                          {"label": L("先看看菜单", "Let me see the menu"), "next": None, "action": "open_menu"}]},
                "yumcha": {"text": L("饮茶就是广州人上茶楼，一盅两件：一壶茶配两样点心，慢慢倾偈（聊天）。", "'Yum cha' means going to a teahouse: a pot of tea and a couple of dim sum, and a long chat."),
                           "options": [{"label": L("那我也来一盅两件", "Then tea and two dim sum for me"), "next": None, "action": "open_menu"}]}}}}


def temple_staff():
    return [
        {"id": "XMK-T1", "role": "guide", "name": L("光孝寺法师", "Guangxiao monk"), "scene": "shop", "shopId": "XMK-S3", "x": 4, "y": 16, "heading": 200,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("阿弥陀佛。光孝寺是岭南最古老的寺院之一，素有“未有羊城，先有光孝”之说。想听哪一处？",
                                 "Welcome. Guangxiao is one of Lingnan's oldest temples; people say 'before Guangzhou, there was Guangxiao'. What would you like to hear?"),
                       "options": [{"label": L("大雄宝殿", "The Mahavira Hall"), "next": "hall", "action": None},
                                   {"label": L("瘗发塔与六祖", "The pagoda and Huineng"), "next": "pagoda", "action": None},
                                   {"label": L("菩提树", "The bodhi tree"), "next": "tree", "action": None},
                                   {"label": L("我自己走走", "I'll walk around"), "next": None, "action": "close"}]},
             "hall": {"text": L("大雄宝殿始建于东晋，唐代重修，殿内梭形柱与斗拱保留了唐宋建筑的特征。",
                                "The Mahavira Hall was first built in the Eastern Jin and rebuilt in the Tang; its shuttle-shaped columns and bracket sets keep Tang-Song features."),
                      "options": [{"label": L("去看看", "I'll take a look"), "next": None, "action": "close"}]},
             "pagoda": {"text": L("六祖惠能在光孝寺落发受戒，僧众把他的头发埋在瘗发塔下。塔是后世纪念他的地方。",
                                  "Huineng was ordained here; his hair was buried beneath the reliquary pagoda, which later generations built in his memory."),
                        "options": [{"label": L("去看看", "I'll take a look"), "next": None, "action": "close"}]},
             "tree": {"text": L("大殿后的菩提树相传是南朝梁天监年间从印度引种，六祖也在此树下剃度。原树枯死后，寺僧从南华寺取孙枝补种。",
                                "The bodhi tree behind the hall is said to descend from a seed brought from India in the Liang dynasty; Huineng was ordained beneath it. After the original died, the monks replanted a descendant from Nanhua Temple."),
                      "options": [{"label": L("去看看", "I'll take a look"), "next": None, "action": "close"}]},
         }}},
        {"id": "XMK-T2", "role": "tourist", "name": L("香客", "Worshipper"), "scene": "shop", "shopId": "XMK-S3", "x": -7, "y": 12, "heading": 90,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("今日人不多，殿里很静。你是第一次来光孝寺吗？",
                                 "It's quiet today. Is this your first time at Guangxiao?"),
                       "options": [{"label": L("第一次来", "First time"), "next": None, "action": "close"},
                                   {"label": L("来打卡", "Here for the stamp"), "next": None, "action": "close"}]},
         }}},
        {"id": "XMK-T3", "role": "tourist", "name": L("游客", "Visitor"), "scene": "shop", "shopId": "XMK-S3", "x": 8, "y": 9, "heading": 200,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("山门进来先看到天王殿，再往里是大雄宝殿，菩提树在殿后。慢慢行。",
                                 "From the gate you pass the Heavenly Kings Hall, then the Mahavira Hall; the bodhi tree is behind it. Take your time."),
                       "options": [{"label": L("多谢", "Thanks"), "next": None, "action": "close"}]},
         }}},
    ]


def passersby(key, n, tile):
    out = []
    return out


def chen_city():
    """Chen Hall (item 7): a guide at the visitor desk and tourists in the halls. City NPC coordinates are
    tile metres; the hall floor is found at runtime (floorAt), so they stand on the raised platform."""
    return [
        {"id": "CJC-CITY1", "role": "guide", "name": L("陈家祠讲解员", "Chen Clan guide"), "scene": "city", "shopId": "CJC-S1",
         "x": -123.1, "y": 95.3, "heading": 189,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("欢迎来到陈家祠。这里是清代的陈氏书院，也是广东民间工艺博物馆。想先听一段历史，还是看看文创？",
                                 "Welcome to the Chen Clan Academy, a Qing-era clan school and now the Guangdong Folk Arts Museum. Would you like the history first, or a look at the crafts?"),
                       "options": [{"label": L("介绍一下陈家祠", "Tell me its history"), "next": "history", "action": None},
                                   {"label": L("看看文创商品", "Show me the cultural gifts"), "next": None, "action": "open_shop"},
                                   {"label": L("我自己逛逛", "I'll look around"), "next": None, "action": "close"}]},
             "history": {"text": L("陈家祠由广东七十二县的陈姓宗亲合资兴建，1888 年开始筹建，1893 年落成。它既是合族祠，也是族中子弟到省城应考时落脚的书院。屋脊上的陶塑、墙上的砖雕木雕，合称“三雕两塑一铸一画”。",
                                    "The academy was funded by Chen families from 72 counties of Guangdong. Planning began in 1888 and it was completed in 1893: an ancestral hall and a lodging for clansmen sitting the provincial exams. Its roof ridges, brick and wood carvings are famed as the 'three carvings, two sculptures, one casting and one painting'."),
                        "options": [{"label": L("屋脊上都有什么？", "What is on the roof ridges?"), "next": "ridge", "action": None},
                                    {"label": L("看看文创商品", "Show me the cultural gifts"), "next": None, "action": "open_shop"}]},
             "ridge": {"text": L("屋脊上的陶塑人物、楼阁和花果有数百个，演的是戏曲和民间故事。广彩、广绣、牙雕、木雕这些岭南工艺，现在都能在两侧廊庑的展柜里看到。",
                                "Hundreds of ceramic figures, pavilions and fruits crowd the ridges, acting out operas and folk tales. Canton porcelain, embroidery, ivory and wood carving are displayed in the side halls."),
                       "options": [{"label": L("看看文创商品", "Show me the cultural gifts"), "next": None, "action": "open_shop"},
                                   {"label": L("谢谢，我去看看", "Thanks, I'll take a look"), "next": None, "action": "close"}]},
         }}},
        {"id": "CJC-CITY2", "role": "tourist", "name": L("游客", "Visitor"), "scene": "city", "shopId": None,
         "x": -130.5, "y": 117.7, "heading": 20,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("第一次来陈家祠，屋顶上的陶塑小人真有意思。你也是来打卡的吗？",
                                 "My first time here. The little ceramic figures on the roof are amazing. Are you collecting stamps too?"),
                       "options": [{"label": L("是啊，刚在聚贤堂盖了章", "Yes, just stamped in Juxian Hall"), "next": "stamp", "action": None},
                                   {"label": L("随便看看", "Just looking around"), "next": None, "action": "close"}]},
             "stamp": {"text": L("听说集齐六个站的章有徽章。我去过东山口，红砖洋楼很好拍。",
                                 "They say collecting all six stations earns a badge. I've been to Dongshankou; the red-brick villas photograph beautifully."),
                       "options": [{"label": L("祝你集齐", "Good luck collecting them all"), "next": None, "action": "close"}]},
         }}},
        {"id": "CJC-CITY3", "role": "tourist", "name": L("游客", "Visitor"), "scene": "city", "shopId": None,
         "x": -152.1, "y": 121.6, "heading": 90,
         "dialog": {"start": "greet", "nodes": {
             "greet": {"text": L("这边的木雕展柜做得很细，你看这块雀替。",
                                 "The wood-carving cases here are wonderful. Look at this bracket."),
                       "options": [{"label": L("确实精致", "Really fine work"), "next": None, "action": "close"}]},
         }}},
    ]


def mall_staff():
    """Three merchants in each TYXL mall; coordinates are mall-local (x across, y depth from the door)."""
    out = []
    for sid, tag, names in [
        ("TYXL-S3", "天环", [("天环客服", "Parc Central desk"), ("中庭导览", "Atrium guide"), ("天环礼品", "Parc Central gifts")]),
        ("TYXL-S4", "天河城", [("天河城客服", "Teemall desk"), ("东廊导览", "East arcade guide"), ("天河城礼品", "Teemall gifts")]),
    ]:
        for i, (zh, en) in enumerate(names):
            greet = L(f"欢迎来到{tag}广场！可以看看中庭的导览牌，也可以直接问我。", f"Welcome to {tag}! Browse the atrium directory or just ask me.") if i == 0 else (
                L(f"{tag}的中庭和几条廊道都开着，慢慢逛。", f"The atrium and arcades of {tag} are all open; take your time.") if i == 1 else
                L("这里的文创和城市手信都可以在面板里看，购买链接随后补充。", "The city gifts are in the panel; real purchase links will follow."))
            out.append(clerk("TYXL", sid, sid + "-M" + str(i + 1), L(zh, en), [-9, 0, 9][i], [8, 14, 8][i], 180, greet))
    return out


# ================================================================== commerce (demo)
def P(pid, sid, zh, en, dzh, den, amount, tags, kind="goods"):
    return {"id": pid, "shopId": sid, "kind": kind, "name": L(zh, en), "desc": L(dzh, den), "price": {"amount": amount, "currency": "CNY"},
            "images": [], "tags": tags, "status": "placeholder", "links": {"cn": None, "global": None}}


PRODUCTS = [
    P("DSK-P1", "DSK-S1", "东山洋楼明信片（8张）", "Dongshan villa postcards (set of 8)", "手绘东山红砖洋楼与街景。示例商品，待商家提供。", "Hand-drawn Dongshan villas and street scenes. Demo item.", 48, ["postcard"]),
    P("DSK-P2", "DSK-S1", "1号线线路图帆布袋", "Line 1 route-map tote", "印有1号线黄色线路图的帆布袋。示例商品。", "Canvas tote printed with the yellow Line 1 route map. Demo item.", 79, ["tote"]),
    P("DSK-P3", "DSK-S1", "广彩茶杯", "Canton porcelain teacup", "广彩工艺小茶杯。示例商品。", "Small teacup in Canton famille-rose style. Demo item.", 168, ["guangcai"]),
    P("DSK-P4", "DSK-S1", "凤凰单丛茶（小罐）", "Phoenix dancong tea (small tin)", "潮州乌龙茶。示例商品。", "Oolong from Chaozhou. Demo item.", 98, ["tea"]),
    P("DSK-D1", "DSK-S2", "虾饺", "Har gow (shrimp dumplings)", "晶莹虾饺，一笼四只。演示菜单。", "Four translucent shrimp dumplings. Demo menu.", 32, ["food"], "dish"),
    P("DSK-D2", "DSK-S2", "叉烧包", "Char siu bao", "蜜汁叉烧馅，一笼三个。演示菜单。", "Three buns with honey-glazed barbecued pork. Demo menu.", 22, ["food"], "dish"),
    P("DSK-D3", "DSK-S2", "干炒牛河", "Beef chow fun", "镬气十足的炒河粉。演示菜单。", "Wok-fried rice noodles with beef. Demo menu.", 38, ["food"], "dish"),
    P("DSK-D4", "DSK-S2", "双皮奶", "Double-skin milk pudding", "顺德甜品。演示菜单。", "Shunde-style milk pudding. Demo menu.", 18, ["food"], "dish"),
    P("DSK-D5", "DSK-S2", "一盅两件（茶位）", "Tea for one", "一壶茶，按位计。演示菜单。", "A pot of tea, per person. Demo menu.", 8, ["tea"], "dish"),
    P("DSK-D6", "DSK-S2", "白切鸡", "Poached chicken", "皮爽肉滑，配姜葱蓉。演示菜单。", "Silky poached chicken with ginger-scallion dip. Demo menu.", 68, ["food"], "dish"),
    P("DSK-D7", "DSK-S2", "深井烧鹅", "Roast goose", "皮脆汁香，趁热食。演示菜单。", "Crisp-skinned roast goose, best while hot. Demo menu.", 58, ["food"], "dish"),
    P("DSK-D8", "DSK-S2", "老火例汤", "Slow-cooked soup", "每日例汤，清润去火。演示菜单。", "The soup of the day, slow-simmered. Demo menu.", 28, ["food"], "dish"),
    P("CJC-P1", "CJC-S1", "广绣书签", "Canton embroidery bookmark", "广绣花鸟书签。示例商品。", "Bookmark in Canton embroidery. Demo item.", 58, ["book"]),
    P("CJC-P2", "CJC-S1", "陈家祠屋脊陶塑冰箱贴", "Chen Clan ridge-figure magnet", "以屋脊陶塑为灵感的冰箱贴。示例商品。", "Magnet inspired by the ridge ceramics. Demo item.", 35, ["print"]),
    P("CJC-P3", "CJC-S1", "广彩小碟", "Canton porcelain dish", "广彩工艺小碟。示例商品。", "Small dish in Canton famille-rose style. Demo item.", 128, ["guangcai"], "goods"),
    P("XL-P1", "XL-S1", "花地明信片（6张）", "Huadi postcards (set of 6)", "芳村花地与地面段列车。示例商品。", "Fangcun nurseries and the open-air line. Demo item.", 36, ["postcard"]),
    P("XL-P2", "XL-S1", "花卉香囊", "Flower sachet", "以花地花卉为灵感的香囊。示例商品。", "Sachet inspired by Huadi's flower fields. Demo item.", 45, ["print"]),
    P("XL-P3", "XL-S1", "1号线帆布袋", "Line 1 tote", "黄色线路图帆布袋。示例商品。", "Canvas tote with the yellow line map. Demo item.", 79, ["tote"]),
    P("XL-D1", "XL-S2", "艇仔粥", "Sampan congee", "鱼片、花生、油条，一碗西关粥。演示菜单。", "Fish, peanuts and fried dough in congee. Demo menu.", 28, ["food"], "dish"),
    P("XL-D2", "XL-S2", "布拉肠粉", "Rice noodle roll", "鲜虾或牛肉肠粉。演示菜单。", "Silky rice roll with prawn or beef. Demo menu.", 22, ["food"], "dish"),
    P("XL-D3", "XL-S2", "白切鸡", "Poached chicken", "皮爽肉滑，配姜葱蓉。演示菜单。", "Silky poached chicken with ginger-scallion dip. Demo menu.", 68, ["food"], "dish"),
    P("XL-D4", "XL-S2", "深井烧鹅", "Roast goose", "皮脆汁香。演示菜单。", "Crisp-skinned roast goose. Demo menu.", 58, ["food"], "dish"),
    P("XL-D5", "XL-S2", "茶位", "Tea for one", "一壶茶，按位计。演示菜单。", "A pot of tea, per person. Demo menu.", 8, ["tea"], "dish"),
    P("CJC-D1", "CJC-S2", "虾饺", "Har gow", "一笼四只。演示菜单。", "Four shrimp dumplings. Demo menu.", 32, ["food"], "dish"),
    P("CJC-D2", "CJC-S2", "干蒸烧卖", "Siu mai", "猪肉虾仁烧卖。演示菜单。", "Pork and prawn siu mai. Demo menu.", 26, ["food"], "dish"),
    P("CJC-D3", "CJC-S2", "叉烧包", "Char siu bao", "一笼三个。演示菜单。", "Three barbecue pork buns. Demo menu.", 22, ["food"], "dish"),
    P("CJC-D4", "CJC-S2", "白切鸡", "Poached chicken", "皮爽肉滑。演示菜单。", "Silky poached chicken. Demo menu.", 68, ["food"], "dish"),
    P("CJC-D5", "CJC-S2", "茶位", "Tea for one", "一壶茶，按位计。演示菜单。", "A pot of tea, per person. Demo menu.", 8, ["tea"], "dish"),
    P("XMK-P1", "XMK-S2", "趟栊门模型", "Tanglong door model", "西关大屋趟栊门小模型。示例商品。", "Miniature sliding-bar door of a Xiguan house. Demo item.", 88, ["book"]),
    P("XMK-P2", "XMK-S2", "满洲窗书签", "Manchurian-window bookmark", "彩色玻璃窗书签。示例商品。", "Bookmark in coloured-glass window style. Demo item.", 32, ["book"]),
    P("XMK-P3", "XMK-S2", "广彩茶杯", "Canton porcelain cup", "广彩小茶杯。示例商品。", "Small Canton porcelain cup. Demo item.", 168, ["guangcai"]),
    P("XMK-P4", "XMK-S3", "菩提叶书签", "Bodhi-leaf bookmark", "光孝寺菩提树意象书签。示例商品。", "Bookmark inspired by the temple bodhi tree. Demo item.", 28, ["book"]),
    P("XMK-P5", "XMK-S3", "光孝寺香囊", "Guangxiao sachet", "檀香与艾草香囊。示例商品。", "Sandalwood and mugwort sachet. Demo item.", 45, ["print"]),
    P("XMK-P6", "XMK-S3", "六祖偈语笔记本", "Huineng notebook", "菩提本无树，明镜亦非台。示例商品。", "A notebook with Huineng's verse. Demo item.", 38, ["book"]),
    P("XMK-D1", "XMK-S1", "罗汉斋", "Buddha's delight", "时蔬素斋。演示菜单。", "Mixed vegetables, temple style. Demo menu.", 38, ["food"], "dish"),
    P("XMK-D2", "XMK-S1", "素叉烧", "Vegetarian char siu", "豆制品素叉烧。演示菜单。", "Bean-curd char siu. Demo menu.", 32, ["food"], "dish"),
    P("XMK-D3", "XMK-S1", "斋肠粉", "Vegetarian rice roll", "香菇青菜肠粉。演示菜单。", "Rice roll with mushroom and greens. Demo menu.", 22, ["food"], "dish"),
    P("XMK-D4", "XMK-S1", "老火例汤", "Slow-cooked soup", "每日例汤。演示菜单。", "Soup of the day. Demo menu.", 28, ["food"], "dish"),
    P("XMK-D5", "XMK-S1", "茶位", "Tea for one", "一壶茶。演示菜单。", "A pot of tea. Demo menu.", 8, ["tea"], "dish"),
    P("LSLY-P1", "LSLY-S2", "红花徽章", "Red flower badge", "木棉与纪念碑。示例商品。", "Kapok and the memorial. Demo item.", 25, ["print"]),
    P("LSLY-P2", "LSLY-S2", "木棉书签", "Kapok bookmark", "木棉花金属书签。示例商品。", "Metal bookmark with kapok blossom. Demo item.", 36, ["book"]),
    P("LSLY-P3", "LSLY-S2", "广州起义笔记本", "Uprising notebook", "红色封面笔记本。示例商品。", "Notebook with a red cover. Demo item.", 48, ["book"]),
    P("LSLY-D1", "LSLY-S1", "干炒牛河", "Beef chow fun", "镬气炒河粉。演示菜单。", "Wok-fried rice noodles. Demo menu.", 38, ["food"], "dish"),
    P("LSLY-D2", "LSLY-S1", "菠萝油", "Pineapple bun with butter", "冰火菠萝油。演示菜单。", "Warm bun with cold butter. Demo menu.", 18, ["food"], "dish"),
    P("LSLY-D3", "LSLY-S1", "丝袜奶茶", "Silk-stocking milk tea", "港式奶茶。演示菜单。", "Hong Kong-style milk tea. Demo menu.", 16, ["tea"], "dish"),
    P("LSLY-D4", "LSLY-S1", "白切鸡", "Poached chicken", "皮爽肉滑。演示菜单。", "Silky poached chicken. Demo menu.", 68, ["food"], "dish"),
    P("LSLY-D5", "LSLY-S1", "茶位", "Tea for one", "一壶茶。演示菜单。", "A pot of tea. Demo menu.", 8, ["tea"], "dish"),
    P("TYXL-P1", "TYXL-S2", "天河天际线明信片", "Tianhe skyline postcards", "珠江新城天际线。示例商品。", "The Zhujiang New Town skyline. Demo item.", 42, ["postcard"]),
    P("TYXL-P2", "TYXL-S2", "广州塔模型", "Canton Tower model", "小比例广州塔。示例商品。", "Small Canton Tower model. Demo item.", 128, ["book"]),
    P("TYXL-P3", "TYXL-S2", "地铁徽章", "Metro badge", "1号线列车徽章。示例商品。", "Line 1 train badge. Demo item.", 28, ["print"]),
    P("TYXL-P4", "TYXL-S3", "天环穹顶明信片", "Parc Central dome postcard", "天环广场穹顶与中庭。示例商品。", "The Parc Central dome and atrium. Demo item.", 38, ["postcard"]),
    P("TYXL-P5", "TYXL-S3", "天环帆布袋", "Parc Central tote", "商场联名帆布袋。示例商品。", "Mall tote bag. Demo item.", 69, ["tote"]),
    P("TYXL-P6", "TYXL-S3", "城市香薰", "City diffuser", "天河商圈的木质香薰。示例商品。", "Woody diffuser inspired by Tianhe. Demo item.", 158, ["print"]),
    P("TYXL-P7", "TYXL-S4", "天河城明信片", "Teemall postcards", "天河城与天河路。示例商品。", "Teemall and Tianhe Road. Demo item.", 36, ["postcard"]),
    P("TYXL-P8", "TYXL-S4", "广州塔冰箱贴", "Canton Tower magnet", "广州塔剪影冰箱贴。示例商品。", "Canton Tower silhouette magnet. Demo item.", 32, ["print"]),
    P("TYXL-P9", "TYXL-S4", "广彩茶杯礼盒", "Canton cup gift set", "两只广彩小杯。示例商品。", "Two Canton porcelain cups. Demo item.", 198, ["guangcai"]),
    P("TYXL-D1", "TYXL-S1", "虾饺", "Har gow", "一笼四只。演示菜单。", "Four shrimp dumplings. Demo menu.", 32, ["food"], "dish"),
    P("TYXL-D2", "TYXL-S1", "深井烧鹅", "Roast goose", "皮脆汁香。演示菜单。", "Crisp-skinned roast goose. Demo menu.", 58, ["food"], "dish"),
    P("TYXL-D3", "TYXL-S1", "白切鸡", "Poached chicken", "皮爽肉滑。演示菜单。", "Silky poached chicken. Demo menu.", 68, ["food"], "dish"),
    P("TYXL-D4", "TYXL-S1", "双皮奶", "Double-skin milk pudding", "顺德甜品。演示菜单。", "Shunde milk pudding. Demo menu.", 18, ["food"], "dish"),
    P("TYXL-D5", "TYXL-S1", "茶位", "Tea for one", "一壶茶。演示菜单。", "A pot of tea. Demo menu.", 8, ["tea"], "dish"),
]


def main():
    os.makedirs(os.path.join(OUT, "stations"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "npcs"), exist_ok=True)
    line = build_line()
    stations = {}
    tiles = {}
    for fn in (xl, cjc, xmk, lsly, dsk, tyxl):
        t, s = fn()
        stations[s["key"]] = s
        tiles[s["key"]] = t
    hints = {
        "XL": L("想看地面段和车辆段，从E口出站，往西北望就是露天的轨道和接触网。", "To see the open-air tracks and the depot, take exit E and look north-west."),
        "CJC": L("去陈家祠走E口或D口，出站就是陈家祠广场，往西北走一会儿就到书院头门。", "For the Chen Clan Academy take exit E or D: you come out on the academy square, the main gate is a short walk north-west."),
        "XMK": L("想看古城西门一带走D口；去光孝寺走C口，沿光孝路往北。", "For the old West Gate area take exit D; for Guangxiao Temple take exit C and walk north along Guangxiao Lu."),
        "LSLY": L("去烈士陵园正门走D口，东门走C口。B口暂时封闭。", "Exit D faces the park's main gate, exit C the east gate. Exit B is temporarily closed."),
        "DSK": L("想看东山洋楼，从F口出站，沿署前路往南走两百米左右就到庙前西街。E口也能走过去。A口暂时关闭。", "For the Dongshan villas take exit F and walk about 200 m south along Shuqian Lu to Miaoqian Xijie. Exit E works too; exit A is temporarily closed."),
        "TYXL": L("逛天河路商圈走C口（天河城南门）或B口（天环广场）。", "For the Tianhe Road shops take exit C (Teemall south gate) or B (Parc Central)."),
    }
    npcs = {k: [staff(k, hints[k])] for k, s in stations.items()}
    npcs["CJC"].extend(chen_city())
    npcs["TYXL"].extend(mall_staff())
    npcs["XMK"].extend(temple_staff())
    # shop staff (inside the shop interior, local shop coords: x across, y depth; see ShopScene)
    for s in stations.values():
        for sh in s["shops"]:
            if sh.get("kind") in ("mall", "temple"):
                continue
            if sh.get("kind") == "restaurant":
                npcs[s["key"]].append(waiter(s["key"], sh["id"], sh["id"] + "-N", 1.6, 4.2, 180))
            else:
                npcs[s["key"]].append(clerk(s["key"], sh["id"], sh["id"] + "-N", L("店主", "Shopkeeper"), -2.3, 5.0, 180,
                                            L("欢迎！随便看看，喜欢可以拿起来细看。", "Welcome! Have a look around; pick anything up to see it closer.")))
    json.dump(line, open(os.path.join(OUT, "line.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=2)
    for k, s in stations.items():
        json.dump(s, open(os.path.join(OUT, "stations", f"{k}.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=2)
        json.dump({"stationKey": k, "npcs": npcs[k]}, open(os.path.join(OUT, "npcs", f"{k}.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=2)
    com = {"disclosure": L("本区域含商品推广链接；当前为示例商品与演示订单，不会真实扣款。", "This area contains sponsored product links. Items and orders are demos for now; nothing is charged."),
           "currencyRates": {"CNY": 1, "USD": 0.14, "EUR": 0.13, "HKD": 1.09}, "products": PRODUCTS}
    json.dump(com, open(os.path.join(OUT, "commerce.json"), "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=2)
    # report
    for k, s in stations.items():
        sc = [(e["ref"], e.get("spawn")) for e in s["exits"] if e["scene"]]
        print(k, "exits", "".join(e["ref"] + ("*" if e["scene"] else "") + ("x" if e["status"] != "open" else "") for e in s["exits"]), "spawns", sc,
              "info", len(s["infoPoints"]), "shops", [(sh["id"], sh["x"], sh["y"], sh["heading"]) for sh in s["shops"]])


if __name__ == "__main__":
    main()
