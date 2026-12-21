#!/usr/bin/env python3
"""
Generate LUMA icon/logo exports from the official supplied brand images.

The supplied images in brand/source/ are the single source of truth. This script
never redraws the logo: it only crops, rescales and removes the flat background
so the same artwork can be used at the sizes a PWA needs.

  brand/source/luma-app-icon.jpg   -> PWA icons, apple-touch-icon, favicons,
                                      in-app icon tile
  brand/source/luma-wordmark.jpg   -> transparent wordmark PNG (light + dark mode)

Run:  python3 scripts/generate-brand-assets.py
Requires: Pillow, numpy
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "brand" / "source"
ICONS = ROOT / "public" / "icons"
BRAND = ROOT / "public" / "brand"

# Measured on the supplied 440x440 icon: the white rounded tile spans 40..400 px
# with a ~109 px corner radius. 78..362 is the largest square fully inside the
# tile's flat interior, so it contains the whole symbol and none of the outer
# drop shadow or rounded corners.
TILE = (40, 40, 400, 400)
INNER = (78, 78, 362, 362)


def tile_background(icon: np.ndarray) -> tuple[int, int, int]:
    """Median colour of the tile interior where there is no orange symbol."""
    x0, y0, x1, y1 = INNER
    region = icon[y0:y1, x0:x1].reshape(-1, 3).astype(int)
    not_orange = region[(region[:, 0] - region[:, 2]) < 12]
    return tuple(int(v) for v in np.median(not_orange, axis=0))


def render_tile(size: int, scale: float = 1.0) -> Image.Image:
    """
    Square, full-bleed version of the app tile (no rounded corners, no outer
    shadow). The platform (iOS / Android) applies its own corner mask.
    `scale` < 1 shrinks the artwork inside the canvas (used for maskable icons
    whose safe zone is the central 80 % circle).
    """
    icon_img = Image.open(SRC / "luma-app-icon.jpg").convert("RGB")
    tile_px = TILE[2] - TILE[0]
    k = size * scale / tile_px  # source px -> output px

    inner = icon_img.crop(INNER)
    w = round((INNER[2] - INNER[0]) * k)
    inner = inner.resize((w, w), Image.LANCZOS)
    offset = round(size / 2 - ((TILE[0] + TILE[2]) / 2 - INNER[0]) * k)

    # Background: extend the crop's own edge pixels outwards (the tile interior
    # has a subtle light gradient), then blur so the extension is smooth.
    before = max(0, offset)
    after = max(0, size - offset - w)
    arr = np.array(inner)
    padded = np.pad(arr, ((before, after), (before, after), (0, 0)), mode="edge")
    canvas = Image.fromarray(padded[:size, :size]).filter(
        ImageFilter.GaussianBlur(max(2, size * 0.03))
    )

    # Feather the original crop into that background so no seam is visible.
    mask = Image.new("L", (w, w), 0)
    pad = max(2, round(w * 0.05))
    mask.paste(255, (pad, pad, w - pad, w - pad))
    mask = mask.filter(ImageFilter.GaussianBlur(pad / 2))
    canvas.paste(inner, (offset, offset), mask)
    return canvas


def wordmark_transparent() -> Image.Image:
    """
    Remove the flat off-white background from the wordmark by colour unmixing:
    every pixel is treated as a mix of the background and the single brand
    orange, so anti-aliased edges are preserved exactly.
    """
    img = np.array(Image.open(SRC / "luma-wordmark.jpg").convert("RGB")).astype(float)
    bg = np.median(img[:20, :20].reshape(-1, 3), axis=0)
    letters = (img[..., 0] - img[..., 2]) > 60
    ink = np.median(img[letters], axis=0)

    # Use the channel with the largest contrast (blue) to estimate coverage.
    alpha = (bg[2] - img[..., 2]) / (bg[2] - ink[2])
    alpha = np.clip(alpha, 0, 1)
    alpha[alpha < 0.03] = 0  # JPEG noise in the background

    out = np.zeros((*img.shape[:2], 4), dtype=np.uint8)
    out[..., :3] = ink.astype(np.uint8)
    out[..., 3] = (alpha * 255).round().astype(np.uint8)
    im = Image.fromarray(out, "RGBA")
    bbox = im.getbbox()
    margin = 8
    return im.crop((bbox[0] - margin, bbox[1] - margin, bbox[2] + margin, bbox[3] + margin))


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    BRAND.mkdir(parents=True, exist_ok=True)

    for size, name in [
        (192, "pwa-192.png"),
        (512, "pwa-512.png"),
        (180, "apple-touch-icon.png"),
        (64, "favicon-64.png"),
        (32, "favicon-32.png"),
    ]:
        render_tile(size).save(ICONS / name, optimize=True)

    # Maskable: artwork inside the 80 % safe zone.
    render_tile(512, scale=0.78).save(ICONS / "maskable-512.png", optimize=True)

    render_tile(48).save(
        ROOT / "public" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)]
    )

    # In-app tile (rounded via CSS) for header, sidebar, login and splash.
    render_tile(256).save(BRAND / "luma-icon-256.png", optimize=True)

    wm = wordmark_transparent()
    wm.save(BRAND / "luma-wordmark.png", optimize=True)
    print("tile background:", tile_background(np.array(Image.open(SRC / "luma-app-icon.jpg").convert("RGB"))))
    print("wordmark size:", wm.size)
    print("done")


if __name__ == "__main__":
    main()
