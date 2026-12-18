import sys
from PIL import Image, ImageDraw
O = sys.argv[1]
def sheet(out, rows, cw, ch):
    W = cw * max(len(r) for r in rows); H = (ch + 14) * len(rows)
    im = Image.new('RGB', (W, H), 'white'); dr = ImageDraw.Draw(im)
    for j, r in enumerate(rows):
        for i, cell in enumerate(r):
            p, t = cell
            try:
                a = Image.open(p).convert('RGB').resize((cw, ch), Image.LANCZOS)
                im.paste(a, (i * cw, j * (ch + 14) + 14))
            except Exception as e:
                t = t + ' MISSING'
            dr.text((i * cw + 3, j * (ch + 14) + 2), t, fill='black')
    im.save(out); print(out)
R = O + '/r'
def c(d, base, view, label=None): return (f'{R}/{d}/{base.replace(":", "_")}_{view}.png', label or f'{base} {d} {view}')
sheet(O + '/sheet_follow.png', [
  [c('d520', 'realistic:bear', 'front'), c('d520', 'realistic:bear', 'q34'), c('d520', 'realistic:otter', 'front'), c('d520', 'realistic:otter', 'q34'), c('d520', 'realistic:rabbit', 'front')],
  [c('d520', 'toony:cat', 'front'), c('d520', 'toony:cat', 'q34'), c('catH60', 'toony:cat', 'front', 'toony:cat noseHeight=60 front'), c('catH60', 'toony:cat', 'q34', 'toony:cat noseHeight=60 q34'), c('d520', 'realistic:rabbit', 'q34')],
  [c('noseFine', 'toony:wolf', 'nose', 'toony:wolf nose view, true surface'), c('noseApp', 'toony:wolf', 'nose', 'toony:wolf nose view, app mesh'), c('noseFine', 'realistic:bear', 'nose', 'realistic:bear nose view, true surface'), c('noseApp', 'realistic:bear', 'nose', 'realistic:bear nose view, app mesh'), c('t0p0', 'toony:ferret', 'q34', 'toony:ferret tilt 0 prot 0 q34')],
], 300, 300)
