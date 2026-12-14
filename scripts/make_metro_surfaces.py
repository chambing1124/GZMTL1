"""Build original tiled metro surface maps with Pillow. Rerun from any directory."""
from math import sqrt
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / "web/public/assets/textures/metro"
SIZE = 512
rng = Random(86)


def noise(scale):
    image = Image.new("L", (scale, scale))
    image.putdata([rng.randrange(256) for _ in range(scale * scale)])
    # Resize with wrapped border pixels to keep the result tileable.
    wrapped = Image.new("L", (scale * 3, scale * 3))
    for x in range(3):
        for y in range(3):
            wrapped.paste(image, (x * scale, y * scale))
    return wrapped.resize((3 * SIZE, 3 * SIZE), Image.Resampling.BICUBIC).crop(
        (SIZE, SIZE, 2 * SIZE, 2 * SIZE)
    ).load()


def clip(x):
    return round(max(0, min(255, x)))


def write_surface(name, base, roughness, amplitudes, joints, wear=None, metal=0):
    macro, chips, grain = (noise(size) for size in (8, 96, 512))
    strata, mineral, pits = (noise(size) for size in (18, 46, 220))
    color = Image.new("RGB", (SIZE, SIZE))
    packed = Image.new("RGB", (SIZE, SIZE))
    height = Image.new("L", (SIZE, SIZE))
    c, p, h = color.load(), packed.load(), height.load()
    for y in range(SIZE):
        for x in range(SIZE):
            shift = sum((v - 127) * m for v, m in zip((macro[x, y], chips[x, y], grain[x, y]), amplitudes))
            seam = joints(x, y)
            polish = 0
            if name == "granite":
                # Quartz flecks in cloudy veins, worn smooth across the ridges.
                vein = abs(strata[x, y] - 124 + (mineral[x, y] - 127) * 0.38)
                quartz = max(0, 1 - vein / 23)
                speck = max(0, (62 - pits[x, y]) / 62)
                shift += 16 * quartz - 32 * speck + (mineral[x, y] - 127) * 0.105
                polish = 17 * quartz - 31 * speck + (strata[x, y] - 127) * 0.095
            elif name == "enamel":
                pore = max(0, (22 - pits[x, y]) / 22) * max(0, (105 - mineral[x, y]) / 105)
                shift -= 51 * pore
                polish = -52 * pore
            elif name == "brushed_steel":
                shift += (grain[x // 16, y] - 127) * 0.065
            elif name == "vinyl":
                polish = (strata[x, y] - 127) * 0.10
                shift += 0.17 * polish + 36 * max(0, (grain[x, y] - 240) / 15)
            flake = wear[x, y] / 255 if wear else 0
            rust = min(1, flake * 1.3) * (1 - flake) * max(0, (macro[x, y] - 80) / 115)
            bare = max(0, (flake - 0.32) / 0.68) * (1 - 0.8 * rust)
            surface_color = [(k + shift) * (1 - bare) + t * bare for k, t in zip(base, (165, 169, 165))]
            c[x, y] = tuple(clip(k * (1 - rust) + r * rust - 55 * seam)
                            for k, r in zip(surface_color, (95, 52, 26)))
            p[x, y] = (255 - clip(67 * seam + 45 * rust), clip(roughness - polish + (macro[x, y] - 127) * 0.18 + 40 * seam - 64 * bare + 68 * rust), clip(metal + 230 * bare))
            h[x, y] = clip(127 + shift * 0.48 - 48 * seam - 72 * flake + 24 * rust)
    normal = Image.new("RGB", (SIZE, SIZE))
    n = normal.load()
    for y in range(SIZE):
        for x in range(SIZE):
            dx = (h[(x - 1) % SIZE, y] - h[(x + 1) % SIZE, y]) / 255 * 1.5
            dy = (h[x, (y + 1) % SIZE] - h[x, (y - 1) % SIZE]) / 255 * 1.5
            length = sqrt(1 + dx * dx + dy * dy)
            n[x, y] = tuple(clip(127.5 + 127.5 * v / length) for v in (dx, dy, 1))
    color.save(OUT / f"{name}_color.webp", quality=90)
    packed.save(OUT / f"{name}_rough.webp", lossless=True)
    normal.save(OUT / f"{name}_normal.webp", quality=90)


def edge(x, period, width):
    return max(0, 1 - min(x % period, period - x % period) / width)


OUT.mkdir(parents=True, exist_ok=True)
write_surface("granite", (152, 149, 141), 130, (0.078, 0.133, 0.145),
              lambda x, y: max(edge(x, 256, 2.9), edge(y, 256, 2.9)))
write_surface("enamel", (209, 205, 192), 122, (0.016, 0.022, 0.033),
              lambda x, y: max(edge(x, 256, 2.7), edge(y - 18, 512, 2.7)))
write_surface("vinyl", (97, 100, 103), 121, (0.023, 0.031, 0.102),
              lambda x, y: edge(y, 512, 1.6))


def paint_damage():
    mask = Image.new("L", (SIZE, SIZE))
    draw = ImageDraw.Draw(mask)
    for _ in range(230):
        x = rng.randrange(SIZE)
        y = rng.randrange(SIZE)
        near_edge = min(x, y, SIZE - x, SIZE - y) < 34
        size = rng.randint(1, 11) if near_edge else rng.randint(1, 3)
        draw.ellipse((x, y, x + size, y + size * 0.55), fill=rng.randint(100, 245))
    for _ in range(35):
        x, y = (rng.randrange(SIZE) for _ in range(2))
        draw.line((x, y, x + rng.randint(-4, 5), y + rng.randint(8, 33)), fill=rng.randint(105, 235), width=1)
    return mask.filter(ImageFilter.GaussianBlur(0.55)).load()


write_surface("painted_steel", (107, 123, 110), 143, (0.055, 0.065, 0.055),
              lambda _x, _y: 0, paint_damage(), metal=5)
write_surface("brushed_steel", (139, 141, 142), 100, (0.045, 0.048, 0.11),
              lambda _x, _y: 0, paint_damage(), metal=172)

# A joint-free dielectric finish for moulded seats, panels and glass.
write_surface("satin", (244, 244, 242), 123, (0.021, 0.024, 0.05),
              lambda _x, _y: 0)
