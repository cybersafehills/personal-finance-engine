#!/usr/bin/env python3
"""Apply the OneLedger "Black + lime" identity to every logo file in the repo.

  Light surfaces: black (#111111) letters and wordmark, lime (#BED742) bar.
  Dark surfaces:  white letters and wordmark, lime bar.
  App icons:      black tile, white letters, lime bar.
The one-colour black and white logo themes are unchanged.

Run from the repo root:  python3 brand-source/oneledger/apply-black-lime-brand.py
Needs ImageMagick (`magick`) on PATH. Safe to run again: every output is
rebuilt from the untouched olive masters in brand-source/oneledger/steady-masters/
(copies of the kit's Steady SVGs). scripts/generate-brand-assets.mjs writes
the kit's olive files back, so run this straight after it.

Theme keys stay "olive-lime" (light surfaces) and "reverse" (dark surfaces) so
no code that picks a logo has to change; only the colours inside the files do.

App icons keep the mark proportions the previous icon set used:
  standard  mark ~59.5% of tile width (app icons, store icons, most favicons)
  compact   mark ~83% of tile width (48px-class favicons where legibility wins)
  adaptive  mark ~41% on transparent (Android adaptive foreground; the OS
            supplies the background colour from app.json and crops to a mask)
Logo PNGs are redrawn into the exact box the old artwork filled, so layouts
that size or position them do not move. The Android monochrome and
notification icons are silhouettes the OS tints, so they are left untouched.
"""
import os
import re
import struct
import subprocess
import tempfile

BLACK = "#111111"
WHITE = "#FFFFFF"
LIME = "#BED742"

MASTERS = "brand-source/oneledger/steady-masters"
SOURCE = f"{MASTERS}/mark-olive-lime.svg"
OLIVE = "#384717"
CREAM = "#FAF7EF"
# Bounding box of the mark artwork inside its own coordinate space.
MARK_W, MARK_H = 208.6, 111.0

RATIO = {"standard": 0.595, "compact": 0.83, "adaptive": 0.407}

