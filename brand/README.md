# RULL brand assets

`source/rull-brand-sheet.png` is the official brand sheet exactly as supplied.
**Do not edit or redraw it.** `brand/rull-mark.png` and everything in `public/icons/`, `public/brand/`,
`public/splash/` and `public/favicon.ico` is generated from it by
`scripts/generate-brand-assets.py` (`npm run brand:assets`):

| Output | Made by |
| --- | --- |
| `brand/rull-mark.png` | The large logo mark, cropped from the sheet, white background removed (colour unmixing keeps the smooth edges). For use elsewhere; not shipped in the app. |
| `public/icons/pwa-192.png`, `pwa-512.png`, `apple-touch-icon.png`, `favicon-*.png`, `public/favicon.ico` | The mark on a white square, sized and placed as on the sheet's app-icon tile (square corners: iOS and Android apply their own mask). |
| `public/icons/maskable-512.png` | Same, scaled to sit inside Android's 80 % safe zone. |
| `public/brand/rull-icon-*.{png,webp}` | In-app icon (top bar, splash); corners rounded in CSS. |
| `public/brand/rull-wordmark*.{png,webp}` | Horizontal logo with the background removed. |
| `public/brand/rull-wordmark-dark*.{png,webp}` | Same, with only the dark-grey "RULL" letters shown light for dark mode. The orange mark is unchanged. |
| `public/splash/*.png` | iPhone launch screens (icon on white or dark). |

The crop positions are measured on this sheet. If you replace it with a
different layout, update the `*_BOX` values at the top of the script. A
final logo as SVG or large transparent PNGs would give sharper results.
