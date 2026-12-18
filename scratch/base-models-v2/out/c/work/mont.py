#!/usr/bin/env python3
"""mont.py out.png cell cols file... : tile images (each resized to cell x cell), labelled with the file name."""
import sys, os
from PIL import Image, ImageDraw
out, cell, cols = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); files = sys.argv[4:]
rows = (len(files) + cols - 1) // cols; lab = 14
im = Image.new('RGB', (cell * cols, (cell + lab) * rows), 'white'); dr = ImageDraw.Draw(im)
for i, f in enumerate(files):
    r, c = divmod(i, cols)
    if os.path.exists(f):
        im.paste(Image.open(f).convert('RGB').resize((cell, cell), Image.LANCZOS), (c * cell, r * (cell + lab) + lab))
    dr.text((c * cell + 3, r * (cell + lab) + 1), os.path.basename(f)[:-4] + ' ' + os.path.basename(os.path.dirname(os.path.dirname(f)))[:12], fill='black')
im.save(out); print(out)
