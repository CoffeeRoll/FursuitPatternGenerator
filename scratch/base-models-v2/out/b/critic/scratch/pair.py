#!/usr/bin/env python3
# pair.py out.png A1 B1 [A2 B2 ...] : rows of image pairs (left, right), with labels; optional --w N columns, --cell px
import sys
from PIL import Image, ImageDraw
args = sys.argv[1:]
out = args[0]; rest = args[1:]
cols = 2; cell = 520
while rest and rest[0].startswith('--'):
    k = rest.pop(0)
    if k == '--w': cols = int(rest.pop(0))
    elif k == '--cell': cell = int(rest.pop(0))
ims = []
for p in rest:
    lab = None
    if '=' in p and not p.startswith('/'):
        lab, p = p.split('=', 1)
    im = Image.open(p).convert('RGB')
    if im.size != (cell, cell):
        im = im.resize((cell, int(im.size[1] * cell / im.size[0])), Image.LANCZOS)
    ims.append((lab or '/'.join(p.split('/')[-3:]), im))
rows = (len(ims) + cols - 1) // cols
h = max(im.size[1] for _, im in ims)
sheet = Image.new('RGB', (cols * cell, rows * (h + 14)), 'white')
d = ImageDraw.Draw(sheet)
for i, (lab, im) in enumerate(ims):
    x = (i % cols) * cell; y = (i // cols) * (h + 14)
    d.text((x + 3, y + 1), lab, fill='black')
    sheet.paste(im, (x, y + 14))
sheet.save(out)
print(out, sheet.size)
