import math, sys
def raw(share, X, Y, P, ARCH, BOW):
    rnd = math.hypot(X, Y)
    if share <= 0: return rnd
    e1 = max(0, Y + ARCH * X * X)
    t2 = (X - 0.5 + 2 * Y) / 2.236
    t3 = (-X - 0.5 + 2 * Y) / 2.236
    e2 = max(0, 2 * X - Y + BOW * t2 * t2)
    e3 = max(0, -2 * X - Y + BOW * t3 * t3)
    tri = (e1 ** P + e2 ** P + e3 ** P) ** (1 / P)
    return (1 - share) * rnd + share * tri
def outline(share, P, ARCH, BOW, N=192):
    pts = []
    for i in range(N + 1):
        a = -math.pi / 2 + math.pi * i / N
        dx, dy = math.cos(a), math.sin(a)
        lo, hi = 0, 4
        for k in range(40):
            mid = (lo + hi) / 2
            if raw(share, mid * dx, mid * dy, P, ARCH, BOW) < 1: lo = mid
            else: hi = mid
        pts.append((lo * dx, lo * dy))
    xm = max(p[0] for p in pts); y0 = pts[0][1]; y1 = pts[-1][1]
    ym = (y0 + y1) / 2; yh = (y1 - y0) / 2
    return [(p[0] / xm, (p[1] - ym) / yh) for p in pts]
def width_at(o, y):
    w = 0
    for a, b in zip(o, o[1:]):
        if (a[1] - y) * (b[1] - y) > 0 or a[1] == b[1]: continue
        w = max(w, abs(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])))
    return w
def tri(o):
    return 1 - width_at(o, -0.5) / width_at(o, 0.5)
def ywide(o):
    return max(o, key=lambda p: p[0])[1]
if __name__ == '__main__':
    share_of = lambda s: 1 - (1 - s) ** 1.6
    for P, ARCH, BOW in [(6, .1, 0), (3.5, .4, 0), (4, .4, .5), (4, .4, .3), (4, .35, .25), (4, .3, .2), (5, .3, .2), (5, .25, .15), (6, .25, .1), (8, .2, .05)]:
        row = []
        for s in (0, 0.3, 0.6, 0.8, 1):
            o = outline(share_of(s), P, ARCH, BOW)
            row.append('%.2f(yw %.2f)' % (tri(o), ywide(o)))
        print('P=%g ARCH=%g BOW=%g :' % (P, ARCH, BOW), ' '.join(row))
