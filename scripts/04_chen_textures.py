# -*- coding: utf-8 -*-
"""
Textures for the Chen Clan Academy refinement (system Python + Pillow):  python -I scripts/04_chen_textures.py
  T_Brick_Qing.png        grey-blue fair-faced brick (青砖), 1.2 m x 0.6 m tile, fine lime joints
  T_ChenRidge_Crest.png   RGBA ridge crest: ceramic (陶塑) figures, pavilions, plants and curled ridge ends,
                          drawn as glazed silhouettes for an alpha-masked card along each hall ridge
  T_Granite_Court.png     courtyard granite slabs (麻石), 2.4 m tile
All procedural (no third-party imagery). Low saturation by design.
"""
import math, os, random, sys
from PIL import Image, ImageDraw, ImageFilter

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "textures", "surfaces")
os.makedirs(OUT, exist_ok=True)
R = random.Random(1888)


def qing_brick():
    W, H = 1024, 512            # 1.2 m x 0.6 m  -> brick 240 x 53 mm + 10 mm joint
    img = Image.new("RGB", (W, H), (152, 156, 156))
    d = ImageDraw.Draw(img)
    bw, bh, j = 1024 / 5, 512 / 9.5, 4
    rows = int(H / bh) + 1
    for r in range(rows):
        off = (bw / 2) * (r % 2)
        y0 = r * bh
        x = -off
        while x < W:
            base = 118 + R.randint(-10, 10)
            col = (base - 6, base, base + 2)
            d.rectangle((x + j, y0 + j, x + bw - j, y0 + bh - j), fill=col)
            for _ in range(40):
                px, py = R.uniform(x + j, x + bw - j), R.uniform(y0 + j, y0 + bh - j)
                c = base + R.randint(-18, 12)
                d.point((px, py), fill=(c - 6, c, c + 2))
            x += bw
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    img.save(os.path.join(OUT, "T_Brick_Qing.png"))


def granite():
    W = 1024                     # 2.4 m: 4 x 4 slabs of 600 mm
    img = Image.new("RGB", (W, W), (150, 148, 142))
    d = ImageDraw.Draw(img)
    s = W / 4
    for i in range(4):
        for k in range(4):
            b = 150 + R.randint(-12, 10)
            d.rectangle((i * s + 2, k * s + 2, (i + 1) * s - 2, (k + 1) * s - 2), fill=(b, b - 2, b - 7))
            for _ in range(2500):
                px, py = R.uniform(i * s, (i + 1) * s), R.uniform(k * s, (k + 1) * s)
                c = b + R.randint(-30, 24)
                d.point((px, py), fill=(c, c - 2, c - 6))
    img = img.filter(ImageFilter.GaussianBlur(0.5))
    img.save(os.path.join(OUT, "T_Granite_Court.png"))


GLAZE = [(108, 132, 112), (186, 160, 92), (92, 112, 132), (160, 98, 80), (190, 186, 170), (120, 104, 86)]


def figure(d, x, base, h, col):
    """A standing opera figure: legs/robe, torso, head, hat, a raised arm or weapon."""
    w = h * 0.32
    d.polygon([(x - w * 0.6, base), (x + w * 0.6, base), (x + w * 0.35, base - h * 0.55), (x - w * 0.35, base - h * 0.55)], fill=col)
    d.rectangle((x - w * 0.32, base - h * 0.8, x + w * 0.32, base - h * 0.55), fill=col)
    d.ellipse((x - w * 0.22, base - h * 0.97, x + w * 0.22, base - h * 0.78), fill=(200, 186, 160, 255))
    d.polygon([(x - w * 0.3, base - h * 0.93), (x + w * 0.3, base - h * 0.93), (x, base - h * 1.08)], fill=GLAZE[0] + (255,))
    side = R.choice((-1, 1))
    d.line([(x + side * w * 0.3, base - h * 0.72), (x + side * w * 0.9, base - h * 1.0)], fill=col, width=int(max(2, w * 0.18)))
    if R.random() < 0.5:
        d.line([(x + side * w * 0.9, base - h * 1.0), (x + side * w * 0.9, base - h * 0.35)], fill=(70, 66, 60, 255), width=3)


