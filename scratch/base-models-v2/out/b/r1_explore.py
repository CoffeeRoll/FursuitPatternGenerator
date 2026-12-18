import math, sys, json
def make(CAP, BOW, EXPO, P, shape, crisp0=0.6):
    share = 1 - (1 - shape) ** EXPO
    crisp = min(1, max(0, (shape - crisp0) / (1 - crisp0)))
    bow = BOW * (1 - crisp * crisp * (3 - 2 * crisp)) / (1 + (1 + CAP) ** 2)
    k = 1 + CAP
    def g(X, Y):
        rnd = math.hypot(X, Y)
        if share <= 0: return rnd
        s2 = X + k * Y; s3 = k * Y - X
        e2 = max(0, k * X - Y + bow * s2 * s2)
        e3 = max(0, -k * X - Y + bow * s3 * s3)
        m = (Y - CAP) / (1 - CAP) if Y > CAP else 0
        a = math.sqrt(X * X + m * m)
        tri = (a ** P + e2 ** P + e3 ** P) ** (1 / P)
        return (1 - share) * rnd + share * tri
    N = 96; raw = []
    for i in range(N + 1):
        an = -math.pi / 2 + math.pi * i / N
        dx, dy = math.cos(an), math.sin(an)
        lo, hi = 0, 4
        for _ in range(40):
            mid = (lo + hi) / 2
            if g(mid * dx, mid * dy) < 1: lo = mid
            else: hi = mid
        raw.append((0 if i in (0, N) else lo * dx, lo * dy))
    xm = max(q[0] for q in raw); y0 = raw[0][1]; y1 = raw[-1][1]
    ym = (y0 + y1) / 2; yh = (y1 - y0) / 2
    return [(q[0] / xm, (q[1] - ym) / yh) for q in raw]
def tri(o):
    def w(y):
        best = 0
        for a, b in zip(o, o[1:]):
            if (a[1] - y) * (b[1] - y) > 0 or a[1] == b[1]: continue
            best = max(best, abs(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])))
        return best
    return 1 - w(-0.5) / w(0.5)
def widest(o):
    return max(o, key=lambda q: q[0])[1]
if __name__ == '__main__':
    shapes = [0.2, 0.3, 0.6, 0.725, 0.85, 1]
    print('CAP  BOW  EXPO P   | tri at', shapes, '| widestY at .6')
    for CAP in (0.35, 0.45):
        for BOW in (0.3, 0.2, 0.1):
            for EXPO in (1.6, 2.2):
                for P in (6, 8):
                    row = [tri(make(CAP, BOW, EXPO, P, s)) for s in shapes]
                    print(f'{CAP:4} {BOW:4} {EXPO:4} {P:2}  | ' + ' '.join(f'{t:.3f}' for t in row) + f' | {widest(make(CAP, BOW, EXPO, P, 0.6)):.2f}')
