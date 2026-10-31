"""Calibrate and grid-overlay the FAA Starbase site plan.

Modes (passed via georef.bat):
  probe            - print image size, save a 4x legend crop with a 20px tick ruler
  grid S CX CY     - draw a metric grid (S metres/pixel) anchored so pixel (CX,CY)
                     is world (0,0); save full overlay + zone crops
  crop X0 Y0 X1 Y1 NAME [ZOOM] - save a raw region crop for inspection
"""
import os
import sys
from PIL import Image, ImageDraw

SRC = r"C:\Users\Warwick\Downloads\3d files\extracted\curated\starbase-site-plan.png"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "georef_out")
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")
W, H = im.size
print("size", W, H)


def ruler(draw, scale, step=20, label_every=100):
    for x in range(0, 10_000, step):
        if x * scale > W:
            break
        major = x % label_every == 0
        draw.line([(x, 0), (x, 26 if major else 12)], fill=(255, 0, 0), width=2 if major else 1)
        if major:
            draw.text((x + 2, 28), str(x), fill=(255, 0, 0))


if mode := (sys.argv[1] if len(sys.argv) > 1 else "probe"):
    if mode == "probe":
        crop = im.crop((0, H - 150, 420, H))
        z = 4
        crop = crop.resize((crop.width * z, crop.height * z), Image.LANCZOS)
        d = ImageDraw.Draw(crop)
        ruler(d, 1 / z)
        crop.save(os.path.join(OUT, "legend4x.png"))
        print("saved legend4x.png", crop.size)

    elif mode == "gcrop":
        # crop of the grid overlay (grid_full.png), src-px coords, optional zoom
        x0, y0, x1, y1 = map(int, sys.argv[2:6])
        name = sys.argv[6]
        zoom = int(sys.argv[7]) if len(sys.argv) > 7 else 2
        g = Image.open(os.path.join(OUT, "grid_full.png"))
        c = g.crop((x0, y0, x1, y1))
        if zoom > 1:
            c = c.resize((c.width * zoom, c.height * zoom), Image.LANCZOS)
        c.save(os.path.join(OUT, name + ".png"))
        print("saved", name, c.size)

    elif mode == "crop":
        x0, y0, x1, y1 = map(int, sys.argv[2:6])
        name = sys.argv[6]
        zoom = int(sys.argv[7]) if len(sys.argv) > 7 else 1
        c = im.crop((x0, y0, x1, y1))
        if zoom > 1:
            c = c.resize((c.width * zoom, c.height * zoom), Image.LANCZOS)
        c.save(os.path.join(OUT, name + ".png"))
        print("saved", name, c.size)

    elif mode == "grid":
        mpp = float(sys.argv[2])  # metres per pixel
        cx, cy = float(sys.argv[3]), float(sys.argv[4])
        step = int(round(100 / mpp))  # pixels per 100 m
        ov = im.copy()
        d = ImageDraw.Draw(ov)
        x0 = int(cx) % step
        y0 = int(cy) % step
        for i, x in enumerate(range(x0 - step, W + step, step)):
            major = (x - x0) % (step * 5) == 0
            d.line([(x, 0), (x, H)], fill=(255, 255, 0) if major else (0, 200, 0), width=2 if major else 1)
            metres = round((x - cx) * mpp)
            if major:
                d.text((x + 2, 4), str(metres), fill=(255, 255, 0))
        for y in range(y0 - step, H + step, step):
            major = (y - y0) % (step * 5) == 0
            d.line([(0, y), (W, y)], fill=(255, 255, 0) if major else (0, 200, 0), width=2 if major else 1)
            metres = round((y - cy) * mpp)
            if major:
                d.text((4, y + 2), str(metres), fill=(255, 255, 0))
        ov.save(os.path.join(OUT, "grid_full.png"))
        # half-resolution full view
        ov.resize((W // 2, H // 2), Image.LANCZOS).save(os.path.join(OUT, "grid_half.png"))
        print("saved grid_full.png / grid_half.png, step =", step, "px per 100 m")
