# One labelled contact sheet per look from build/v7/preview/<LOOK>_<S>.jpg.
import json
from PIL import Image, ImageDraw, ImageFont
O = "build/v7/preview"; T = json.load(open(f"{O}/titles.json"))
names = {"A": "PREVIEW A · Studio Dark", "B": "PREVIEW B · Studio Light", "C": "PREVIEW C · Cinematic Caption"}
fb = ImageFont.truetype("/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf", 40)
fs = ImageFont.truetype("/usr/share/fonts/opentype/inter/InterDisplay-SemiBold.otf", 22)
for look, titles in T.items():
    n = len(titles); w, h = 330, 587; cols = 6; rows = (n + cols - 1) // cols
    S = Image.new("RGB", (w * cols + 20, (h + 44) * rows + 90), (22, 22, 24)); d = ImageDraw.Draw(S)
    d.text((16, 24), names[look] + "  ·  (story RULL & penutup kekal sama)", fill=(254, 114, 10), font=fb)
    for i, t in enumerate(titles):
        x = 10 + (i % cols) * w; y = 90 + (i // cols) * (h + 44)
        d.text((x + 6, y + 8), t, fill=(230, 230, 235), font=fs)
        S.paste(Image.open(f"{O}/{look}_{i}.jpg").resize((w - 10, h)), (x + 3, y + 42))
    S.save(f"{O}/RULL_V7_PREVIEW_{look}.jpg", quality=88)
