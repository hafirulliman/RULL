# LUMA brand assets

`source/` holds the official artwork exactly as supplied. **Do not edit or
redraw it.** Everything in `public/icons/` and `public/brand/` is generated from
these files by `scripts/generate-brand-assets.py` (`npm run brand:assets`):

| Output | Made by |
| --- | --- |
| `public/icons/pwa-192.png`, `pwa-512.png`, `apple-touch-icon.png`, `favicon-*.png`, `public/favicon.ico` | Cropping the inside of the white app tile (no outer shadow/rounded corners — iOS and Android apply their own mask) and resizing. |
| `public/icons/maskable-512.png` | Same, scaled to sit inside Android's 80 % safe zone. |
| `public/brand/luma-icon-256.png` | In-app icon (header, login, splash); corners rounded in CSS. |
| `public/brand/luma-wordmark.png` | Wordmark with the off-white background removed (colour unmixing preserves the anti-aliased edges), so it works in light and dark mode. |

The supplied icon is 440×440 px, so large exports are upscaled. For crisper
icons, replace `source/luma-app-icon.jpg` with a ≥1024 px (or vector) version
and re-run the script.
