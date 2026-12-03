# -*- coding: utf-8 -*-
"""Leaf-card texture for billboard trees (system Python + Pillow, no third-party imagery):
    python -I scripts/06_leaf_card.py
Writes textures/surfaces/T_Leaf_Card.png: 512x512 RGBA atlas. u 0..0.9 holds the crown silhouette made of
small leaf clusters; u 0.93..0.99 is an opaque bark strip, so the billboard trunk shares the one material.
Lit from the top (lighter upper canopy, darker underside); transparent texels carry the mean leaf colour
so mipmaps do not grow dark fringes.
"""
import math, os, random
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'textures', 'surfaces', 'T_Leaf_Card.png')
S = 1024  # drawn at 2x, downsampled for clean edges
K = S * .9  # crown occupies u 0..0.9
rng = random.Random(7)

# crown = union of lobes (centre x, centre y, radius) in 0..1 card space, y down
LOBES = [(.5, .42, .30), (.30, .55, .22), (.70, .55, .22), (.42, .26, .20), (.62, .28, .19), (.5, .66, .24)]

def inside(x, y):
    return any(math.hypot(x - cx, (y - cy) * 1.05) < r for cx, cy, r in LOBES)

DARK = (52, 84, 52); MID = (82, 118, 66); LIGHT = (128, 156, 84); SUN = (164, 180, 98)

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# branch fork behind the leaves (only shows through gaps in the lower crown)
for _ in range(6):
    x0 = .5 + rng.uniform(-.02, .02); y0 = 1.0
    x1 = .5 + rng.uniform(-.22, .22); y1 = rng.uniform(.5, .7)
    d.line([(x0 * K, y0 * S), (x1 * K, y1 * S)], fill=(74, 60, 46, 255), width=9)
# back-to-front: dark inner mass first, then lighter outer clusters on top
for layer, count, shade in [(0, 2600, .15), (1, 3200, .55), (2, 2200, .9)]:
    for _ in range(count):
        x, y = rng.random(), rng.random()
        if not inside(x, y):
            continue
        # edge clusters thin out so the outline breaks up into leaves
        edge = min(math.hypot(x - cx, y - cy) / r for cx, cy, r in LOBES)
        if edge > .82 and rng.random() < .55:
            continue
        top = 1 - y  # 1 at the top of the card
        t = min(1, max(0, shade * .55 + top * .55 + rng.uniform(-.18, .18) - layer * .02))
        col = lerp(DARK, MID, min(1, t * 1.6)) if t < .6 else lerp(MID, LIGHT if t < .88 else SUN, (t - .6) / .4)
        a = rng.uniform(0, math.pi)
        L = rng.uniform(10, 17) * (1.2 if layer == 0 else 1)
        W = L * rng.uniform(.42, .58)
        px, py = x * K, y * S
        pts = []
        for k in range(10):
            u = k / 10 * math.tau
            ex, ey = math.cos(u) * L, math.sin(u) * W
            pts.append((px + ex * math.cos(a) - ey * math.sin(a), py + ex * math.sin(a) + ey * math.cos(a)))
        d.polygon(pts, fill=col + (255,))

# bark strip (opaque): vertical streaks, u 0.93..0.99
for x in range(int(S * .93), int(S * .99)):
    for y in range(0, S, 4):
        v = 64 + int(10 * math.sin(x * .9) + rng.uniform(-6, 6))
        d.rectangle([x, y, x, y + 3], fill=(v + 22, v + 8, v - 6, 255))
img = img.resize((512, 512), Image.LANCZOS)
# bleed leaf colour into transparent texels (keeps alpha) for clean mip levels
alpha = img.getchannel('A')
rgb = img.convert('RGB')
mask = alpha.point(lambda v: 255 if v > 8 else 0)
mean = tuple(int(c) for c in Image.composite(rgb, Image.new('RGB', rgb.size, (0, 0, 0)), mask).resize((1, 1), Image.BOX).getpixel((0, 0)))
cover = sum(1 for v in mask.get_flattened_data() if v) / (512 * 512)
mean = tuple(min(255, int(c / max(cover, .01))) for c in mean)
bleed = Image.new('RGB', rgb.size, mean)
blur = Image.composite(rgb, bleed, mask).filter(ImageFilter.GaussianBlur(6))
rgb = Image.composite(rgb, blur, mask)
out = rgb.copy(); out.putalpha(alpha)
out.save(OUT, optimize=True)
print('wrote', OUT, 'coverage %.2f' % cover)
