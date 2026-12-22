# Builds one labelled contact sheet per concept from build/concepts/c<N>_<S>.jpg.
import json
from PIL import Image, ImageDraw, ImageFont
O = "build/concepts"
T = json.load(open(f"{O}/titles.json"))
names = {"1": "CONTOH 1 · Satu Bulan Dengan RULL", "2": "CONTOH 2 · Deconstructed", "3": "CONTOH 3 · Editorial"}
fb = ImageFont.truetype("/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf", 40)
fs = ImageFont.truetype("/usr/share/fonts/opentype/inter/InterDisplay-SemiBold.otf", 22)
for c, titles in T.items():
    n = len(titles); w, h = 360, 640; cols = min(4, n); rows = (n + cols - 1) // cols
    S = Image.new("RGB", (w * cols + 20, (h + 44) * rows + 90), (22, 22, 24)); d = ImageDraw.Draw(S)
    d.text((16, 24), names[c] + "  (mockup — bukan render akhir)", fill=(254, 114, 10), font=fb)
    for i, t in enumerate(titles):
        x = 10 + (i % cols) * w; y = 90 + (i // cols) * (h + 44)
        d.text((x + 6, y + 8), t, fill=(230, 230, 235), font=fs)
        S.paste(Image.open(f"{O}/c{c}_{i}.jpg").resize((w - 10, h)), (x + 3, y + 42))
    S.save(f"{O}/RULL_CONCEPT_{c}.jpg", quality=88)
