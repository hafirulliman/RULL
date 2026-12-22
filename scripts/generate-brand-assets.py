#!/usr/bin/env python3
"""
Generate RULL icon/logo exports from the official supplied brand sheet.

brand/source/rull-brand-sheet.png is the single source of truth, kept exactly
as supplied. This script never redraws the logo: it only crops the artwork
from the sheet, removes the flat white background and rescales it.

  Logo mark (large, left)          -> app icon tile, PWA icons, favicons, splash
  Horizontal logo (top right)      -> wordmark PNG/WebP (light mode)
                                      + dark-mode copy where only the dark-grey
                                      "RULL" letters are shown light (the orange
                                      mark is untouched)

The app icon is composed like the sheet's "Favicon / App icon": the same mark
on a white square, at the same size and position (measured from the sheet).
Corners are left square: iOS and Android apply their own rounded mask.

Run:  python3 scripts/generate-brand-assets.py
Requires: Pillow, numpy
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SHEET = ROOT / "brand" / "source" / "rull-brand-sheet.png"
ICONS = ROOT / "public" / "icons"
BRAND = ROOT / "public" / "brand"

# Measured on the supplied 1448 x 1086 sheet (px, left/top/right/bottom).
MARK_BOX = (121, 319, 557, 718)        # large logo mark, with a white margin
WORDMARK_BOX = (715, 241, 1345, 406)   # horizontal logo, with a white margin
APP_TILE = (894, 545, 1154, 805)       # the white app-icon tile (260 px)
APP_TILE_MARK = (944, 603, 1108, 754)  # the mark inside that tile

DARK_MODE_TEXT = (244, 244, 245)       # light letters for the dark-mode wordmark


def unmix(region: Image.Image) -> tuple[np.ndarray, np.ndarray]:
    """
    Separate artwork from the white background.

    Each pixel is treated as a mix of the background and the nearest solid
    ink colour (orange gradient or dark grey), so anti-aliased edges keep
    their exact coverage. Returns (ink RGB float array, alpha 0..1).
    """
    img = np.array(region.convert("RGB")).astype(float)
    h, w, _ = img.shape
    border = np.concatenate([img[:4].reshape(-1, 3), img[-4:].reshape(-1, 3), img[:, :4].reshape(-1, 3), img[:, -4:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    deficit = (bg - img).max(axis=2)
    solid = deficit > 150

    # Spread each solid pixel's colour outwards so every edge pixel knows the
    # ink it was blended from (nearest solid neighbour, a few px is enough).
    ink = np.where(solid[..., None], img, 0.0)
    known = solid.copy()
    for _ in range(12):
        if known.all():
            break
        acc = np.zeros_like(ink)
        cnt = np.zeros((h, w))
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            k = np.roll(known, (dy, dx), axis=(0, 1))
            acc += np.roll(ink, (dy, dx), axis=(0, 1)) * k[..., None]
            cnt += k
        new = (~known) & (cnt > 0)
        ink[new] = acc[new] / cnt[new][:, None]
        known |= new

    d = bg - ink
    alpha = ((bg - img) * d).sum(axis=2) / np.maximum((d * d).sum(axis=2), 1e-6)
    alpha = np.clip(alpha, 0, 1)
    alpha[solid] = 1
    alpha[(deficit < 6) | ~known] = 0  # background noise
    ink[solid] = img[solid]
    return ink, alpha


def to_rgba(ink: np.ndarray, alpha: np.ndarray) -> Image.Image:
    out = np.zeros((*alpha.shape, 4), dtype=np.uint8)
    out[..., :3] = np.clip(ink, 0, 255).round().astype(np.uint8)
    out[..., 3] = (alpha * 255).round().astype(np.uint8)
    im = Image.fromarray(out, "RGBA")
    return im.crop(im.getbbox())


def logo_mark() -> Image.Image:
    ink, alpha = unmix(Image.open(SHEET).crop(MARK_BOX))
    return to_rgba(ink, alpha)


def wordmarks() -> tuple[Image.Image, Image.Image]:
    ink, alpha = unmix(Image.open(SHEET).crop(WORDMARK_BOX))
    light = to_rgba(ink, alpha)
    # Dark mode: only the neutral (grey) letters change colour.
    neutral = (ink.max(axis=2) - ink.min(axis=2)) < 40
    dark_ink = ink.copy()
    dark_ink[neutral] = DARK_MODE_TEXT
    dark = to_rgba(dark_ink, alpha)
    return light, dark


def render_tile(size: int, mark: Image.Image, scale: float = 1.0) -> Image.Image:
    """
    Full-bleed app icon: the mark on white, sized and placed as on the sheet's
    app-icon tile. `scale` < 1 shrinks the whole design (maskable safe zone).
    """
    tile_px = APP_TILE[2] - APP_TILE[0]
    mark_w = (APP_TILE_MARK[2] - APP_TILE_MARK[0]) / tile_px * size * scale
    cx = ((APP_TILE_MARK[0] + APP_TILE_MARK[2]) / 2 - APP_TILE[0]) / tile_px
    cy = ((APP_TILE_MARK[1] + APP_TILE_MARK[3]) / 2 - APP_TILE[1]) / tile_px
    # Centre offset is measured on the sheet; scale it with the design.
    cx = 0.5 + (cx - 0.5) * scale
    cy = 0.5 + (cy - 0.5) * scale
    w = round(mark_w)
    h = round(mark.height * w / mark.width)
    m = mark.resize((w, h), Image.LANCZOS)
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    canvas.paste(m, (round(cx * size - w / 2), round(cy * size - h / 2)), m)
    return canvas


# iPhone launch screens (portrait). iOS shows these before the page loads;
# without them an installed web app starts on a plain white screen.
# (CSS width, CSS height, device pixel ratio). Matches the in-page splash:
# the icon tile, 88 CSS px, corners rounded at 22 %, centred.
IPHONES = [
    (440, 956, 3), (402, 874, 3), (430, 932, 3), (393, 852, 3), (428, 926, 3),
    (390, 844, 3), (375, 812, 3), (414, 896, 3), (414, 896, 2), (375, 667, 2),
]
SPLASH_BG = {"light": (255, 255, 255), "dark": (19, 19, 21)}  # index.html splash colours


def startup_image(w: int, h: int, dpr: int, theme: str, mark: Image.Image) -> Image.Image:
    px = round(88 * dpr)
    tile = render_tile(px, mark)
    mask = Image.new("L", (px * 4, px * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, px * 4 - 1, px * 4 - 1), radius=round(px * 4 * 0.22), fill=255)
    mask = mask.resize((px, px), Image.LANCZOS)
    canvas = Image.new("RGB", (w * dpr, h * dpr), SPLASH_BG[theme])
    canvas.paste(tile, ((w * dpr - px) // 2, (h * dpr - px) // 2), mask)
    return canvas


def splash_links() -> str:
    lines = []
    for w, h, dpr in IPHONES:
        for theme in ("light", "dark"):
            media = f"(device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {dpr}) and (orientation: portrait) and (prefers-color-scheme: {theme})"
            lines.append(f'    <link rel="apple-touch-startup-image" media="{media}" href="/splash/{w}x{h}@{dpr}x-{theme}.png" />')
    return "\n".join(lines)


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    BRAND.mkdir(parents=True, exist_ok=True)
    mark = logo_mark()
    # Transparent mark for reuse outside the app (not shipped to phones).
    mark.save(ROOT / "brand" / "rull-mark.png", optimize=True)

    for size, name in [
        (192, "pwa-192.png"),
        (512, "pwa-512.png"),
        (180, "apple-touch-icon.png"),
        (64, "favicon-64.png"),
        (32, "favicon-32.png"),
    ]:
        render_tile(size, mark).save(ICONS / name, optimize=True)

    # Maskable: whole design inside Android's 80 % safe zone.
    render_tile(512, mark, scale=0.8).save(ICONS / "maskable-512.png", optimize=True)

    render_tile(48, mark).save(ROOT / "public" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

    # In-app tile (rounded via CSS) for header, login and splash; WebP copies
    # are lossless (same pixels) at the sizes actually displayed.
    render_tile(256, mark).save(BRAND / "rull-icon-256.png", optimize=True)
    for size in (96, 192):
        render_tile(size, mark).save(BRAND / f"rull-icon-{size}.webp", lossless=True, method=6)

    light, dark = wordmarks()
    for im, suffix in ((light, ""), (dark, "-dark")):
        im.save(BRAND / f"rull-wordmark{suffix}.png", optimize=True)
        for width in (240, 480):
            height = round(im.height * width / im.width)
            im.resize((width, height), Image.LANCZOS).save(BRAND / f"rull-wordmark{suffix}-{width}.webp", lossless=True, method=6)

    splash = ROOT / "public" / "splash"
    splash.mkdir(exist_ok=True)
    for w, h, dpr in IPHONES:
        for theme in ("light", "dark"):
            startup_image(w, h, dpr, theme, mark).save(splash / f"{w}x{h}@{dpr}x-{theme}.png", optimize=True)

    # Keep index.html's launch-screen links in step with the files.
    html_path = ROOT / "index.html"
    html = html_path.read_text()
    start, end = "    <!-- startup images: generated -->", "    <!-- /startup images -->"
    block = f"{start}\n{splash_links()}\n{end}"
    if start in html:
        html = html[: html.index(start)] + block + html[html.index(end) + len(end):]
    html_path.write_text(html)

    print("mark:", mark.size, "wordmark:", light.size)
    print("done")


if __name__ == "__main__":
    main()
