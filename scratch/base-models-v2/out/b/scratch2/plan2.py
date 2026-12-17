import math, sys
def raw(share, X, Y, ARCH, BOW):
    rnd = math.hypot(X, Y)
    if share <= 0: return rnd
    e1 = max(0, Y + ARCH * X * X)
    t2 = (X + 2 * Y); t3 = (-X + 2 * Y)
    e2 = max(0, 2 * X - Y + BOW * t2 * t2 / 5)
    e3 = max(0, -2 * X - Y + BOW * t3 * t3 / 5)
    tri = (e1 ** 6 + e2 ** 6 + e3 ** 6) ** (1 / 6)
    return (1 - share) * rnd + share * tri
def outline(share, ARCH, BOW, N=192):
    pts = []
    for i in range(N + 1):
        a = -math.pi / 2 + math.pi * i / N
        dx, dy = math.cos(a), math.sin(a)
        lo, hi = 0, 4
        for k in range(40):
            mid = (lo + hi) / 2
            if raw(share, mid * dx, mid * dy, ARCH, BOW) < 1: lo = mid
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
def tri(o): return 1 - width_at(o, -0.5) / width_at(o, 0.5)
def ywide(o): return max(o, key=lambda p: p[0])[1]
def sm(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
if __name__ == '__main__':
    share_of = lambda s: 1 - (1 - s) ** 1.6
    for A0, A1, B0, B1, lo in [(.3, .2, .38, .05, .55), (.3, .2, .45, .05, .5), (.35, .2, .45, .0, .5), (.3, .15, .4, .0, .6)]:
        row = []
        for s in (0, 0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1):
            k = sm(lo, 1, s)
            o = outline(share_of(s), A0 + (A1 - A0) * k, B0 + (B1 - B0) * k)
            row.append('%.2f' % tri(o))
        print(A0, A1, B0, B1, lo, ':', ' '.join(row))
