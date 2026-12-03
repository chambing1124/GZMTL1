# -*- coding: utf-8 -*-
"""
Top-down preview of a station tile for content authoring (system Python + Pillow):
    python -I scripts/02_tile_preview.py DSK [--r 250] [--content]
Writes .tmp/tile_<KEY>.png: buildings coloured by style, roads by width, areas, OSM entrances (yellow),
named buildings, a 50 m grid with coordinates (x east, y north, metres from the station node).
With --content also draws data/content/stations/<KEY>.json points (spawn S, info i, check-in C, shop $).
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
key = sys.argv[1] if len(sys.argv) > 1 else "DSK"
R = 250.0
if "--r" in sys.argv:
    R = float(sys.argv[sys.argv.index("--r") + 1])
show_content = "--content" in sys.argv
tile = json.load(open(os.path.join(ROOT, "data", "tiles", f"{key}.json"), encoding="utf-8"))
PX = 2400
S = PX / (2 * R)
img = Image.new("RGB", (PX, PX), (236, 234, 228))
d = ImageDraw.Draw(img)
F = ImageFont.truetype("C:/Windows/Fonts/simhei.ttf", 20)
FB = ImageFont.truetype("C:/Windows/Fonts/simhei.ttf", 30)


def P(x, y):
    return ((x + R) * S, (R - y) * S)


AREA = {"park": (190, 210, 175), "wood": (170, 195, 160), "pitch": (200, 220, 190), "water": (150, 175, 190),
        "parking": (215, 215, 215), "plaza": (225, 220, 210), "heritage": (230, 215, 190), "religious": (230, 215, 190),
        "railyard": (205, 200, 195), "rail_platform": (190, 190, 190), "sport": (215, 215, 205)}
for a in tile["areas"]:
    c = AREA.get(a["kind"])
    if c and len(a["poly"]) >= 3:
        d.polygon([P(*p) for p in a["poly"]], fill=c)
for r in tile["roads"]:
    w = max(1.0, r.get("w") or 4) * S
    col = (255, 255, 255) if r["hw"] not in ("footway", "path", "pedestrian", "cycleway") else (245, 235, 220)
    if r["hw"] == "waterway":
        col = (150, 175, 190)
    pts = [P(*p) for p in r["pts"]]
    if len(pts) >= 2:
        d.line(pts, fill=(180, 180, 180), width=int(w + 2))
        d.line(pts, fill=col, width=int(w))
for r in tile.get("rails", []):
    d.line([P(*p) for p in r["pts"]], fill=(110, 110, 110), width=3)
STY = {"old_res": (190, 180, 165), "res_tile": (200, 198, 190), "commercial": (175, 170, 200), "glass": (140, 160, 185),
       "brick_red": (190, 120, 100), "lingnan": (130, 130, 130), "concrete": (170, 170, 165), "canopy": (210, 210, 210)}
for b in tile["buildings"]:
    if len(b["poly"]) >= 3:
        d.polygon([P(*p) for p in b["poly"]], fill=STY.get(b["style"], (180, 180, 180)), outline=(90, 90, 90))
for b in tile["buildings"]:
    if b.get("name"):
        xs = [p[0] for p in b["poly"]]; ys = [p[1] for p in b["poly"]]
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        if abs(cx) < R and abs(cy) < R:
            d.text(P(cx, cy), f'{b["name"]} {b["h"]:.0f}m', fill=(20, 20, 20), font=F, anchor="mm")
for r in tile["roads"]:
    if r.get("name") and r["hw"] not in ("footway", "service"):
        mid = r["pts"][len(r["pts"]) // 2]
        if abs(mid[0]) < R and abs(mid[1]) < R:
            d.text(P(*mid), r["name"], fill=(60, 60, 140), font=F, anchor="mm")
# grid
for g in range(-int(R // 50) * 50, int(R) + 1, 50):
    d.line([P(g, -R), P(g, R)], fill=(120, 120, 120) if g else (200, 60, 60), width=1)
    d.line([P(-R, g), P(R, g)], fill=(120, 120, 120) if g else (200, 60, 60), width=1)
    d.text(P(g, -R + 6), str(g), fill=(80, 80, 80), font=F)
    d.text(P(-R + 6, g), str(g), fill=(80, 80, 80), font=F)
for e in tile["entrances"]:
    x, y = P(e["x"], e["y"])
    d.ellipse((x - 14, y - 14, x + 14, y + 14), fill=(243, 208, 62), outline=(0, 0, 0), width=2)
    d.text((x, y), e["ref"][:3] or "?", fill=(0, 0, 0), font=F, anchor="mm")
x, y = P(0, 0)
d.rectangle((x - 8, y - 8, x + 8, y + 8), fill=(200, 40, 40))
if show_content:
    cp = os.path.join(ROOT, "data", "content", "stations", f"{key}.json")
    if os.path.exists(cp):
        c = json.load(open(cp, encoding="utf-8"))
        def mark(x, y, label, col):
            px, py = P(x, y)
            d.ellipse((px - 16, py - 16, px + 16, py + 16), fill=col, outline=(0, 0, 0), width=2)
            d.text((px, py), label, fill=(255, 255, 255), font=F, anchor="mm")
        for e in c.get("exits", []):
            if e.get("spawn"):
                s = e["spawn"]; mark(s["x"], s["y"], "S" + e["ref"], (40, 120, 60))
        for i, p in enumerate(c.get("infoPoints", [])):
            mark(p["x"], p["y"], f"i{i+1}", (90, 80, 60))
        for p in c.get("checkinSpots", []):
            mark(p["x"], p["y"], "C", (181, 71, 58))
        for p in c.get("shops", []):
            mark(p["x"], p["y"], "$", (60, 60, 160))
        for p in c.get("landmarks", []):
            mark(p["x"], p["y"], "L", (120, 60, 120))
d.text((20, 20), f'{tile["zh"]} {tile["en"]}  ±{R:.0f} m  (x east, y north)', fill=(0, 0, 0), font=FB)
os.makedirs(os.path.join(ROOT, ".tmp"), exist_ok=True)
out = os.path.join(ROOT, ".tmp", f"tile_{key}.png")
img.resize((1600, 1600), Image.LANCZOS).save(out)
print(out)