# (path, size or list of sizes for .ico, layout, transparent background?, pixel format)
# Pixel format matches what each file was before: "rgb" for opaque store/app
# icons (Apple rejects an App Store icon with alpha), "rgba" where a platform
# asks for 32-bit (Play listing, Next icon decoder, transparent foreground).
TARGETS = [
    # Mobile app (Expo)
    ("oneledger-mobile/assets/branding/ios-app-icon-1024.png", 1024, "standard", False, "rgb"),
    ("oneledger-mobile/assets/branding/android-legacy-icon-1024.png", 1024, "standard", False, "rgb"),
    ("oneledger-mobile/assets/branding/android-adaptive-foreground-safe-1024.png", 1024, "adaptive", True, "rgba"),
    ("oneledger-mobile/store/google-play/icon-512.png", 512, "standard", False, "rgba"),
    ("oneledger-mobile/assets/favicon.png", 48, "compact", False, "rgb"),
    # Web app
    ("web/app/icon.png", 512, "standard", False, "rgb"),
    ("web/app/apple-icon.png", 180, "standard", False, "rgb"),
    ("web/app/favicon.ico", [16, 32, 48], "compact", False, "rgba"),
    # Platform console
    ("platform/app/icon.png", 512, "standard", False, "rgb"),
    ("platform/app/favicon.ico", [16, 32, 48], "compact", False, "rgba"),
    # Marketing site
    ("marketing/public/apple-touch-icon.png", 180, "standard", False, "rgb"),
    ("marketing/public/favicon-32x32.png", 32, "standard", False, "rgba"),
    ("marketing/public/favicon.ico", [16, 32, 48], "standard", False, "rgba"),
    ("marketing/public/brand/oneledger/app-icons/apple-touch-icon.png", 180, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/app-icons/icon-192.png", 192, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/app-icons/icon-512.png", 512, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/favicon/favicon-16x16.png", 16, "standard", False, "rgba"),
    ("marketing/public/brand/oneledger/favicon/favicon-32x32.png", 32, "standard", False, "rgba"),
    ("marketing/public/brand/oneledger/favicon/favicon-48x48.png", 48, "standard", False, "rgba"),
    ("marketing/public/brand/oneledger/favicon/favicon.ico", [16, 32, 48], "standard", False, "rgba"),
    ("marketing/public/brand/oneledger/steady/oneledger-app-icon-1024.png", 1024, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/steady/oneledger-app-icon-512.png", 512, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/steady/oneledger-app-icon-192.png", 192, "standard", False, "rgb"),
    ("marketing/public/brand/oneledger/steady/oneledger-favicon.png", 32, "standard", False, "rgba"),
]

SVG_TARGETS = [
    ("marketing/public/brand/oneledger/steady/oneledger-app-icon.svg", "standard"),
    # Console header tile (platform/components/ShellFrame.tsx)
    ("platform/public/brand/steady-tile.svg", "standard"),
]

# Logo SVGs: (output, master). olive-lime masters get black letters, reverse
# masters get white letters; lime is kept as is.
LOGO_SVGS = [
    *[(f"web/public/brand/oneledger/steady/{v}-{t}.svg", f"{v}-{t}")
      for v in ("mark", "horizontal", "wordmark") for t in ("olive-lime", "reverse")],
    *[(f"marketing/public/brand/oneledger/steady/oneledger-{v}-{t}.svg", f"{v}-{t}")
      for v in ("mark", "horizontal", "wordmark") for t in ("olive-lime", "reverse")],
    ("platform/public/brand/steady-mark-reverse.svg", "mark-reverse"),
]

# Logo PNGs: (output, master, background or None, canvas (w, h),
#             artwork box (w, h, x, y) the previous file used, pixel format).
LOGO_PNGS = [
    ("marketing/public/brand/oneledger/steady/oneledger-mark-olive-lime.png", "mark-olive-lime", None, (800, 468), (707, 376, 49, 45), "rgba"),
    ("marketing/public/brand/oneledger/steady/oneledger-mark-reverse.png", "mark-reverse", None, (800, 468), (707, 376, 49, 45), "rgba"),
    ("marketing/public/brand/oneledger/steady/oneledger-horizontal-olive-lime.png", "horizontal-olive-lime", None, (1600, 327), (1530, 264, 34, 31), "rgba"),
    ("marketing/public/brand/oneledger/steady/oneledger-horizontal-reverse.png", "horizontal-reverse", None, (1600, 327), (1530, 264, 34, 31), "rgba"),
    ("marketing/public/brand/oneledger-logo-primary.png", "horizontal-olive-lime", None, (1600, 327), (1530, 264, 34, 31), "rgba"),
    ("marketing/public/brand/oneledger/logo/oneledger-logo-primary.png", "horizontal-olive-lime", None, (1600, 327), (1530, 264, 34, 31), "rgba"),
    ("marketing/public/brand/oneledger-mark.png", "mark-olive-lime", None, (800, 468), (707, 376, 49, 45), "rgba"),
    ("marketing/public/brand/oneledger/mark/oneledger-mark.png", "mark-olive-lime", None, (800, 468), (707, 376, 49, 45), "rgba"),
    ("oneledger-mobile/assets/brand/steady-mark-olive-lime.png", "mark-olive-lime", None, (144, 84), (127, 68, 9, 8), "rgba"),
    ("oneledger-mobile/assets/brand/steady-mark-reverse.png", "mark-reverse", None, (144, 84), (127, 68, 9, 8), "rgba"),
    ("oneledger-mobile/assets/brand/steady-horizontal-olive-lime.png", "horizontal-olive-lime", None, (676, 138), (647, 112, 14, 13), "rgba"),
    ("oneledger-mobile/assets/brand/steady-horizontal-reverse.png", "horizontal-reverse", None, (676, 138), (647, 112, 14, 13), "rgba"),
    ("oneledger-mobile/assets/brand/steady-wordmark-olive-lime.png", "wordmark-olive-lime", None, (440, 107), (416, 81, 11, 10), "rgba"),
    ("oneledger-mobile/assets/brand/steady-wordmark-reverse.png", "wordmark-reverse", None, (440, 107), (416, 81, 11, 10), "rgba"),
    ("oneledger-mobile/assets/branding/splash-logo-1024.png", "mark-olive-lime", None, (1024, 1024), (673, 357, 178, 333), "rgba"),
    ("oneledger-mobile/assets/branding/splash-logo-dark-1024.png", "mark-reverse", None, (1024, 1024), (673, 357, 178, 333), "rgba"),
    ("web/public/brand/oneledger/email/v1/logo.png", "horizontal-olive-lime", None, (340, 69), (326, 58, 7, 5), "rgba"),
    ("web/public/brand/oneledger/email/v1/logo-reverse.png", "horizontal-reverse", None, (340, 69), (326, 58, 7, 5), "rgba"),
    ("web/public/brand/oneledger/email/v2/logo.png", "horizontal-olive-lime", None, (340, 69), (326, 58, 7, 5), "rgba"),
    ("web/public/brand/oneledger/startup/apple-splash-1125-2436.png", "mark-olive-lime", '#FFFFFF', (1125, 2436), (339, 180, 394, 1128), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1170-2532.png", "mark-olive-lime", '#FFFFFF', (1170, 2532), (352, 186, 410, 1173), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1179-2556.png", "mark-olive-lime", '#FFFFFF', (1179, 2556), (354, 188, 414, 1184), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1206-2622.png", "mark-olive-lime", '#FFFFFF', (1206, 2622), (363, 193, 423, 1214), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1242-2208.png", "mark-olive-lime", '#FFFFFF', (1242, 2208), (373, 197, 436, 1005), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1242-2688.png", "mark-olive-lime", '#FFFFFF', (1242, 2688), (373, 197, 436, 1245), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1284-2778.png", "mark-olive-lime", '#FFFFFF', (1284, 2778), (386, 205, 451, 1286), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1290-2796.png", "mark-olive-lime", '#FFFFFF', (1290, 2796), (388, 205, 453, 1295), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-1320-2868.png", "mark-olive-lime", '#FFFFFF', (1320, 2868), (397, 211, 463, 1328), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-640-1136.png", "mark-olive-lime", '#FFFFFF', (640, 1136), (193, 103, 224, 516), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-750-1334.png", "mark-olive-lime", '#FFFFFF', (750, 1334), (225, 120, 264, 607), "rgb"),
    ("web/public/brand/oneledger/startup/apple-splash-828-1792.png", "mark-olive-lime", '#FFFFFF', (828, 1792), (250, 132, 290, 830), "rgb"),
]


def load_paths():
    src = open(SOURCE).read()
    paths = dict(re.findall(r'<path fill="(#\w+)"[^>]* d="([^"]+)"', src))
    return paths[OLIVE], paths[LIME]


def icon_svg(layout, transparent):
    mark, bar = load_paths()
    scale = 1024 * RATIO[layout] / MARK_W
    tx = 512 - MARK_W / 2 * scale
    ty = 512 - MARK_H / 2 * scale
    bg = "" if transparent else f'<rect width="1024" height="1024" fill="{BLACK}"/>'
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'
        f'{bg}<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.4f})">'
        f'<path fill="{WHITE}" fill-rule="evenodd" d="{mark}"/>'
        f'<path fill="{LIME}" fill-rule="evenodd" d="{bar}"/></g></svg>'
    )


