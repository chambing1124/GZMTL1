# -*- coding: utf-8 -*-
"""
GZ Metro Line 1 roaming project - texture generator (system Python + Pillow):
    python -I scripts/01_make_textures.py
Writes PNG textures to textures/surfaces and textures/signage.
All textures are generated here (no third-party imagery); sizes are web friendly (<=2048).
Low-saturation palette by design.
"""
import os, sys, math, random, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops, ImageOps

sys.stdout.reconfigure(encoding="utf-8")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SURF = os.path.join(ROOT, "textures", "surfaces")
SIGN = os.path.join(ROOT, "textures", "signage")
os.makedirs(SURF, exist_ok=True); os.makedirs(SIGN, exist_ok=True)

FONT_ZH = "C:/Windows/Fonts/simhei.ttf"
FONT_EN = "C:/Windows/Fonts/arial.ttf"
FONT_EN_B = "C:/Windows/Fonts/arialbd.ttf"
FONT_NUM = "C:/Windows/Fonts/bahnschrift.ttf"


def F(path, size):
    return ImageFont.truetype(path, size)


# ---------------------------------------------------------------- palette (low saturation)
L1_YELLOW = (214, 190, 86)      # GZ Line 1 colour #F3D03E, desaturated for the low-sat look
SIGN_BG = (44, 47, 50)
SIGN_FG = (232, 232, 228)
SIGN_GREY = (150, 152, 152)
SAFETY_YELLOW = (196, 172, 92)

STATIONS = [("西塱", "Xilang"), ("坑口", "Kengkou"), ("花地湾", "Huadiwan"), ("芳村", "Fangcun"),
            ("黄沙", "Huangsha"), ("长寿路", "Changshou Lu"), ("陈家祠", "Chen Clan Academy"),
            ("西门口", "Ximenkou"), ("公园前", "Gongyuanqian"), ("农讲所", "Peasant Movement Institute"),
            ("烈士陵园", "Martyrs' Park"), ("东山口", "Dongshankou"), ("杨箕", "Yangji"),
            ("体育西路", "Tiyu Xilu"), ("体育中心", "Tianhe Sports Center"), ("广州东站", "Guangzhou East Railway Station")]
TRANSFER = {"西塱": ["10", "GF"], "芳村": ["11", "22"], "黄沙": ["6"], "陈家祠": ["8"], "公园前": ["2"],
            "东山口": ["6"], "杨箕": ["5"], "体育西路": ["3"], "广州东站": ["3"]}
KEYS = {"XL": "西塱", "CJC": "陈家祠", "XMK": "西门口", "LSLY": "烈士陵园", "DSK": "东山口", "TYXL": "体育西路"}


# ---------------------------------------------------------------- helpers
def tile_noise(w, h, cells, seed, mode="L"):
    """Seamless value noise: periodic random grid upsampled bicubically."""
    rnd = random.Random(seed)
    cw, ch = max(2, cells), max(2, int(cells * h / w))
    small = Image.new("L", (cw, ch))
    small.putdata([rnd.randint(0, 255) for _ in range(cw * ch)])
    big = Image.new("L", (cw * 3, ch * 3))
    for i in range(3):
        for j in range(3):
            big.paste(small, (i * cw, j * ch))
    big = big.resize((w * 3, h * 3), Image.BICUBIC)
    return big.crop((w, h, 2 * w, 2 * h))


def fbm(w, h, seed, octaves=((4, 0.5), (16, 0.3), (64, 0.2))):
    acc = None
    for k, (cells, amp) in enumerate(octaves):
        n = tile_noise(w, h, cells, seed * 31 + k)
        n = n.point(lambda v, a=amp: int(v * a))
        acc = n if acc is None else ImageChops.add(acc, n)
    return ImageOps.autocontrast(acc, cutoff=1)


def colorize(gray, dark, light):
    return ImageOps.colorize(gray, dark, light)


def speckle(img, seed, density=0.02, dark=(70, 70, 70), light=(235, 235, 235)):
    rnd = random.Random(seed)
    px = img.load(); w, h = img.size
    for _ in range(int(w * h * density)):
        x, y = rnd.randrange(w), rnd.randrange(h)
        c = dark if rnd.random() < 0.55 else light
        r = px[x, y]
        t = rnd.uniform(0.25, 0.7)
        px[x, y] = tuple(int(r[i] * (1 - t) + c[i] * t) for i in range(3))
    return img


def save(img, folder, name):
    p = os.path.join(folder, name)
    img.save(p, optimize=True)
    return p


def text_w(draw, s, font):
    b = draw.textbbox((0, 0), s, font=font)
    return b[2] - b[0], b[3] - b[1]


def fit_font(draw, s, path, size, max_w):
    while size > 8:
        f = F(path, size)
        if text_w(draw, s, f)[0] <= max_w:
            return f
        size -= 2
    return F(path, size)


def line_badge(draw, x, y, s, label="1", col=L1_YELLOW, fg=(30, 30, 30), font=FONT_NUM):
    draw.rounded_rectangle((x, y, x + s, y + s), radius=int(s * 0.12), fill=col)
    f = F(font, int(s * 0.72))
    tw, th = text_w(draw, label, f)
    b = draw.textbbox((0, 0), label, font=f)
    draw.text((x + (s - tw) / 2 - b[0], y + (s - th) / 2 - b[1]), label, font=f, fill=fg)


