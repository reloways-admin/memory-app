"""
Draws the demo's pictures: soft illustrated scenes (no real photos, no real people), each saved
at the app's two sizes (2048 px and 640 px) as demo/photos/<name>.jpg and <name>-thumb.jpg.
Run once with Python 3 and Pillow: python3 demo/make_photos.py
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "photos")
W, H = 2048, 1536


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def sky(img, top, bottom):
    d = ImageDraw.Draw(img)
    for y in range(img.height):
        d.line([(0, y), (img.width, y)], fill=lerp(top, bottom, y / img.height))


def hills(d, base, color, amp, freq, seed):
    rnd = random.Random(seed)
    phase = rnd.random() * 6
    pts = [(0, H)]
    for x in range(0, W + 16, 16):
        y = base + amp * math.sin(x / W * freq * math.pi + phase) + amp * 0.4 * math.sin(x / W * freq * 2.7 + phase * 2)
        pts.append((x, y))
    pts.append((W, H))
    d.polygon(pts, fill=color)


def sun(img, x, y, r, color, glow):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    for i in range(6, 0, -1):
        rr = r * (1 + i * 0.35)
        ld.ellipse([x - rr, y - rr, x + rr, y + rr], fill=glow + (int(18 / i * 3),))
    ld.ellipse([x - r, y - r, x + r, y + r], fill=color + (255,))
    img.alpha_composite(layer)


def tree(d, x, ground, h, color):
    d.rectangle([x - h * 0.03, ground - h * 0.35, x + h * 0.03, ground], fill=(92, 70, 52))
    d.ellipse([x - h * 0.22, ground - h, x + h * 0.22, ground - h * 0.3], fill=color)


def house(d, x, ground, w, wall, roof, window):
    h = w * 0.7
    d.rectangle([x, ground - h, x + w, ground], fill=wall)
    d.polygon([(x - w * 0.08, ground - h), (x + w / 2, ground - h - w * 0.45), (x + w * 1.08, ground - h)], fill=roof)
    d.rectangle([x + w * 0.2, ground - h * 0.65, x + w * 0.42, ground - h * 0.35], fill=window)
    d.rectangle([x + w * 0.58, ground - h * 0.65, x + w * 0.8, ground - h * 0.35], fill=window)


def scene(kind, seed):
    rnd = random.Random(seed)
    img = Image.new("RGBA", (W, H))
    if kind == "sea":
        sky(img, (233, 205, 160), (150, 175, 200))
        sun(img, W * 0.68, H * 0.34, 110, (255, 238, 190), (255, 220, 160))
        d = ImageDraw.Draw(img)
        d.rectangle([0, H * 0.55, W, H], fill=(84, 128, 168))
        for i in range(14):
            y = H * 0.58 + i * 34
            d.line([(rnd.randint(0, W // 2), y), (rnd.randint(W // 2, W), y)], fill=(120, 160, 196), width=4)
        d.polygon([(0, H * 0.86), (W, H * 0.8), (W, H), (0, H)], fill=(226, 204, 160))
    elif kind == "hills":
        sky(img, (196, 220, 238), (236, 232, 214))
        sun(img, W * 0.25, H * 0.25, 90, (255, 246, 214), (255, 240, 200))
        d = ImageDraw.Draw(img)
        hills(d, H * 0.55, (150, 178, 130), 60, 2, seed)
        hills(d, H * 0.66, (112, 150, 98), 50, 3, seed + 1)
        hills(d, H * 0.78, (86, 124, 78), 40, 4, seed + 2)
        for x in (W * 0.62, W * 0.7, W * 0.76):
            tree(d, x, H * 0.8, 260, (66, 104, 62))
    elif kind == "garden":
        sky(img, (214, 232, 214), (244, 240, 222))
        d = ImageDraw.Draw(img)
        hills(d, H * 0.62, (128, 168, 104), 18, 2, seed)
        house(d, W * 0.12, H * 0.68, 520, (238, 226, 206), (176, 92, 70), (120, 150, 170))
        for i in range(40):
            x, y = rnd.randint(0, W), rnd.randint(int(H * 0.72), H)
            c = rnd.choice([(232, 98, 92), (246, 196, 82), (250, 250, 240), (196, 120, 196)])
            d.ellipse([x - 16, y - 16, x + 16, y + 16], fill=c)
        tree(d, W * 0.78, H * 0.74, 520, (88, 132, 80))
    elif kind == "snow":
        sky(img, (210, 218, 232), (238, 240, 246))
        d = ImageDraw.Draw(img)
        hills(d, H * 0.6, (246, 248, 252), 40, 2, seed)
        house(d, W * 0.55, H * 0.72, 480, (150, 96, 80), (240, 242, 248), (255, 214, 140))
        for x in (W * 0.15, W * 0.25, W * 0.33):
            d.polygon([(x, H * 0.4), (x - 90, H * 0.72), (x + 90, H * 0.72)], fill=(70, 104, 92))
        for i in range(260):
            x, y = rnd.randint(0, W), rnd.randint(0, H)
            d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 255, 255))
    elif kind == "night":
        sky(img, (28, 32, 64), (96, 74, 110))
        sun(img, W * 0.8, H * 0.2, 70, (250, 244, 220), (200, 200, 240))
        d = ImageDraw.Draw(img)
        for i in range(9):
            x = i * W / 9
            h = rnd.randint(300, 700)
            d.rectangle([x, H - h, x + W / 9 - 10, H], fill=(40, 40, 62))
            for wy in range(int(H - h + 40), H - 40, 70):
                for wx in range(int(x + 30), int(x + W / 9 - 40), 60):
                    if rnd.random() < 0.45:
                        d.rectangle([wx, wy, wx + 26, wy + 36], fill=(255, 206, 120))
    elif kind == "lake":
        sky(img, (244, 196, 160), (190, 160, 190))
        sun(img, W * 0.5, H * 0.46, 120, (255, 214, 150), (255, 190, 140))
        d = ImageDraw.Draw(img)
        hills(d, H * 0.5, (110, 92, 120), 70, 2, seed)
        d.rectangle([0, H * 0.58, W, H], fill=(150, 120, 150))
        for i in range(10):
            y = H * 0.62 + i * 50
            d.line([(W * 0.35, y), (W * 0.65, y)], fill=(250, 200, 150), width=3)
    elif kind == "kitchen":
        sky(img, (242, 226, 204), (220, 190, 160))
        d = ImageDraw.Draw(img)
        d.rectangle([W * 0.3, H * 0.12, W * 0.7, H * 0.52], fill=(186, 214, 232))
        d.line([(W * 0.5, H * 0.12), (W * 0.5, H * 0.52)], fill=(250, 244, 236), width=18)
        d.line([(W * 0.3, H * 0.32), (W * 0.7, H * 0.32)], fill=(250, 244, 236), width=18)
        d.rectangle([0, H * 0.7, W, H], fill=(170, 120, 84))
        d.ellipse([W * 0.38, H * 0.56, W * 0.62, H * 0.74], fill=(250, 248, 242))
        d.ellipse([W * 0.43, H * 0.58, W * 0.57, H * 0.7], fill=(196, 110, 70))
        d.rectangle([W * 0.7, H * 0.52, W * 0.78, H * 0.7], fill=(236, 236, 230))
    elif kind == "field":
        sky(img, (176, 206, 236), (230, 236, 240))
        d = ImageDraw.Draw(img)
        d.rectangle([0, H * 0.58, W, H], fill=(226, 190, 96))
        for i in range(60):
            x = rnd.randint(0, W)
            d.line([(x, H * 0.58), (x + rnd.randint(-200, 200), H)], fill=(206, 168, 76), width=6)
        for i in range(5):
            cx, cy = rnd.randint(0, W), rnd.randint(60, int(H * 0.35))
            for j in range(4):
                d.ellipse([cx + j * 60 - 90, cy - 40, cx + j * 60 + 30, cy + 40], fill=(250, 250, 252))
    elif kind == "old":
        sky(img, (196, 170, 130), (150, 120, 84))
        d = ImageDraw.Draw(img)
        hills(d, H * 0.6, (122, 98, 70), 30, 2, seed)
        house(d, W * 0.35, H * 0.72, 560, (176, 150, 112), (110, 80, 56), (90, 72, 52))
    img = img.convert("RGB")
    if kind == "old":
        img = img.filter(ImageFilter.GaussianBlur(3))
    return img


PICTURES = [
    ("old-house", "old", 1), ("field-1952", "field", 2), ("sea-1961", "sea", 3), ("hills-1964", "hills", 4),
    ("garden-1970", "garden", 5), ("snow-1975", "snow", 6), ("kitchen-1979", "kitchen", 7), ("lake-1983", "lake", 8),
    ("city-1989", "night", 9), ("garden-1994", "garden", 10), ("sea-1999", "sea", 11), ("hills-2003", "hills", 12),
    ("snow-2008", "snow", 13), ("lake-2012", "lake", 14), ("kitchen-2016", "kitchen", 15), ("field-2019", "field", 16),
]

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, kind, seed in PICTURES:
        img = scene(kind, seed)
        img.save(os.path.join(OUT, f"{name}.jpg"), "JPEG", quality=82)
        thumb = img.copy()
        thumb.thumbnail((640, 640))
        thumb.save(os.path.join(OUT, f"{name}-thumb.jpg"), "JPEG", quality=80)
    print(len(PICTURES), "pictures")
