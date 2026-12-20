#!/usr/bin/env python3
"""Draws the picture shown when someone shares an invitation link (web/public/brand/oneledger/invite-card.png).

1200 x 630, Black + lime. It names no offer or code, so it stays true whatever campaign is running.
Run from the repository root: python3 brand-source/oneledger/generate-invite-card.py
"""
from PIL import Image, ImageDraw, ImageFont

BLACK, INK2, WHITE, MUTED, LIME = "#111111", "#1F2A12", "#FFFFFF", "#B8B8B8", "#BED742"
FONTS = "brand-source/oneledger/fonts/"
W, H = 1200, 630

img = Image.new("RGB", (W, H), BLACK)
d = ImageDraw.Draw(img)
# A soft lime glow in the top right, as on the in-app banners.
for r, a in ((420, 18), (330, 26), (240, 34)):
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((W - 180 - r, 120 - r, W - 180 + r, 120 + r), fill=(190, 215, 66, a))
    img.paste(glow, (0, 0), glow)
d = ImageDraw.Draw(img)

icon = Image.open("web/app/icon.png").convert("RGBA").resize((112, 112), Image.LANCZOS)
mask = Image.new("L", icon.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 111, 111), radius=26, fill=255)
img.paste(icon, (80, 80), mask)
d = ImageDraw.Draw(img)
d.rounded_rectangle((80, 80, 191, 191), radius=26, outline="#3A3A3A", width=2)

bold = lambda s: ImageFont.truetype(FONTS + "Geist_700Bold.ttf", s)
medium = lambda s: ImageFont.truetype(FONTS + "Geist_500Medium.ttf", s)
d.text((216, 104), "OneLedger", font=bold(44), fill=WHITE)
d.text((216, 154), "Your financial companion", font=medium(26), fill=MUTED)

d.text((80, 270), "You\u2019re invited", font=bold(92), fill=WHITE)
d.text((80, 378), "to OneLedger", font=bold(92), fill=LIME)
d.text((80, 506), "All your money in one place.", font=medium(30), fill=MUTED)

# Gift box, drawn like the app's banner art.
gx, gy = 930, 300
d.rounded_rectangle((gx, gy + 70, gx + 190, gy + 230), radius=14, fill=LIME)
d.rounded_rectangle((gx - 14, gy + 30, gx + 204, gy + 86), radius=12, fill="#A9C23A")
d.rectangle((gx + 84, gy + 30, gx + 106, gy + 230), fill=BLACK)
d.ellipse((gx + 36, gy - 30, gx + 98, gy + 34), outline=LIME, width=16)
d.ellipse((gx + 92, gy - 30, gx + 154, gy + 34), outline=LIME, width=16)
img.save("web/public/brand/oneledger/invite-card.png", optimize=True)
print("wrote web/public/brand/oneledger/invite-card.png")
