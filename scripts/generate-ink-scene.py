#!/usr/bin/env python3
"""Splits the homepage print (scripts/share-artwork/ink-print.webp) into the masks that components/ink-scene.css colors.

Each side has two: the ink itself, and the body behind it, which hides what lies behind the shape and carries the wave's foam.
Needs NumPy and Pillow. Run it again only when the print changes.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site/components/ink"
HORIZON, UP = 221, 4  # The water line in the print, and how far it is enlarged before its edges are sharpened.
SIDES = {"mountain": (0, 860), "wave": (730, 1586)}
SIZES = {"": 2.75, "-phone": 1.5}

print_ = np.asarray(Image.open(ROOT / "scripts/share-artwork/ink-print.webp").convert("RGB")).astype(float)
paper = np.median(print_[:15].reshape(-1, 3), 0)


def picture(values):
    return Image.fromarray((np.clip(values, 0, 1) * 255).astype(np.uint8))


def values(image):
    return np.asarray(image).astype(float) / 255


def coverage(x0, y0, x1, y1):
    """How much ink each pixel has, measured against a solid part of the print."""
    ink = np.percentile(print_[y0:y1, x0:x1].reshape(-1, 3), 20, 0) - paper
    return ((print_ - paper) @ ink) / (ink @ ink)


def sharpen(ink):
    ink = np.where(values(picture(ink).filter(ImageFilter.GaussianBlur(2.2))) < .05, 0, ink)  # specks of paper grain
    large = picture(ink / 1.2).resize((ink.shape[1] * UP, ink.shape[0] * UP), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.1))
    t = np.clip((values(large) * 1.2 - .32) / .3, 0, 1)
    return t * t * (3 - 2 * t)


def body(ink, right):
    """Everything between the outline and the water line."""
    small = picture(ink).resize((ink.shape[1] // UP, ink.shape[0] // UP), Image.BOX).point(lambda v: 255 if v > 70 else 0)
    sheet = Image.new("L", (small.width + 80, HORIZON + 60), 0)
    sheet.paste(small.crop((0, 0, small.width, HORIZON)), (40, 40))
    ImageDraw.Draw(sheet).rectangle((40, 38 + HORIZON, 40 + small.width, sheet.height), fill=255)
    closed = np.asarray(sheet).copy()
    edge = slice(closed.shape[1] - 42, closed.shape[1] - 40) if right else slice(40, 42)
    closed[np.argmax(closed[:, edge].max(1) > 0):, edge] = 255
    sky = Image.fromarray(closed).filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.MinFilter(13))
    ImageDraw.floodfill(sky, (0, 0), 128)
    land = Image.fromarray(((np.asarray(sky) != 128)[40:40 + HORIZON, 40:40 + small.width] * 255).astype(np.uint8))
    full = Image.new("L", (ink.shape[1], ink.shape[0]), 0)
    soft = land.resize((ink.shape[1], HORIZON * UP), Image.BICUBIC).filter(ImageFilter.GaussianBlur(5))
    full.paste(soft.point(lambda v: max(0, min(255, (v - 105) * 5))), (0, 0))
    return values(full)


def foam(land, x0):
    """The foam at the wave's tip has almost no ink of its own, so its edge is drawn by hand and roughened like the print."""
    def shape(points):
        sheet = Image.new("L", (land.shape[1], land.shape[0]), 0)
        ImageDraw.Draw(sheet).polygon([((x - x0) * UP, y * UP) for x, y in points], fill=255)
        return sheet
    hollow = values(shape([(1255, 108), (1276, 99), (1300, 91), (1311, 100), (1306, 122), (1250, 135)]).filter(ImageFilter.GaussianBlur(3)))
    tip = shape([(1186, 130), (1199, 111), (1230, 89), (1263, 67), (1300, 46), (1345, 30), (1420, 26), (1420, 110), (1330, 96), (1311, 100),
                 (1300, 91), (1276, 99), (1243, 109), (1213, 122)])
    grain = picture(np.random.default_rng(7).random((land.shape[0] // 10 + 1, land.shape[1] // 10 + 1)))
    rough = (values(grain.resize((land.shape[1], land.shape[0]), Image.BICUBIC)) - .5) * .75
    edge = np.clip((values(tip.filter(ImageFilter.GaussianBlur(11))) + rough - .42) * 9, 0, 1)
    land = np.maximum(land * (1 - hollow), edge)
    land[:, :(792 - x0) * UP] = 0
    return land


red, blue = coverage(100, 140, 300, 210), coverage(1450, 150, 1570, 210)
warmth = print_[..., 0] - print_[..., 2]
red[warmth < 20] = 0
blue[warmth > -5] = 0
y, x = np.mgrid[:print_.shape[0], :print_.shape[1]]
own = ((x - 791.5) ** 2 + (y - 121) ** 2 < 74 ** 2) | ((abs(x - 792) < 62) & (y > 224))  # The sun and its reflection are drawn by ink-scene.tsx.
red[own] = blue[own] = 0
OUT.mkdir(exist_ok=True)
for (name, (x0, x1)), ink in zip(SIDES.items(), (red, blue)):
    ink = sharpen(ink[:, x0:x1])
    land = body(ink, name == "wave")
    for part, layer in (("ink", ink), ("body", foam(land, x0) if name == "wave" else land)):
        for suffix, scale in SIZES.items():
            mask = picture(layer).resize((round((x1 - x0) * scale), round(print_.shape[0] * scale)), Image.LANCZOS)
            sheet = Image.new("RGBA", mask.size, (0, 0, 0, 0))
            sheet.putalpha(mask)
            sheet.save(OUT / f"{name}-{part}{suffix}.webp", quality=1, alpha_quality=50, method=6)
