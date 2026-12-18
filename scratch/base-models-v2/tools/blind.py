"""blind.py key.json outdir
Package the candidates for blind judging. key.json: {"P": "/abs/source/dir", ...}; each source dir holds
clay/ curv/ puff1/ app/{col5,col1,fluf3}/ sweep/sweep.txt patstat.json (as written by eval.sh and appshots.sh).
Writes outdir/cand/<label>/... (plain copies, nothing in a path or file says where it came from),
outdir/cand/<label>/numbers.txt, outdir/numbers.txt (all candidates side by side) and outdir/sheets/ (compare.py).
"""
import json, os, re, shutil, statistics as st, subprocess, sys
key = json.load(open(sys.argv[1])); out = sys.argv[2]
T = os.path.dirname(os.path.abspath(__file__))
cand = os.path.join(out, 'cand')
if os.path.exists(cand): shutil.rmtree(cand)
def copy_pngs(src, dst, skip_sheets=True):
    if not os.path.isdir(src): return 0
    os.makedirs(dst, exist_ok=True); n = 0
    for f in sorted(os.listdir(src)):
        if not f.endswith('.png'): continue
        if skip_sheets and f.startswith('sheet_'): continue
        shutil.copyfile(os.path.join(src, f), os.path.join(dst, f)); n += 1
    return n
COLS = [('noseTiltDeg', None, 'nose tilt above straight-ahead, deg'), ('noseTopAreaFrac', None, 'share of nose area facing upward'),
        ('noseTriangularity', None, 'nose triangularity (0 ellipse, 0.67 sharp triangle)'), ('noseWidthSeen', None, 'nose width seen, mm'),
        ('noseHeightSeen', None, 'nose height seen, mm'), ('noseLeadMm', None, 'nose leads the rest of the head by, mm'),
        ('lipDihedralOffLineDeg', 'p99', 'lip zone fold angle off the lip line, p99, deg'), ('lipDihedralOffLineDeg', 'max', 'lip zone fold angle off the lip line, max, deg'),
        ('lipDihedralDeg', 'max', 'lip zone fold angle incl. the line, max, deg'), ('buildMs', None, 'head build time, ms'), ('meshMs', None, 'mesh build time, ms')]
def val(v, k, sub):
    x = v.get(k)
    if sub is not None and isinstance(x, dict): x = x.get(sub)
    return None if x is None else float(x)
