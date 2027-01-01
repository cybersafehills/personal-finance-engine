#!/usr/bin/env python3
"""Draws the Google Play pictures: the banner in English and French (1024 x 500, no alpha) and the 512 icon.

Run from the repository root: python3 brand-source/oneledger/generate-play-graphics.py
Google's rules, read 31 December 2026 (support.google.com/googleplay/android-developer/answer/9866151):
little text, no near-black, white or dark grey background, no copy of the icon, no phone, no "Free".
"""
from PIL import Image, ImageDraw, ImageFont

INK, LIME, OLIVE = "#111111", "#BED742", "#384717"
FONTS = "brand-source/oneledger/fonts/"
OUT = "oneledger-mobile/store/google-play/"
W, H, S = 1024, 500, 3  # drawn three times larger, then reduced
bold = lambda s: ImageFont.truetype(FONTS + "Geist_700Bold.ttf", int(s * S))


def canvas():
    img = Image.new("RGB", (W * S, H * S), LIME)
    return img, ImageDraw.Draw(img)


def words(img, d, x, y, lines, size):
    logo = Image.open("oneledger-mobile/assets/brand/steady-horizontal-black.png").convert("RGBA")
    logo = logo.crop(logo.getbbox())
    h = int(34 * S)
    logo = logo.resize((round(logo.width * h / logo.height), h), Image.LANCZOS)
    img.paste(logo, (x * S, y * S), logo)
    for i, line in enumerate(lines):
        d.text((x * S, (y + 62 + i * size * 1.06) * S), line, font=bold(size), fill=INK)


def save(img, name):
    img.resize((W, H), Image.LANCZOS).convert("RGB").save(f"{OUT}graphics/{name}.png", optimize=True)


def banner(name, lines, size):
    img, d = canvas()
    # The ground under the character, clear of the words.
    d.ellipse((390 * S, 408 * S, 1160 * S, 760 * S), fill=OLIVE)
    fold = Image.open("oneledger-mobile/assets/fold/spending-review.webp").convert("RGBA")
    fold = fold.crop(fold.getbbox())
    h = 408 * S
    fold = fold.resize((round(fold.width * h / fold.height), h), Image.LANCZOS)
    img.paste(fold, (655 * S, 46 * S), fold)
    words(img, d, 112, 102, lines, size)
    save(img, name)


def icon():
    """The app icon, without the two green slivers left on the inside of the white ring."""
    img = Image.open(OUT + "icon-512.png").convert("RGBA")
    px = img.load()
    green = {(x, y) for y in range(512) for x in range(512) if px[x, y][1] - px[x, y][2] > 12}
    groups = []
    while green:
        todo, group = [green.pop()], []
        while todo:
            x, y = todo.pop()
            group.append((x, y))
            for near in ((x + i, y + j) for i in (-1, 0, 1) for j in (-1, 0, 1)):
                if near in green:
                    green.remove(near)
                    todo.append(near)
        groups.append(group)
    for group in sorted(groups, key=len)[:-1]:  # all but the lime bar itself
        for point in group:
            px[point] = (17, 17, 17, 255)
    img.save(OUT + "graphics/icon-512.png", optimize=True)


banner("banner-en", ["Your", "financial", "companion"], 74)
banner("banner-fr", ["Votre", "compagnon", "financier"], 74)
icon()
