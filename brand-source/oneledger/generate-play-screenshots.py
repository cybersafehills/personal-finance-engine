"""Google Play phone pictures: real Android app screens on a coloured background.

Run from the repository root: python3 brand-source/oneledger/generate-play-screenshots.py
The screens come from Build 15's code on an Android emulator with made-up data.
Owner's direction (31 Dec 2026): mix the Classic and Minimal looks.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = "oneledger-mobile/store/google-play/screenshots"
FONT = "brand-source/oneledger/fonts/Geist_700Bold.ttf"
W, H = 1080, 1920
GREEN, ORANGE, LIME = ((47, 90, 43), (31, 59, 27)), ((201, 104, 18), (186, 92, 8)), ((198, 221, 78), (182, 208, 56))
INK, WHITE = (25, 48, 22), (255, 255, 255)
SW, TOP, BORDER, RADIUS = 860, 326, 14, 58

PICTURES = [
    ("01-home-classic", "classic-home", LIME, "Your money,\nat a glance", "Votre argent,\nen un coup d’œil"),
    ("02-pay-who", "minimal-pay-who", GREEN, "Choose who\nto pay", "Choisissez\nqui payer"),
    ("03-pay-amount", "minimal-pay-amount", ORANGE, "Type the amount,\nconfirm in MoMo", "Tapez le montant,\nconfirmez dans MoMo"),
    ("04-transactions", "classic-activity", GREEN, "Your payments,\nin one list", "Vos paiements,\ndans une seule liste"),
    ("05-insights", "minimal-insights", LIME, "Understand\nwhere it goes", "Voyez où va\nvotre argent"),
    ("06-two-looks", ("classic-home", "minimal-home"), ORANGE, "Two looks:\nClassic or Minimal", "Deux styles :\nClassic ou Minimal"),
    ("07-add", "classic-add", GREEN, "Add a payment\nyourself", "Ajoutez un paiement\nvous-même"),
    ("08-import", "classic-import", ORANGE, "Bring in your\npast records", "Importez vos\nanciens relevés"),
]


def phone(im, lang, raw, x, top, sw):
    screen = Image.open(f"{ROOT}/raw/{lang}-{raw}.png").convert("RGB")
    sh = round(sw * screen.height / screen.width)
    r = round(RADIUS * sw / SW)
    k = 3  # draw the rounded shapes large, then shrink, for smooth corners
    frame = Image.new("L", (W * k, H * k), 0)
    ImageDraw.Draw(frame).rounded_rectangle(((x - BORDER) * k, (top - BORDER) * k, (x + sw + BORDER) * k, (top + sh + BORDER) * k), (r + BORDER) * k, fill=255)
    im.paste((17, 17, 17), (0, 0), frame.resize((W, H), Image.LANCZOS))
    mask = Image.new("L", (sw * k, sh * k), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw * k - 1, sh * k - 1), r * k, fill=255)
    im.paste(screen.resize((sw, sh), Image.LANCZOS), (x, top), mask.resize((sw, sh), Image.LANCZOS))


def build(lang, name, raw, bg, caption):
    im = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        d.line((0, y, W, y), fill=tuple(round(a + (b - a) * y / H) for a, b in zip(*bg)))
    size = 92
    while max(ImageFont.truetype(FONT, size).getlength(line) for line in caption.split("\n")) > W - 120:
        size -= 2
    d.multiline_text((W / 2, TOP / 2 + 4), caption, font=ImageFont.truetype(FONT, size), fill=INK if bg is LIME else WHITE, anchor="mm", align="center", spacing=14)
    if isinstance(raw, tuple):  # both looks, one phone in front of the other
        phone(im, lang, raw[0], 48, TOP, 620)
        phone(im, lang, raw[1], 412, 764, 620)
    else:
        phone(im, lang, raw, (W - SW) // 2, TOP, SW)
    os.makedirs(f"{ROOT}/{lang}", exist_ok=True)
    im.save(f"{ROOT}/{lang}/{name}.png", optimize=True)


for name, raw, bg, en, fr in PICTURES:
    build("en", name, raw, bg, en)
    build("fr", name, raw, bg, fr)