def arrow(draw, cx, cy, size, direction, fill):
    s = size
    if direction == "right":
        pts = [(cx - s * 0.5, cy - s * 0.14), (cx + s * 0.05, cy - s * 0.14), (cx + s * 0.05, cy - s * 0.4),
               (cx + s * 0.5, cy), (cx + s * 0.05, cy + s * 0.4), (cx + s * 0.05, cy + s * 0.14), (cx - s * 0.5, cy + s * 0.14)]
    elif direction == "left":
        pts = [(2 * cx - x, y) for x, y in arrow_pts(cx, cy, s)]
    elif direction == "up":
        pts = [(cx + (y - cy), cy - (x - cx)) for x, y in arrow_pts(cx, cy, s)]
    else:
        pts = [(cx - (y - cy), cy + (x - cx)) for x, y in arrow_pts(cx, cy, s)]
    draw.polygon(pts, fill=fill)


def arrow_pts(cx, cy, s):
    return [(cx - s * 0.5, cy - s * 0.14), (cx + s * 0.05, cy - s * 0.14), (cx + s * 0.05, cy - s * 0.4),
            (cx + s * 0.5, cy), (cx + s * 0.05, cy + s * 0.4), (cx + s * 0.05, cy + s * 0.14), (cx - s * 0.5, cy + s * 0.14)]


