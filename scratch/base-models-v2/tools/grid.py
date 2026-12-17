import sys
from PIL import Image, ImageDraw
d, out, names, cams = sys.argv[1], sys.argv[2], sys.argv[3].split(','), sys.argv[4].split(',')
box = tuple(int(x) for x in (sys.argv[5] if len(sys.argv) > 5 else '480,130,1240,880').split(','))
sc = float(sys.argv[6]) if len(sys.argv) > 6 else 0.5
w, h = int((box[2]-box[0])*sc), int((box[3]-box[1])*sc)
im = Image.new('RGB', (w*len(names), h*len(cams)+20*len(cams)), 'white'); dr = ImageDraw.Draw(im)
for i, n in enumerate(names):
  for j, c in enumerate(cams):
    try: a = Image.open(f'{d}/{n}_{c}.png').crop(box).resize((w, h))
    except Exception as e: continue
    im.paste(a, (i*w, j*(h+20)+20)); dr.text((i*w+4, j*(h+20)+4), f'{n} {c}', fill='black')
im.save(out)
