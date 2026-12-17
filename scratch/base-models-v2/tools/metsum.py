"""metsum.py new/metrics.json [base/metrics.json]  -> the shape metrics per base, next to the baseline."""
import json, sys, statistics as st
new = json.load(open(sys.argv[1]))
base = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}
def f(v, k, sub=None):
    if v is None: return float('nan')
    x = v.get(k)
    if sub is not None and isinstance(x, dict): x = x.get(sub)
    return float('nan') if x is None else float(x)
cols = [('buildMs', None, 'ms'), ('meshMs', None, 'mesh'), ('noseTiltDeg', None, 'tilt'), ('noseTopAreaFrac', None, 'topFr'), ('noseTriangularity', None, 'tri'),
        ('noseWidthSeen', None, 'noseW'), ('noseHeightSeen', None, 'noseH'), ('noseLeadMm', None, 'lead'),
        ('lipDihedralDeg', 'max', 'lipMax'), ('lipDihedralOffLineDeg', 'p99', 'offP99'), ('lipDihedralOffLineDeg', 'max', 'offMax')]
print('%-18s' % 'base' + ''.join('%14s' % c[2] for c in cols) + '  frontNose')
agg = {c[2]: ([], []) for c in cols}
for k, v in new.items():
    b = base.get(k)
    row = '%-18s' % k
    for key, sub, name in cols:
        x = f(v, key, sub); y = f(b, key, sub)
        agg[name][0].append(x); agg[name][1].append(y)
        row += '%14s' % (('%.4g' % x) + ('' if b is None or y != y else ' (%.4g)' % y))
    print(row + '  ' + str(v.get('frontmostIsNose')))
print('\n(values in brackets: baseline = the code before this work)')
print('\n%-8s %28s %28s' % ('', 'new  min / median / max', 'baseline  min / median / max'))
for key, sub, name in cols:
    a = [x for x in agg[name][0] if x == x]; b = [x for x in agg[name][1] if x == x]
    s = lambda l: '%7.4g / %7.4g / %7.4g' % (min(l), st.median(l), max(l)) if l else '-'
    print('%-8s %28s %28s' % (name, s(a), s(b)))
