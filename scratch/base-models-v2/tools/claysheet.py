#!/usr/bin/env python3
"""Contact sheets from a clay render directory (see _clay.test.ts).
usage: claysheet.py <dir> [--rows N] [--cell PX] [--title TEXT]
Writes <dir>/sheet_<k>.png (rows = presets, columns = views) and prints the metrics table."""
import json, sys, os
from PIL import Image, ImageDraw
d = sys.argv[1]
rows_per = 6; cell = 300; title = ''; table = False
a = sys.argv[2:]
while a:
    k = a.pop(0)
    if k == '--rows': rows_per = int(a.pop(0))
    elif k == '--cell': cell = int(a.pop(0))
    elif k == '--title': title = a.pop(0)
    elif k == '--table': table = True
man = json.load(open(os.path.join(d, 'manifest.json')))
views = man['views']
keys = []
for it in man['items']:
    k = (it['style'], it['id'])
    if k not in keys: keys.append(k)
lab = 16
out = []
for s in range(0, len(keys), rows_per):
    part = keys[s:s + rows_per]
    im = Image.new('RGB', (cell * len(views), (cell + lab) * len(part)), 'white'); dr = ImageDraw.Draw(im)
    for r, (st, pid) in enumerate(part):
        for c, v in enumerate(views):
            fn = os.path.join(d, f'{st}_{pid}_{v}.png')
            if not os.path.exists(fn): continue
            t = Image.open(fn).resize((cell, cell), Image.LANCZOS)
            im.paste(t, (c * cell, r * (cell + lab) + lab))
            dr.text((c * cell + 4, r * (cell + lab) + 2), f'{title} {st} {pid} · {v} ({man["mesh"]} mesh, {man["mode"]})'.strip(), fill='black')
    fn = os.path.join(d, f'sheet_{s // rows_per + 1}.png'); im.save(fn); out.append(fn)
print('\n'.join(out))
mp = os.path.join(d, 'metrics.json')
if table and os.path.exists(mp):
    m = json.load(open(mp))
    print('\n%-18s %6s %6s %6s %6s %7s %7s %9s %6s %22s %18s' % ('preset', 'ms', 'tilt°', 'topFr', 'tri', 'noseW', 'noseH', 'frontNose', 'lead', 'lip dihedral p90/p99/max', 'off-line p99/max'))
    for k, v in m.items():
        L = v['lipDihedralDeg']; O = v['lipDihedralOffLineDeg']
        print('%-18s %6d %6.1f %6.2f %6.2f %7.1f %7.1f %9s %6.1f %8.1f/%5.1f/%5.1f %10.1f/%5.1f' % (k, v['buildMs'], v['noseTiltDeg'], v['noseTopAreaFrac'], v['noseTriangularity'], v['noseWidthSeen'], v['noseHeightSeen'], v['frontmostIsNose'], v.get('noseLeadMm', float('nan')), L['p90'], L['p99'], L['max'], O['p99'], O['max']))
