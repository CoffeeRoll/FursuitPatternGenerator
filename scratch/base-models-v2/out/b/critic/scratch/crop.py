#!/usr/bin/env python3
# crop.py out.png cols scale  label=file@x0,y0,x1,y1 ...
import sys
from PIL import Image, ImageDraw
out, cols, sc = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
cells = []
for a in sys.argv[4:]:
    lab, rest = a.split('=', 1)
    f, box = rest.rsplit('@', 1)
    box = tuple(int(v) for v in box.split(','))
    im = Image.open(f).convert('RGB').crop(box)
    im = im.resize((int(im.size[0] * sc), int(im.size[1] * sc)), Image.LANCZOS)
    cells.append((lab, im))
w = max(im.size[0] for _, im in cells); h = max(im.size[1] for _, im in cells)
rows = (len(cells) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * (h + 14)), 'white'); d = ImageDraw.Draw(sheet)
for i, (lab, im) in enumerate(cells):
    x = (i % cols) * w; y = (i // cols) * (h + 14)
    d.text((x + 3, y + 1), lab, fill='black'); sheet.paste(im, (x, y + 14))
sheet.save(out); print(out, sheet.size)
