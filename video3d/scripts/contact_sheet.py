#!/usr/bin/env python3
"""QA contact sheet: middle frame of each sentence (sync.json) in a grid (Pillow)."""
import argparse, json, os

ap = argparse.ArgumentParser()
ap.add_argument("--project", required=True)
ap.add_argument("--fps", type=int, default=30)
a = ap.parse_args()

base = os.path.join("projects", a.project)
sync_path = os.path.join(base, "sync.json")
times = [0.5]
if os.path.exists(sync_path):
    data = json.load(open(sync_path, encoding="utf-8"))
    times = [(s["start"] + s["end"]) / 2 for s in data["sentences"]]

from PIL import Image
picked = []
for t in times[:12]:
    src = os.path.join(base, "out", "frames", f"f_{int(t * a.fps):05d}.png")
    if os.path.exists(src):
        im = Image.open(src).convert("RGB")
        im.thumbnail((320, 180))
        picked.append(im)

if not picked:
    print("no frames found - render first")
    raise SystemExit(1)

cols = 3
rows = (len(picked) + cols - 1) // cols
sheet = Image.new("RGB", (cols * 320, rows * 180), (0, 0, 0))
for i, im in enumerate(picked):
    sheet.paste(im, ((i % cols) * 320, (i // cols) * 180))
out = os.path.join(base, "out", "contact_sheet.png")
sheet.save(out)
print("contact sheet:", out)
