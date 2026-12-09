from PIL import Image
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / "public" / "logo.png"
img = Image.open(src).convert("RGBA")
pixels = img.load()
w, h = img.size

for y in range(h):
    for x in range(w):
        r, g, b, a = pixels[x, y]
        if a == 0:
            continue
        if r > 230 and g > 230 and b > 230:
            pixels[x, y] = (r, g, b, 0)

bbox = img.getbbox()
if not bbox:
    raise SystemExit("empty after transparency")

pad = 4
left, top, right, bottom = bbox
left = max(0, left - pad)
top = max(0, top - pad)
right = min(w, right + pad)
bottom = min(h, bottom + pad)
cropped = img.crop((left, top, right, bottom))

master = cropped
if master.size[0] < 1800:
    master = cropped.resize(
        (cropped.size[0] * 3, cropped.size[1] * 3), Image.Resampling.LANCZOS
    )
master.save(src, "PNG", optimize=True)

# Light version for dark sidebar: keep alpha, paint ink as warm off-white
light = master.copy()
lp = light.load()
lw, lh = light.size
for y in range(lh):
    for x in range(lw):
        r, g, b, a = lp[x, y]
        if a == 0:
            continue
        # Treat any non-transparent pixel as brand ink; remap to cream
        # Preserve edge softness via original alpha only
        lp[x, y] = (248, 244, 237, a)

light_path = root / "public" / "logo-light.png"
light.save(light_path, "PNG", optimize=True)
print(f"master={src.name} {master.size} light={light_path.name} {light.size}")
