#!/usr/bin/env python3
"""Regenerate every OneLedger app icon and favicon from the Steady "OL" mark.

Current style: "Black + lime" — brand black ground, white letters, lime bar.
Run from the repo root:  python3 brand-source/oneledger/generate-app-icons.py
Needs ImageMagick (`magick`) on PATH.

Each target keeps the mark proportions the previous icon set used:
  standard  mark ~59.5% of tile width (app icons, store icons, most favicons)
  compact   mark ~83% of tile width (48px-class favicons where legibility wins)
  adaptive  mark ~41% on transparent (Android adaptive foreground; the OS
            supplies the background colour from app.json and crops to a mask)
The Android monochrome and notification icons are silhouettes the OS tints,
so they are left untouched.
"""
import os
import re
import struct
import subprocess
import tempfile

BLACK = "#111111"
WHITE = "#FFFFFF"
LIME = "#BED742"

SOURCE = "marketing/public/brand/oneledger/steady/oneledger-mark-olive-lime.svg"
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


def load_paths():
    src = open(SOURCE).read()
    paths = dict(re.findall(r'<path fill="(#\w+)"[^>]* d="([^"]+)"', src))
    return paths["#384717"], paths["#BED742"]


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


if __name__ == "__main__":
    main()