def pavilion(d, x, base, w, h):
    col = R.choice(GLAZE[:3]) + (255,)
    d.rectangle((x - w * 0.42, base - h * 0.55, x + w * 0.42, base), fill=(178, 170, 150, 255))
    for k in range(3):
        d.rectangle((x - w * 0.42 + k * w * 0.3 + w * 0.05, base - h * 0.5, x - w * 0.42 + k * w * 0.3 + w * 0.2, base - h * 0.1), fill=(60, 56, 52, 255))
    d.polygon([(x - w * 0.62, base - h * 0.55), (x + w * 0.62, base - h * 0.55), (x + w * 0.4, base - h * 0.82), (x - w * 0.4, base - h * 0.82)], fill=col)
    d.polygon([(x - w * 0.62, base - h * 0.55), (x - w * 0.72, base - h * 0.66), (x - w * 0.5, base - h * 0.6)], fill=col)
    d.polygon([(x + w * 0.62, base - h * 0.55), (x + w * 0.72, base - h * 0.66), (x + w * 0.5, base - h * 0.6)], fill=col)
    d.polygon([(x - w * 0.3, base - h * 0.82), (x + w * 0.3, base - h * 0.82), (x, base - h)], fill=col)


def plant(d, x, base, h):
    col = (108, 132, 112, 255)
    for k in range(5):
        a = -math.pi / 2 + (k - 2) * 0.45
        d.line([(x, base), (x + math.cos(a) * h * 0.6, base + math.sin(a) * h)], fill=col, width=5)
        d.ellipse((x + math.cos(a) * h * 0.6 - 9, base + math.sin(a) * h - 9, x + math.cos(a) * h * 0.6 + 9, base + math.sin(a) * h + 9), fill=(186, 160, 92, 255))


def crest():
    W, H = 2048, 512
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    base = H - 70
    # plinth band (the ridge body, glazed ochre with a green frieze)
    d.rectangle((0, base, W, H - 8), fill=(170, 150, 108, 255))
    d.rectangle((0, base + 14, W, base + 34), fill=(108, 132, 112, 255))
    for x in range(0, W, 48):
        d.ellipse((x + 10, base + 40, x + 38, base + 60), fill=(150, 128, 92, 255))
    # curled ridge ends (鳌鱼/卷草) at both ends
    for sx in (0, W):
        s = 1 if sx == 0 else -1
        pts = [(sx, base), (sx + s * 120, base), (sx + s * 140, base - 120), (sx + s * 90, base - 260), (sx + s * 30, base - 300), (sx + s * 10, base - 220), (sx + s * 60, base - 150), (sx, base - 120)]
        d.polygon(pts, fill=(108, 132, 112, 255))
        d.ellipse((sx + s * 40 - 22, base - 280 - 22, sx + s * 40 + 22, base - 280 + 22), fill=(186, 160, 92, 255))
    # scenes: pavilion + groups of figures + plants, repeating with variation
    x = 200
    while x < W - 200:
        k = R.random()
        if k < 0.3:
            pavilion(d, x, base, R.uniform(160, 220), R.uniform(240, 300))
            x += 210
        elif k < 0.8:
            n = R.randint(2, 4)
            for i in range(n):
                figure(d, x + i * 58, base, R.uniform(190, 260), R.choice(GLAZE) + (255,))
            x += n * 58 + 40
        else:
            plant(d, x, base, R.uniform(140, 220))
            x += 110
    img = img.filter(ImageFilter.GaussianBlur(0.7))
    # re-harden alpha for alpha-mask use
    a = img.getchannel("A").point(lambda v: 255 if v > 110 else 0)
    img.putalpha(a)
    img.save(os.path.join(OUT, "T_ChenRidge_Crest.png"))


if __name__ == "__main__":
    qing_brick(); granite(); crest()
    print("ok", [f for f in os.listdir(OUT) if f.startswith(("T_Brick_Qing", "T_ChenRidge", "T_Granite_Court"))])
