"""Photographic finish for the Cycles frames + a labelled contact sheet.

For each render: gentle S-curve, split-tone (warm highlights, cool shadows),
vignette, and a fine film grain. The grain is what stops a clean CG frame from
reading as a flat gradient field at full size.

Outputs renders/final/*.png and renders/contact-sheet.jpg.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

BASE = Path(__file__).resolve().parent
SRC = (BASE / "renders" / "cycles").resolve()
OUT = (BASE / "renders" / "final").resolve()
for p in (SRC, OUT):
    if p != BASE and BASE not in p.parents:
        raise SystemExit(f"refusing to write outside the project: {p}")
OUT.mkdir(parents=True, exist_ok=True)

TITLES = {
    "01-front-heat-shield": "01  FRONT · HEAT SHIELD",
    "02-front-three-quarter": "02  FRONT THREE-QUARTER",
    "03-profile-right": "03  PROFILE · 90°",
    "04-rear-three-quarter": "04  REAR THREE-QUARTER",
    "05-rear-leeward": "05  REAR · LEEWARD",
    "06-rear-three-quarter-left": "06  REAR THREE-QUARTER · LEFT",
    "07-profile-left": "07  PROFILE · 270°",
    "08-front-three-quarter-left": "08  FRONT THREE-QUARTER · LEFT",
    "09-hero-low": "09  HERO · LOW ANGLE",
    "10-top-down": "10  TOP DOWN",
    "11-engine-bay": "11  ENGINE BAY · 33 RAPTORS",
    "12-booster-portrait": "12  SUPER HEAVY · PORTRAIT",
    "13-ship-portrait": "13  SHIP · PORTRAIT",
    "14-grid-fins": "14  GRID FINS + HOT-STAGE RING",
    "15-aft-flaps": "15  AFT FLAPS · TILE FIELD",
    "16-nose-flaps": "16  NOSE · FORWARD FLAPS",
    "17-hot-stage": "17  HOT-STAGE / SHIP ENGINE SECTION",
    "18-wide-site": "18  WIDE · LAUNCH SITE",
    "19-starbase-aerial": "19  STARBASE · SITE AERIAL",
    "20-pad-a-three-quarter": "20  PAD A · STACK + TOWER",
    "21-tank-farm": "21  TANK FARM · ROAD 4 FRONTAGE",
    "22-pad-b-wedge": "22  PAD B · DEFLECTOR WEDGE",
    "23-megabays": "23  MEGA BAY 1 + 2 · SOUTH FACE",
    "24-beach-view": "24  FROM THE BEACH · TWO TOWERS",
    "25-entrance-bust": "25  ELON · MEMELORD BUST",
    "26-highway-drive": "26  HIGHWAY 4 · GATE APPROACH",
    "27-catch": "27  CATCH · BOOSTER IN THE ARMS",
    "28-nose-tiles": "28  NOSE · HEX TILE FIELD",
    "29-hotstage": "29  HOT-STAGE · VENT BAND + GRID FINS",
    "30-liftoff": "30  LIFTOFF · FLAME + DELUGE STEAM",
    "31-smoke-billow": "31  PAD A · SMOKE MIXING",
    "32-night-launch": "32  NIGHT LAUNCH · PAD GLOW",
}

FONT = None
for cand in (r"C:\Windows\Fonts\consola.ttf", r"C:\Windows\Fonts\segoeui.ttf"):
    if Path(cand).exists():
        FONT = cand
        break


def font(sz: int):
    return ImageFont.truetype(FONT, sz) if FONT else ImageFont.load_default()


def s_curve(a: np.ndarray) -> np.ndarray:
    """Mild contrast S-curve on 0..1, pivot 0.5, monotonic."""
    return np.clip(a + 0.085 * np.sin((a - 0.5) * math.pi), 0, 1)


def finish(img: Image.Image, seed: int) -> Image.Image:
    a = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    h, w, _ = a.shape

    a = s_curve(a)

    # split tone: warm the bright end, cool the dark end
    lum = a.mean(axis=2, keepdims=True)
    warm = np.array([0.020, 0.008, -0.016], dtype=np.float32)
    cool = np.array([-0.012, -0.004, 0.014], dtype=np.float32)
    a = a + warm * (lum ** 1.6) + cool * ((1.0 - lum) ** 2.2)

    # vignette
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
    r = np.sqrt(((xx - cx) / cx) ** 2 + ((yy - cy) / cy) ** 2) / math.sqrt(2)
    vig = 1.0 - 0.18 * np.clip(r, 0, 1) ** 2.1
    a = a * vig[:, :, None]

    # fine monochrome grain, slightly stronger in the shadows (film behaviour)
    rng = np.random.default_rng(seed)
    g = rng.normal(0.0, 1.0, (h, w, 1)).astype(np.float32)
    amp = 0.008 + 0.012 * (1.0 - lum)
    a = a + g * amp

    return Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8))


def contact_sheet(items: list[tuple[str, Path]]) -> None:
    cols = 4
    cell_w, cell_h = 560, 640
    pad, cap = 18, 30
    rows = (len(items) + cols - 1) // cols
    W = cols * (cell_w + pad) + pad
    H = rows * (cell_h + pad + cap) + pad
    sheet = Image.new("RGB", (W, H), (10, 11, 13))
    dr = ImageDraw.Draw(sheet)
    f = font(17)
    fs = font(13)

    for n, (label, path) in enumerate(items):
        cx = pad + (n % cols) * (cell_w + pad)
        cy = pad + (n // cols) * (cell_h + pad + cap)
        im = Image.open(path).convert("RGB")
        im.thumbnail((cell_w, cell_h), Image.LANCZOS)
        ox = cx + (cell_w - im.width) // 2
        oy = cy + (cell_h - im.height)
        sheet.paste(im, (ox, oy))
        dr.text((cx, cy + cell_h + 8), label, fill=(214, 220, 228), font=f)
        dr.text((cx, cy + cell_h + 8 + 20), "procedural model · cycles", fill=(110, 118, 128), font=fs)

    sheet.save(BASE / "renders" / "contact-sheet.jpg", quality=90)


def main() -> None:
    order = list(TITLES.keys())
    files = {p.stem: p for p in SRC.glob("*.png") if not p.stem.startswith("_")}
    done = []
    for i, name in enumerate(order):
        src = files.get(name)
        if not src:
            print("missing:", name)
            continue
        img = finish(Image.open(src), seed=1000 + i)
        dst = OUT / f"{name}.png"
        img.save(dst)
        done.append((TITLES[name], dst))
        print(f"{name:32s} {img.width}x{img.height} -> {dst.name}")
    if done:
        contact_sheet(done)
        print(f"\ncontact sheet: {len(done)} frames -> renders/contact-sheet.jpg")


if __name__ == "__main__":
    main()
