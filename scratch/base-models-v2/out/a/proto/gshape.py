import math, sys
from PIL import Image, ImageDraw
def make(s, p=4, Wt=1.0, Ht=1.6, wExp=1, bow=0.0):
    w = 1 - (1 - s) ** wExp
    ln = math.hypot(Wt, Ht); rho = Wt * Ht / (Wt + ln); cy = Ht - rho
    pos = lambda v: v if v > 0 else 0
    def gT(a, b):
        lt = b / rho
        lr = (Ht * a - Wt * (b + cy)) / (ln * rho) + 1
        ll = (-Ht * a - Wt * (b + cy)) / (ln * rho) + 1
        return (pos(lt) ** p + pos(lr) ** p + pos(ll) ** p) ** (1 / p)
    gE = lambda a, b: math.hypot(a, b)
    g0 = lambda a, b: (1 - w) * gE(a, b) + w * gT(a, b)
    pts = []
    for i in range(720):
        t = 2 * math.pi * i / 720
        ux, uy = math.sin(t), math.cos(t)
        g = g0(ux, uy)
        pts.append((ux / g, uy / g))
    return pts
def norm(pts):
    xs = [q[0] for q in pts]; ys = [q[1] for q in pts]
    ax = max(abs(x) for x in xs); b0, b1 = min(ys), max(ys)
    return [(x / ax, (2 * (y - b0) / (b1 - b0) - 1)) for x, y in pts], (0 - b0) / (b1 - b0)
cfgs = [dict(p=3, Ht=1.6), dict(p=4, Ht=1.6), dict(p=4, Ht=1.2), dict(p=3, Ht=1.2), dict(p=5, Ht=2.0), dict(p=2.5, Ht=1.6)]
ss = [0, 0.3, 0.5, 0.7, 1]
C = 150
im = Image.new('RGB', (C * len(ss), C * len(cfgs)), 'white'); d = ImageDraw.Draw(im)
for r, cfg in enumerate(cfgs):
    for c, s in enumerate(ss):
        pts, cen = norm(make(s, **cfg))
        W, H = 58, 40   # drawn at the default nose aspect 58 x 38
        poly = [(c * C + C / 2 + x * W, r * C + C / 2 - y * H) for x, y in pts]
        d.polygon(poly, fill=(160, 100, 110), outline=(40, 30, 35))
        d.text((c * C + 4, r * C + 2), f"p{cfg['p']} Ht{cfg['Ht']} s{s}", fill='black')
        cyp = r * C + C / 2 - (2 * cen - 1) * H
        d.ellipse((c * C + C / 2 - 2, cyp - 2, c * C + C / 2 + 2, cyp + 2), fill='white')
im.save('gshape.png')