# ================================================================ SURFACES (platform)
def floor_granite():
    W = 1024                                     # 1.2 m x 1.2 m -> 2 x 2 tiles of 600 mm
    base = fbm(W, W, 11, ((8, 0.45), (32, 0.35), (128, 0.2)))
    img = colorize(base, (150, 151, 150), (196, 196, 193)).convert("RGB")
    img = speckle(img, 5, 0.05, (90, 90, 92), (225, 225, 222))
    d = ImageDraw.Draw(img)
    g = 4
    for k in (0, W // 2):
        d.rectangle((k - g // 2, 0, k + g // 2, W), fill=(118, 118, 116))
        d.rectangle((0, k - g // 2, W, k + g // 2), fill=(118, 118, 116))
    # slight per-tile tone variation
    rnd = random.Random(3)
    for i in range(2):
        for j in range(2):
            ov = Image.new("RGB", (W // 2, W // 2), (128, 128, 128))
            t = rnd.uniform(-6, 6)
            box = (i * W // 2 + 3, j * W // 2 + 3, (i + 1) * W // 2 - 3, (j + 1) * W // 2 - 3)
            reg = img.crop(box).point(lambda v, t=t: max(0, min(255, int(v + t))))
            img.paste(reg, box[:2])
    save(img, SURF, "T_Floor_Granite600.png")
    # roughness map (grout rougher)
    r = Image.new("L", (W, W), 120)
    rd = ImageDraw.Draw(r)
    for k in (0, W // 2):
        rd.rectangle((k - 3, 0, k + 3, W), fill=200); rd.rectangle((0, k - 3, W, k + 3), fill=200)
    r = ImageChops.add(r, fbm(W, W, 12).point(lambda v: int(v * 0.25)))
    save(r, SURF, "T_Floor_Granite600_Rough.png")


def tactile(kind):
    W = 512                                       # 0.6 m x 0.6 m -> 2 x 2 tiles of 300 mm
    img = Image.new("RGB", (W, W), SAFETY_YELLOW)
    n = fbm(W, W, 21).point(lambda v: int(v * 0.18))
    img = ImageChops.subtract(img, Image.merge("RGB", (n, n, n)))
    d = ImageDraw.Draw(img)
    for i in range(2):
        for j in range(2):
            x0, y0 = i * W // 2, j * W // 2
            d.rectangle((x0, y0, x0 + W // 2 - 1, y0 + W // 2 - 1), outline=(150, 132, 72), width=3)
            if kind == "warn":
                for a in range(6):
                    for b in range(6):
                        cx = x0 + (a + 0.5) * W / 12; cy = y0 + (b + 0.5) * W / 12
                        rr = W / 12 * 0.32
                        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=(222, 198, 112), outline=(150, 132, 72))
            else:
                for a in range(4):
                    cx = x0 + (a + 0.5) * W / 8
                    d.rounded_rectangle((cx - W / 8 * 0.2, y0 + 12, cx + W / 8 * 0.2, y0 + W // 2 - 12),
                                        radius=6, fill=(222, 198, 112), outline=(150, 132, 72))
    save(img, SURF, f"T_Floor_Tactile_{kind}.png")


def door_marking():
    """Floor decal in front of each PSD sliding door: 2.4 m x 1.2 m."""
    W, H = 1024, 512
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    yel = SAFETY_YELLOW + (235,)
    grn = (110, 150, 120, 235)
    # centre: alighting arrows (pointing away from the door = down in image, door at top)
    for cx in (W * 0.42, W * 0.58):
        pts = arrow_pts(0, 0, 150)
        pts = [(cx - y, H * 0.42 + x) for x, y in pts]
        d.polygon(pts, fill=grn)
    # sides: boarding arrows towards the door (pointing up)
    for cx in (W * 0.12, W * 0.88):
        pts = arrow_pts(0, 0, 150)
        pts = [(cx + y, H * 0.55 - x) for x, y in pts]
        d.polygon(pts, fill=yel)
    # waiting lines
    for x in (W * 0.22, W * 0.78):
        d.rectangle((x - 5, H * 0.2, x + 5, H * 0.95), fill=yel)
    f = F(FONT_ZH, 46)
    d.text((W * 0.5 - text_w(d, "先下后上", f)[0] / 2, H * 0.78), "先下后上", font=f, fill=(225, 225, 220, 220))
    save(img, SURF, "T_Floor_DoorMarking.png")


def ceiling_strip():
    W = 512                                       # 0.6 m square of 100 mm aluminium strips
    img = Image.new("RGB", (W, W), (176, 178, 178))
    d = ImageDraw.Draw(img)
    n = 6
    for i in range(n):
        y0 = i * W / n
        d.rectangle((0, y0, W, y0 + W / n * 0.82), fill=(196, 198, 197))
        d.rectangle((0, y0 + W / n * 0.82, W, y0 + W / n), fill=(58, 60, 62))
        d.line((0, y0 + 2, W, y0 + 2), fill=(214, 215, 214), width=2)
    noise = fbm(W, W, 41, ((64, 0.6), (256, 0.4))).point(lambda v: int(v * 0.08))
    img = ImageChops.subtract(img, Image.merge("RGB", (noise, noise, noise)))
    save(img, SURF, "T_Ceiling_AluStrip.png")


def wall_panel():
    """Trackside wall enamel panels 1.5 m x 1.0 m (texture covers 3.0 m x 2.0 m)."""
    W, H = 1024, 683
    base = fbm(W, H, 51, ((6, 0.6), (40, 0.4)))
    img = colorize(base, (168, 166, 160), (184, 182, 176)).convert("RGB")
    d = ImageDraw.Draw(img)
    for x in (0, W // 2):
        d.rectangle((x, 0, x + 3, H), fill=(110, 110, 108))
    for y in (0, H // 2):
        d.rectangle((0, y, W, y + 3), fill=(110, 110, 108))
    save(img, SURF, "T_Wall_EnamelPanel.png")


def concrete(name, dark, light, seed, stains=True):
    W = 1024
    base = fbm(W, W, seed, ((6, 0.4), (24, 0.35), (128, 0.25)))
    img = colorize(base, dark, light).convert("RGB")
    img = speckle(img, seed + 1, 0.02, (80, 80, 80), (200, 200, 198))
    if stains:
        st = fbm(W, W, seed + 7, ((3, 0.7), (12, 0.3))).point(lambda v: int(max(0, v - 175) * 0.45))
        img = ImageChops.subtract(img, Image.merge("RGB", (st, st, st)))
    save(img, SURF, name)


def escalator_steps():
    W, H = 512, 512
    img = Image.new("RGB", (W, H), (80, 82, 84))
    d = ImageDraw.Draw(img)
    for x in range(0, W, 8):
        d.rectangle((x, 0, x + 3, H), fill=(120, 122, 124))
    d.rectangle((0, 0, W, 26), fill=SAFETY_YELLOW)
    d.rectangle((0, 0, 26, H), fill=SAFETY_YELLOW); d.rectangle((W - 26, 0, W, H), fill=SAFETY_YELLOW)
    save(img, SURF, "T_Escalator_Step.png")


# ================================================================ SURFACES (city)
def facade(name, W, H, bays, floors, wall_dark, wall_light, win_style, seed):
    """Generic tileable facade. Texture covers bays x floors (bay 3.6 m, floor 3.2 m)."""
    rnd = random.Random(seed)
    base = fbm(W, H, seed, ((4, 0.5), (24, 0.3), (96, 0.2)))
    img = colorize(base, wall_dark, wall_light).convert("RGB")
    rough = Image.new("L", (W, H), 205)
    d = ImageDraw.Draw(img); rd = ImageDraw.Draw(rough)
    bw, fh = W / bays, H / floors
    for fy in range(floors):
        for bx in range(bays):
            x0, y0 = bx * bw, fy * fh
            if win_style == "old_res":            # 1980s-90s Guangzhou residential: windows + burglar bars + AC units
                wx0, wx1 = x0 + bw * 0.16, x0 + bw * 0.84
                wy0, wy1 = y0 + fh * 0.22, y0 + fh * 0.80
                glass = (70, 78, 82) if rnd.random() < 0.7 else (110, 112, 108)
                d.rectangle((wx0, wy0, wx1, wy1), fill=glass)
                rd.rectangle((wx0, wy0, wx1, wy1), fill=60)
                for k in range(1, 4):
                    xx = wx0 + (wx1 - wx0) * k / 4
                    d.line((xx, wy0, xx, wy1), fill=(150, 150, 146), width=3)
                # burglar bars cage (protruding grille look)
                if rnd.random() < 0.75:
                    gx0, gx1 = wx0 - bw * 0.05, wx1 + bw * 0.05
                    for k in range(0, 14):
                        xx = gx0 + (gx1 - gx0) * k / 13
                        d.line((xx, wy0 - fh * 0.04, xx, wy1 + fh * 0.04), fill=(96, 98, 96), width=2)
                    d.line((gx0, wy0 - fh * 0.04, gx1, wy0 - fh * 0.04), fill=(96, 98, 96), width=3)
                    d.line((gx0, wy1 + fh * 0.04, gx1, wy1 + fh * 0.04), fill=(96, 98, 96), width=3)
                if rnd.random() < 0.45:          # AC outdoor unit
                    ax = x0 + bw * rnd.uniform(0.2, 0.6); ay = y0 + fh * 0.84
                    d.rectangle((ax, ay, ax + bw * 0.24, ay + fh * 0.13), fill=(200, 200, 196), outline=(130, 130, 128))
                # stains below windows
                st = rnd.uniform(0, 1)
                if st < 0.4:
                    for k in range(int(bw * 0.5)):
                        xx = wx0 + rnd.uniform(0, wx1 - wx0)
                        ln = rnd.uniform(0.05, 0.3) * fh
                        d.line((xx, wy1 + fh * 0.05, xx, wy1 + fh * 0.05 + ln), fill=tuple(int(c * 0.86) for c in wall_dark), width=1)
                d.rectangle((x0, y0 + fh * 0.96, x0 + bw, y0 + fh), fill=tuple(int(c * 0.9) for c in wall_dark))
            elif win_style == "res_tile":         # 2000s residential tower, tile cladding, larger windows
                wx0, wx1 = x0 + bw * 0.12, x0 + bw * 0.88
                wy0, wy1 = y0 + fh * 0.18, y0 + fh * 0.82
                d.rectangle((wx0, wy0, wx1, wy1), fill=(64, 74, 80))
                rd.rectangle((wx0, wy0, wx1, wy1), fill=40)
                d.line(((wx0 + wx1) / 2, wy0, (wx0 + wx1) / 2, wy1), fill=(170, 170, 166), width=4)
                d.rectangle((wx0, wy0, wx1, wy1), outline=(170, 170, 166), width=4)
                if rnd.random() < 0.35:
                    d.rectangle((wx0 + 6, wy0 + 6, (wx0 + wx1) / 2 - 4, wy1 - 6), fill=(140, 136, 124))   # curtain
                d.rectangle((x0, y0 + fh * 0.9, x0 + bw, y0 + fh), fill=tuple(int(c * 0.92) for c in wall_light))
            elif win_style == "glass":            # curtain wall
                d.rectangle((x0, y0, x0 + bw, y0 + fh), fill=(78, 90, 98))
                rd.rectangle((x0, y0, x0 + bw, y0 + fh), fill=25)
                t = rnd.uniform(-10, 10)
                d.rectangle((x0 + 3, y0 + 3, x0 + bw - 3, y0 + fh * 0.78), fill=tuple(int(max(0, min(255, c + t))) for c in (86, 99, 108)))
                d.rectangle((x0, y0 + fh * 0.78, x0 + bw, y0 + fh), fill=(66, 74, 80))       # spandrel
                rd.rectangle((x0, y0 + fh * 0.78, x0 + bw, y0 + fh), fill=90)
                d.line((x0, y0, x0, y0 + fh), fill=(150, 154, 156), width=5)
                d.line((x0 + bw / 2, y0, x0 + bw / 2, y0 + fh), fill=(130, 134, 136), width=3)
                d.line((x0, y0, x0 + bw, y0), fill=(150, 154, 156), width=5)
            elif win_style == "commercial":       # podium / mall: stone + ribbon windows
                d.rectangle((x0, y0 + fh * 0.3, x0 + bw, y0 + fh * 0.72), fill=(72, 80, 86))
                rd.rectangle((x0, y0 + fh * 0.3, x0 + bw, y0 + fh * 0.72), fill=40)
                d.line((x0 + 2, y0 + fh * 0.3, x0 + 2, y0 + fh * 0.72), fill=(150, 150, 146), width=4)
                d.line((x0, y0 + fh * 0.97, x0 + bw, y0 + fh * 0.97), fill=tuple(int(c * 0.85) for c in wall_dark), width=4)
            elif win_style == "brick_red":        # Dongshan red-brick villa (东山洋楼)
                for yy in range(int(y0), int(y0 + fh), 9):
                    off = 0 if (yy // 9) % 2 == 0 else 13
                    d.line((x0, yy, x0 + bw, yy), fill=(120, 84, 72), width=1)
                    for xx in range(int(x0) - off, int(x0 + bw), 26):
                        d.line((xx, yy, xx, yy + 9), fill=(120, 84, 72), width=1)
                wx0, wx1 = x0 + bw * 0.28, x0 + bw * 0.72
                wy0, wy1 = y0 + fh * 0.2, y0 + fh * 0.82
                d.rectangle((wx0 - 8, wy0 - 8, wx1 + 8, wy1 + 6), fill=(212, 206, 194))
                d.rectangle((wx0, wy0, wx1, wy1), fill=(62, 70, 70))
                rd.rectangle((wx0, wy0, wx1, wy1), fill=50)
                d.line(((wx0 + wx1) / 2, wy0, (wx0 + wx1) / 2, wy1), fill=(212, 206, 194), width=4)
                d.line((wx0, wy0 + (wy1 - wy0) * 0.3, wx1, wy0 + (wy1 - wy0) * 0.3), fill=(212, 206, 194), width=4)
                d.pieslice((wx0 - 8, wy0 - (wx1 - wx0) * 0.35, wx1 + 8, wy0 + (wx1 - wx0) * 0.35), 180, 360, fill=(212, 206, 194))
                d.rectangle((x0, y0 + fh * 0.93, x0 + bw, y0 + fh), fill=(205, 200, 188))
            elif win_style == "lingnan":          # grey brick (青砖) wall, small high windows
                for yy in range(int(y0), int(y0 + fh), 8):
                    off = 0 if (yy // 8) % 2 == 0 else 12
                    d.line((x0, yy, x0 + bw, yy), fill=(96, 98, 98), width=1)
                    for xx in range(int(x0) - off, int(x0 + bw), 24):
                        d.line((xx, yy, xx, yy + 8), fill=(96, 98, 98), width=1)
                if fy == floors - 1 and bx % 2 == 0:
                    d.rectangle((x0 + bw * 0.4, y0 + fh * 0.25, x0 + bw * 0.6, y0 + fh * 0.45), fill=(52, 54, 54))
            elif win_style == "concrete":
                wx0, wx1 = x0 + bw * 0.1, x0 + bw * 0.9
                d.rectangle((wx0, y0 + fh * 0.35, wx1, y0 + fh * 0.65), fill=(84, 90, 94))
                rd.rectangle((wx0, y0 + fh * 0.35, wx1, y0 + fh * 0.65), fill=50)
    save(img, SURF, f"T_Fac_{name}.png")
    save(rough, SURF, f"T_Fac_{name}_Rough.png")


def ground_textures():
    W = 1024
    # sidewalk paving 300x300 grey + reddish mix (common in Guangzhou), texture = 2.4 m
    base = fbm(W, W, 61)
    img = colorize(base, (138, 136, 132), (162, 160, 155)).convert("RGB")
    d = ImageDraw.Draw(img)
    n = 8; s = W / n
    rnd = random.Random(62)
    for i in range(n):
        for j in range(n):
            t = rnd.uniform(-9, 9)
            tint = (t + (6 if (i + j) % 5 == 0 else 0), t, t - (4 if (i + j) % 5 == 0 else 0))
            box = (int(i * s) + 2, int(j * s) + 2, int((i + 1) * s) - 2, int((j + 1) * s) - 2)
            reg = img.crop(box)
            r_, g_, b_ = reg.split()
            reg = Image.merge("RGB", [ch.point(lambda v, k=k: max(0, min(255, int(v + tint[k])))) for k, ch in enumerate((r_, g_, b_))])
            img.paste(reg, box[:2])
    for i in range(n + 1):
        d.line((i * s, 0, i * s, W), fill=(104, 102, 98), width=3)
        d.line((0, i * s, W, i * s), fill=(104, 102, 98), width=3)
    save(img, SURF, "T_Ground_Paving.png")
    # asphalt (texture = 8 m)
    base = fbm(W, W, 71, ((16, 0.4), (64, 0.3), (256, 0.3)))
    img = colorize(base, (56, 57, 58), (78, 79, 80)).convert("RGB")
    img = speckle(img, 72, 0.06, (40, 40, 40), (120, 120, 118))
    patch = fbm(W, W, 73, ((3, 0.8), (10, 0.2))).point(lambda v: 7 if v > 175 else 0)
    img = ImageChops.add(img, Image.merge("RGB", (patch, patch, patch)))
    save(img, SURF, "T_Road_Asphalt.png")
    # grass / planting (texture = 6 m)
    base = fbm(W, W, 81, ((8, 0.4), (40, 0.3), (200, 0.3)))
    img = colorize(base, (64, 76, 58), (104, 116, 88)).convert("RGB")
    img = speckle(img, 82, 0.05, (52, 60, 46), (130, 136, 108))
    save(img, SURF, "T_Ground_Grass.png")
    # plaza granite (texture = 4.8 m, 600 mm slabs)
    base = fbm(W, W, 91)
    img = colorize(base, (160, 158, 152), (184, 182, 176)).convert("RGB")
    img = speckle(img, 92, 0.03)
    d = ImageDraw.Draw(img)
    for i in range(9):
        d.line((i * W / 8, 0, i * W / 8, W), fill=(120, 118, 114), width=2)
        d.line((0, i * W / 8, W, i * W / 8), fill=(120, 118, 114), width=2)
    save(img, SURF, "T_Ground_Plaza.png")
    # flat roof (texture = 10 m)
    base = fbm(W, W, 101, ((6, 0.5), (30, 0.3), (120, 0.2)))
    img = colorize(base, (112, 112, 108), (148, 147, 142)).convert("RGB")
    img = speckle(img, 102, 0.02)
    save(img, SURF, "T_Roof_Flat.png")
    # clay roof tiles (Lingnan / villas), texture = 3 m
    img = Image.new("RGB", (512, 512), (96, 96, 94))
    d = ImageDraw.Draw(img)
    for x in range(0, 512, 32):
        d.rectangle((x + 2, 0, x + 18, 512), fill=(118, 118, 114))
        d.line((x + 24, 0, x + 24, 512), fill=(70, 70, 70), width=3)
    for y in range(0, 512, 64):
        d.line((0, y, 512, y), fill=(84, 84, 82), width=2)
    save(img, SURF, "T_Roof_GreyTile.png")
    img2 = ImageOps.colorize(ImageOps.grayscale(img), (90, 62, 52), (150, 112, 94))
    save(img2, SURF, "T_Roof_RedTile.png")


# ================================================================ SIGNAGE
def station_name_panel(key):
    zh = KEYS[key]; en = dict(STATIONS)[zh]
    W, H = 2048, 512
    img = Image.new("RGB", (W, H), SIGN_BG)
    d = ImageDraw.Draw(img)
    line_badge(d, 70, 120, 270)
    fz = fit_font(d, zh, FONT_ZH, 250, W - 520)
    d.text((420, 50), zh, font=fz, fill=SIGN_FG)
    fe = fit_font(d, en, FONT_EN, 96, W - 520)
    d.text((428, 330), en, font=fe, fill=SIGN_GREY)
    d.rectangle((0, H - 22, W, H), fill=L1_YELLOW)
    save(img, SIGN, f"T_Sign_StationName_{key}.png")


def direction_sign(key):
    """A = towards 广州东站, B = towards 西塱; suffix R/L = arrow side (front/back faces of a hanging sign)."""
    zh = KEYS[key]
    names = [s[0] for s in STATIONS]
    i = names.index(zh)
    for side, term, nxt in (("A", STATIONS[-1], STATIONS[min(i + 1, 15)]), ("B", STATIONS[0], STATIONS[max(i - 1, 0)])):
        for arr in ("R", "L"):
            W, H = 2048, 320
            img = Image.new("RGB", (W, H), SIGN_BG)
            d = ImageDraw.Draw(img)
            ox = 230 if arr == "L" else 0
            if arr == "L":
                arrow(d, 120, H / 2, 170, "left", SIGN_FG)
            line_badge(d, 40 + ox, 50, 220)
            nx = 1360 + (60 if arr == "L" else 0)
            maxw = nx - 80 - (300 + ox)
            f1 = fit_font(d, f"往 {term[0]} 方向", FONT_ZH, 118, maxw); f3 = F(FONT_ZH, 58)
            d.text((300 + ox, 36 + (118 - f1.size) // 2), f"往 {term[0]} 方向", font=f1, fill=SIGN_FG)
            d.text((304 + ox, 186), f"To {term[1]}", font=fit_font(d, f"To {term[1]}", FONT_EN, 54, maxw), fill=SIGN_GREY)
            d.line((nx - 40, 40, nx - 40, H - 40), fill=(90, 92, 94), width=4)
            if nxt[0] != zh:
                d.text((nx, 60), "下一站", font=f3, fill=SIGN_GREY)
                d.text((nx + 190, 50), nxt[0], font=fit_font(d, nxt[0], FONT_ZH, 76, 340), fill=SIGN_FG)
                d.text((nx, 170), "Next: " + nxt[1], font=fit_font(d, "Next: " + nxt[1], FONT_EN, 40, 520 if arr == "R" else 600), fill=SIGN_GREY)
            else:
                d.text((nx, 90), "终点站 Terminus", font=f3, fill=SIGN_FG)
            if arr == "R":
                arrow(d, W - 120, H / 2, 170, "right", SIGN_FG)
            save(img, SIGN, f"T_Sign_Direction_{key}_{side}{arr}.png")


# open exits per station (official Guangzhou Metro exit data, data/research/exits_official.json, Nov 2026)
EXITS_OPEN = {"XL": "ABCDEFGJKL", "CJC": "ABCDEFG", "XMK": "ABCD", "LSLY": "ACD", "DSK": "CDEF", "TYXL": "ABCDEGH"}


def exit_sign(key=None, letters="ABCD"):
    W, H = 2048, 320
    img = Image.new("RGB", (W, H), SIGN_BG)
    d = ImageDraw.Draw(img)
    arrow(d, 150, H / 2, 200, "up", SIGN_FG)
    d.text((300, 40), "出口", font=F(FONT_ZH, 150), fill=SIGN_FG)
    d.text((300, 210), "Exit", font=F(FONT_EN, 70), fill=SIGN_GREY)
    n = len(letters)
    cell = min(220, 880 / n)
    box = cell * 0.82
    x = 760
    f = F(FONT_EN_B, int(box * 0.72))
    for L in letters:
        y0 = 160 - box / 2
        d.rounded_rectangle((x, y0, x + box, y0 + box), radius=int(box * 0.1), fill=(70, 74, 78))
        tw, th = text_w(d, L, f); b = d.textbbox((0, 0), L, font=f)
        d.text((x + box / 2 - tw / 2 - b[0], 160 - th / 2 - b[1]), L, font=f, fill=SIGN_FG)
        x += cell
    d.text((1660, 70), "站厅", font=F(FONT_ZH, 96), fill=SIGN_FG)
    d.text((1660, 190), "Concourse", font=F(FONT_EN, 54), fill=SIGN_GREY)
    save(img, SIGN, f"T_Sign_Exit_{key}.png" if key else "T_Sign_Exit.png")


def header_strip(key, side):
    """PSD header (门楣) strip map. side A = towards 广州东站, B = towards 西塱. 2048 x 256 for a 2.0 m x 0.25 m face."""
    zh = KEYS[key]
    names = [s[0] for s in STATIONS]
    cur = names.index(zh)
    W, H = 2048, 256
    img = Image.new("RGB", (W, H), (52, 55, 58))
    d = ImageDraw.Draw(img)
    order = list(range(16)) if side == "A" else list(range(15, -1, -1))
    x0, x1 = 330, W - 60
    y = 150
    d.rectangle((x0, y - 9, x1, y + 9), fill=L1_YELLOW)
    fz = F(FONT_ZH, 30)
    for k, si in enumerate(order):
        x = x0 + (x1 - x0) * k / 15
        passed = (order.index(cur) > k)
        if si == cur:
            d.ellipse((x - 22, y - 22, x + 22, y + 22), fill=(236, 236, 232), outline=(30, 30, 30), width=4)
        else:
            d.ellipse((x - 13, y - 13, x + 13, y + 13), fill=(120, 122, 122) if passed else (232, 232, 228), outline=(40, 40, 40), width=3)
        nm = names[si]
        f = F(FONT_ZH, 34 if si == cur else 26)
        tw, th = text_w(d, nm, f)
        # vertical-ish label: stagger rows to avoid overlap
        ty = 34 if k % 2 == 0 else 74
        col = (240, 240, 236) if si == cur else ((130, 132, 132) if passed else (205, 205, 200))
        d.text((x - tw / 2, ty), nm, font=f, fill=col)
        if names[si] in TRANSFER:
            tx = x - 14 * len(TRANSFER[names[si]]) + 2
            for ln in TRANSFER[names[si]]:
                d.rounded_rectangle((tx, y + 26, tx + 26, y + 52), radius=4, fill=(96, 100, 104))
                ff = F(FONT_NUM, 18)
                tw2, th2 = text_w(d, ln, ff); bb = d.textbbox((0, 0), ln, font=ff)
                d.text((tx + 13 - tw2 / 2 - bb[0], y + 39 - th2 / 2 - bb[1]), ln, font=ff, fill=(235, 235, 230))
                tx += 28
    # direction chevrons on the line after current station
    for k in range(order.index(cur), 15):
        xa = x0 + (x1 - x0) * (k + 0.5) / 15
        d.polygon([(xa - 8, y - 7), (xa + 6, y), (xa - 8, y + 7)], fill=(60, 60, 60))
    d.rectangle((0, 0, 290, H), fill=(40, 43, 46))
    line_badge(d, 18, 30, 92)
    term = STATIONS[15] if side == "A" else STATIONS[0]
    d.text((124, 34), "开往", font=F(FONT_ZH, 36), fill=(200, 200, 196))
    d.text((124, 78), term[0], font=fit_font(d, term[0], FONT_ZH, 44, 160), fill=(236, 236, 232))
    d.text((18, 150), "To " + term[1], font=fit_font(d, "To " + term[1], FONT_EN, 30, 262), fill=(170, 172, 172))
    d.text((18, 196), "本站 " + zh, font=fit_font(d, "本站 " + zh, FONT_ZH, 30, 262), fill=(200, 200, 196))
    save(img, SIGN, f"T_PSD_Header_{key}_{side}.png")


def line_map_poster(key):
    zh = KEYS[key]
    names = [s[0] for s in STATIONS]
    cur = names.index(zh)
    W, H = 1024, 1536
    img = Image.new("RGB", (W, H), (226, 226, 222))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W, 150), fill=SIGN_BG)
    line_badge(d, 40, 25, 100)
    d.text((170, 30), "1号线 线路图", font=F(FONT_ZH, 60), fill=SIGN_FG)
    d.text((172, 100), "Line 1 Route Map", font=F(FONT_EN, 34), fill=SIGN_GREY)
    xL = 260; y0, y1 = 220, H - 120
    d.rectangle((xL - 12, y0, xL + 12, y1), fill=L1_YELLOW)
    for k, (z, e) in enumerate(STATIONS):
        y = y0 + (y1 - y0) * k / 15
        if k == cur:
            d.ellipse((xL - 30, y - 30, xL + 30, y + 30), fill=(250, 250, 246), outline=(30, 30, 30), width=6)
            d.rectangle((xL + 50, y - 34, W - 40, y + 34), fill=(205, 200, 180))
        else:
            d.ellipse((xL - 18, y - 18, xL + 18, y + 18), fill=(250, 250, 246), outline=(40, 40, 40), width=4)
        d.text((xL + 64, y - 30), z, font=F(FONT_ZH, 40), fill=(30, 30, 30))
        d.text((xL + 64 + text_w(d, z, F(FONT_ZH, 40))[0] + 18, y - 18), e, font=fit_font(d, e, FONT_EN, 26, 430), fill=(80, 80, 80))
        if z in TRANSFER:
            tx = xL - 70 - 44 * (len(TRANSFER[z]) - 1)
            for ln in TRANSFER[z]:
                d.rounded_rectangle((tx - 18, y - 18, tx + 18, y + 18), radius=5, fill=(110, 114, 118))
                ff = F(FONT_NUM, 22)
                tw2, th2 = text_w(d, ln, ff); bb = d.textbbox((0, 0), ln, font=ff)
                d.text((tx - tw2 / 2 - bb[0], y - th2 / 2 - bb[1]), ln, font=ff, fill=(240, 240, 236))
                tx += 44
    d.text((40, H - 80), "您在此 You are here: " + zh, font=F(FONT_ZH, 32), fill=(60, 60, 60))
    save(img, SIGN, f"T_LineMap_Poster_{key}.png")


def psa_posters():
    """Muted public-service / city posters for the trackside light boxes (4.0 m x 1.5 m -> 2048 x 768)."""
    items = [
        ("文明乘车  先下后上", "Let passengers off first", ((92, 104, 110), (150, 156, 150))),
        ("请勿倚靠屏蔽门", "Do not lean on the platform screen doors", ((120, 112, 96), (170, 160, 140))),
        ("岭南建筑  陈家祠", "Lingnan architecture: Chen Clan Academy", ((96, 96, 100), (156, 150, 140))),
        ("东山洋楼  红砖记忆", "Dongshan villas: red-brick memory", ((118, 92, 84), (166, 140, 128))),
        ("千年商都  广州", "Guangzhou: a millennium trading city", ((84, 98, 104), (140, 150, 152))),
    ]
    for k, (zh, en, (c0, c1)) in enumerate(items):
        W, H = 2048, 768
        g = fbm(W, H, 300 + k, ((2, 0.7), (8, 0.3)))
        img = colorize(g, c0, c1).convert("RGB")
        d = ImageDraw.Draw(img)
        rnd = random.Random(400 + k)
        for _ in range(7):                       # abstract architectural blocks
            x = rnd.randint(1100, 1950); w = rnd.randint(80, 260); h = rnd.randint(150, 600)
            col = tuple(int(c * rnd.uniform(0.75, 1.05)) for c in c1)
            d.rectangle((x, H - h, x + w, H), fill=col)
        d.rectangle((0, 0, 980, H), fill=tuple(int(c * 0.82) for c in c0))
        d.text((70, 230), zh, font=fit_font(d, zh, FONT_ZH, 110, 860), fill=(236, 236, 232))
        d.text((74, 390), en, font=fit_font(d, en, FONT_EN, 44, 860), fill=(210, 210, 206))
        d.rectangle((70, 470, 300, 478), fill=L1_YELLOW)
        d.text((70, H - 90), "广州地铁 公益宣传", font=F(FONT_ZH, 34), fill=(200, 200, 196))
        save(img, SIGN, f"T_Ad_PSA_{k+1}.png")


def pis_screen(key):
    zh = KEYS[key]
    W, H = 1024, 256
    img = Image.new("RGB", (W, H), (18, 22, 28))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W, 54), fill=(40, 48, 58))
    d.text((20, 10), f"{zh}站  Line 1", font=F(FONT_ZH, 32), fill=(220, 220, 215))
    d.text((W - 170, 10), "08:42", font=F(FONT_NUM, 34), fill=(220, 220, 215))
    d.text((20, 78), "往 广州东站", font=F(FONT_ZH, 52), fill=(235, 235, 230))
    d.text((20, 150), "To Guangzhou East Rly Stn", font=F(FONT_EN, 30), fill=(170, 175, 180))
    d.text((620, 70), "2", font=F(FONT_NUM, 120), fill=(220, 200, 120))
    d.text((720, 110), "分钟", font=F(FONT_ZH, 46), fill=(220, 220, 215))
    d.text((720, 168), "min", font=F(FONT_EN, 30), fill=(170, 175, 180))
    d.rectangle((0, H - 38, W, H), fill=(40, 48, 58))
    d.text((20, H - 34), "请照顾好老人和小孩 Please look after the elderly and children", font=F(FONT_ZH, 22), fill=(190, 190, 186))
    save(img, SIGN, f"T_PIS_{key}.png")


def emergency_sticker():
    W, H = 512, 256
    img = Image.new("RGB", (W, H), (78, 120, 96))
    d = ImageDraw.Draw(img)
    d.text((30, 30), "应急门", font=F(FONT_ZH, 92), fill=(240, 240, 236))
    d.text((34, 150), "Emergency Exit", font=F(FONT_EN, 52), fill=(230, 236, 230))
    save(img, SIGN, "T_PSD_EmergencySticker.png")


def door_sticker():
    """Sliding-door glass sticker strip (transparent PNG)."""
    W, H = 1024, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((10, 40, W - 10, H - 40), radius=20, fill=(200, 180, 100, 210))
    d.text((60, 70), "小心夹手  请勿倚靠", font=F(FONT_ZH, 64), fill=(40, 40, 40, 255))
    d.text((64, 150), "Mind your hands  Do not lean", font=F(FONT_EN, 34), fill=(50, 50, 50, 255))
    save(img, SIGN, "T_PSD_DoorSticker.png")


def city_station_totem():
    """Generic metro entrance totem face (0.6 m x 3.0 m). Generic M-mark, not an official logo."""
    W, H = 256, 1280
    img = Image.new("RGB", (W, H), SIGN_BG)
    d = ImageDraw.Draw(img)
    d.ellipse((28, 40, 228, 240), outline=SIGN_FG, width=16)
    f = F(FONT_EN_B, 120); tw, th = text_w(d, "M", f); b = d.textbbox((0, 0), "M", font=f)
    d.text((128 - tw / 2 - b[0], 140 - th / 2 - b[1]), "M", font=f, fill=SIGN_FG)
    for k, ch in enumerate("地铁"):
        fz = F(FONT_ZH, 130)
        tw, th = text_w(d, ch, fz)
        d.text((128 - tw / 2, 320 + k * 160), ch, font=fz, fill=SIGN_FG)
    line_badge(d, 68, 700, 120)
    d.text((40, 870), "METRO", font=F(FONT_EN_B, 52), fill=SIGN_GREY)
    save(img, SIGN, "T_City_MetroTotem.png")


def city_station_names():
    for key, zh in KEYS.items():
        en = dict(STATIONS)[zh]
        W, H = 1024, 256
        img = Image.new("RGB", (W, H), SIGN_BG)
        d = ImageDraw.Draw(img)
        line_badge(d, 24, 40, 176)
        d.text((230, 18), zh + "站", font=fit_font(d, zh + "站", FONT_ZH, 120, W - 260), fill=SIGN_FG)
        d.text((234, 170), en + " Station", font=fit_font(d, en + " Station", FONT_EN, 48, W - 260), fill=SIGN_GREY)
        save(img, SIGN, f"T_City_EntranceName_{key}.png")


if __name__ == "__main__":
    floor_granite(); tactile("warn"); tactile("guide"); door_marking(); ceiling_strip(); wall_panel()
    concrete("T_Concrete_Trackbed.png", (92, 92, 90), (132, 132, 128), 111)
    concrete("T_Concrete_Light.png", (150, 150, 146), (182, 182, 178), 121, stains=False)
    concrete("T_Concrete_Viaduct.png", (118, 118, 114), (156, 156, 150), 131)
    escalator_steps()
    facade("OldRes", 1024, 1024, 2, 2, (166, 160, 148), (190, 184, 172), "old_res", 201)
    facade("ResTile", 1024, 1024, 2, 2, (178, 176, 170), (200, 198, 192), "res_tile", 202)
    facade("Glass", 1024, 1024, 2, 2, (80, 90, 98), (96, 106, 112), "glass", 203)
    facade("Commercial", 1024, 1024, 2, 2, (170, 168, 162), (192, 190, 184), "commercial", 204)
    facade("BrickRed", 1024, 1024, 2, 2, (128, 82, 68), (152, 104, 88), "brick_red", 205)
    facade("Lingnan", 1024, 1024, 2, 2, (112, 114, 114), (136, 138, 138), "lingnan", 206)
    facade("Concrete", 1024, 1024, 2, 2, (150, 150, 146), (170, 170, 166), "concrete", 207)
    ground_textures()
    for k in KEYS:
        station_name_panel(k); direction_sign(k); header_strip(k, "A"); header_strip(k, "B")
        line_map_poster(k); pis_screen(k)
    exit_sign()
    for k, letters in EXITS_OPEN.items():
        exit_sign(k, letters)
    psa_posters(); emergency_sticker(); door_sticker(); city_station_totem(); city_station_names()
    n1 = len(os.listdir(SURF)); n2 = len(os.listdir(SIGN))
    print(f"surfaces: {n1} files, signage: {n2} files")