summary = {}
for L, src in key.items():
    d = os.path.join(cand, L); os.makedirs(d)
    counts = {k: copy_pngs(os.path.join(src, k), os.path.join(d, k)) for k in ('clay', 'curv', 'puff1')}
    for k in ('col5', 'col1', 'fluf3', 'jaw'): counts['app/' + k] = copy_pngs(os.path.join(src, 'app', k), os.path.join(d, 'app', k))
    lines = [f'Candidate {L}', '']
    m = json.load(open(os.path.join(src, 'clay', 'metrics.json')))
    shutil.copyfile(os.path.join(src, 'clay', 'metrics.json'), os.path.join(d, 'metrics.json'))
    S = {}
    lines.append('SHAPE METRICS over the %d bases (min / median / max)' % len(m))
    for k, sub, title in COLS:
        xs = [x for x in (val(v, k, sub) for v in m.values()) if x is not None]
        S[title] = (min(xs), st.median(xs), max(xs))
        lines.append('  %-58s %8.4g / %8.4g / %8.4g' % (title, *S[title]))
    nf = sum(1 for v in m.values() if not v.get('frontmostIsNose'))
    S['bases where the frontmost point is not on the nose'] = nf
    lines.append('  bases where the frontmost point of the head is not on the nose: %d' % nf)
    lines += ['', 'PER BASE: tilt, top share, triangularity, lead mm, fold p99, fold max (off the lip line)']
    for b, v in m.items():
        lines.append('  %-18s %6.1f %6.2f %6.2f %6.1f %7.1f %7.1f' % (b, v['noseTiltDeg'], v['noseTopAreaFrac'], v['noseTriangularity'], v['noseLeadMm'], v['lipDihedralOffLineDeg']['p99'], v['lipDihedralOffLineDeg']['max']))
    sw = os.path.join(src, 'sweep', 'sweep.txt')
    if os.path.exists(sw):
        sl = open(sw).read().splitlines(); shutil.copyfile(sw, os.path.join(d, 'sweep.txt'))
        fails = [l for l in sl if l.startswith('FAIL')]; warns = [l for l in sl if l.startswith('WARN')]
        S['slider sweep'] = sl[0]
        lines += ['', 'SLIDER SWEEP (every muzzle, nose and mouth slider at its minimum and maximum, 8 bases): ' + sl[0]] + ['  ' + l for l in fails]
        kinds = {}
        for l in warns:
            for part in l.split(': ', 1)[1].split('; '):
                kind = re.sub(r'-?\d+(\.\d+)?', 'N', part); kinds[kind] = kinds.get(kind, 0) + 1
        lines += ['  warnings by kind: ' + '; '.join(f'{n} x "{k}"' for k, n in sorted(kinds.items(), key=lambda kv: -kv[1]))]
    sw = os.path.join(src, 'sweep24', 'sweep.txt')
    if os.path.exists(sw):
        sl = open(sw).read().splitlines(); shutil.copyfile(sw, os.path.join(d, 'sweep_all_bases.txt'))
        fails = [l for l in sl if l.startswith('FAIL')]
        S['slider sweep, all 24 bases'] = sl[0]
        lines += ['', 'SLIDER SWEEP ON ALL 24 BASES: ' + sl[0]] + ['  ' + l for l in fails[:40]] + (['  ... and %d more FAIL lines (sweep_all_bases.txt)' % (len(fails) - 40)] if len(fails) > 40 else [])
    ps = os.path.join(src, 'patstat.json')
    if os.path.exists(ps):
        p = json.load(open(ps)); shutil.copyfile(ps, os.path.join(d, 'patstat.json'))
        splits = 0; other = 0; errs = 0; fur = []; pieces = 0; tiny = 0
        for k, v in p.items():
            if 'error' in v: errs += 1; continue
            pieces += v['pieces']; fur.append(v['worstStretch'].get('fur', 0))
            for w in v['warnings']:
                mm = re.match(r'(\d+) high-stretch pieces? (was|were) split', w)
                if mm: splits += int(mm.group(1))
                else: other += 1
            tiny += sum(1 for q in v['list'] if q['group'] == 'fur' and q['area'] < 600)
        S['patterns'] = dict(cases=len(p), errors=errs, pieces=pieces, autoSplit=splits, otherWarnings=other, worstFur=(min(fur), st.median(fur), max(fur)), tinyFur=tiny)
        lines += ['', 'SEWING PATTERNS over %d cases (24 bases, with and without a moving jaw)' % len(p),
                  '  pattern build errors: %d' % errs, '  pieces in total: %d' % pieces,
                  '  fur pieces that had to be auto-split because they would not lie flat: %d' % splits,
                  '  other warnings: %d' % other, '  worst fur stretch per case (min / median / max): %.3f / %.3f / %.3f' % (min(fur), st.median(fur), max(fur)),
                  '  fur pieces smaller than 600 mm2 (slivers): %d' % tiny]
    lines += ['', 'files: ' + ', '.join(f'{k} {n}' for k, n in counts.items())]
    open(os.path.join(d, 'numbers.txt'), 'w').write('\n'.join(lines) + '\n')
    summary[L] = S
# all candidates side by side
labels = list(key)
rows = ['%-60s' % '' + ''.join('%26s' % L for L in labels)]
for k, sub, title in COLS:
    rows.append('%-60s' % title + ''.join('%26s' % ('%.3g / %.3g / %.3g' % summary[L][title]) for L in labels))
rows.append('%-60s' % 'bases where the frontmost point is not on the nose' + ''.join('%26s' % summary[L]['bases where the frontmost point is not on the nose'] for L in labels))
rows.append('%-60s' % 'slider sweep, 8 key bases' + ''.join('%26s' % summary[L].get('slider sweep', '-').replace(' builds:', ':') for L in labels))
rows.append('%-60s' % 'slider sweep, all 24 bases' + ''.join('%26s' % summary[L].get('slider sweep, all 24 bases', '-').replace(' builds:', ':') for L in labels))
for name, f in [('auto-split fur pieces (all 48 cases)', lambda q: q['autoSplit']), ('other pattern warnings', lambda q: q['otherWarnings']), ('pattern pieces in total', lambda q: q['pieces']),
                ('pattern build errors', lambda q: q['errors']), ('worst fur stretch (min / median / max)', lambda q: '%.3f / %.3f / %.3f' % q['worstFur']), ('fur slivers under 600 mm2', lambda q: q['tinyFur'])]:
    rows.append('%-60s' % name + ''.join('%26s' % (f(summary[L]['patterns']) if 'patterns' in summary[L] else '-') for L in labels))
open(os.path.join(out, 'numbers.txt'), 'w').write('All values: min / median / max over the 24 bases unless stated.\n\n' + '\n'.join(rows) + '\n')
cfg = {'out': os.path.join(out, 'sheets'), 'cands': {L: os.path.join(cand, L) for L in labels}, 'cell': 270}
json.dump(cfg, open(os.path.join(out, 'compare.json'), 'w'), indent=1)
subprocess.run([sys.executable, os.path.join(T, 'compare.py'), os.path.join(out, 'compare.json')], check=True)
print(open(os.path.join(out, 'numbers.txt')).read())