def recolour(master):
    """The master SVG text in Black + lime."""
    text = open(f"{MASTERS}/{master}.svg").read()
    if master.endswith("olive-lime"):
        assert OLIVE in text, master
        return text.replace(OLIVE, BLACK)
    assert CREAM in text, master
    return text.replace(CREAM, WHITE)


def render_logo(master, bg, canvas, box, fmt, out, tmp):
    """Draw the recoloured master, trimmed, into `box` on a `canvas`."""
    svg_path = os.path.join(tmp, "logo.svg")
    art = os.path.join(tmp, "art.png")
    open(svg_path, "w").write(recolour(master))
    w, h, x, y = box
    subprocess.run(
        ["magick", "-background", "none", "-density", "600", svg_path, "-trim", "+repage",
         "-filter", "Lanczos", "-resize", f"{w}x{h}!", art],
        check=True,
    )
    prefix = "PNG32:" if fmt == "rgba" else "PNG24:"
    subprocess.run(
        ["magick", "-size", f"{canvas[0]}x{canvas[1]}", f"xc:{bg or 'none'}",
         art, "-geometry", f"+{x}+{y}", "-composite", "-strip", prefix + out],
        check=True,
    )


def render(svg_text, size, out, tmp, fmt):
    svg_path = os.path.join(tmp, "icon.svg")
    open(svg_path, "w").write(svg_text)
    prefix = "PNG32:" if fmt == "rgba" else "PNG24:"
    # Render large, then downsample, so small favicons stay crisp.
    subprocess.run(
        ["magick", "-background", "none", "-density", "384", svg_path,
         "-filter", "Lanczos", "-resize", f"{size}x{size}", "-strip", prefix + out],
        check=True,
    )


def write_ico(path, pngs):
    """An .ico holding 32-bit PNG entries, the same layout the old set used."""
    blobs = [open(p, "rb").read() for p, _ in pngs]
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = b""
    for (p, s), blob in zip(pngs, blobs):
        entries += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
    open(path, "wb").write(header + entries + b"".join(blobs))


def main():
    with tempfile.TemporaryDirectory() as tmp:
        for path, size, layout, transparent, fmt in TARGETS:
            svg = icon_svg(layout, transparent)
            if isinstance(size, list):
                parts = []
                for s in size:
                    p = os.path.join(tmp, f"ico-{s}.png")
                    render(svg, s, p, tmp, "rgba")
                    parts.append((p, s))
                write_ico(path, parts)
            else:
                render(svg, size, path, tmp, fmt)
            print("wrote", path)
        for path, layout in SVG_TARGETS:
            open(path, "w").write(icon_svg(layout, False))
            print("wrote", path)
        for path, master in LOGO_SVGS:
            open(path, "w").write(recolour(master))
            print("wrote", path)
        for path, master, bg, canvas, box, fmt in LOGO_PNGS:
            render_logo(master, bg, canvas, box, fmt, path, tmp)
            print("wrote", path)


if __name__ == "__main__":
    main()
