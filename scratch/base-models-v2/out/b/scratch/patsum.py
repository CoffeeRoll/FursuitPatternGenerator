import json, sys
# usage: patsum.py base.json new.json [more.json ...]   -> compact table of splits / warnings / worst stretch
files = sys.argv[1:]
data = [json.load(open(f)) for f in files]
keys = [k for k in data[1].keys()]
def splits(rec):
    n = 0
    for w in rec.get('warnings', []):
        if 'split into smaller' in w:
            n = int(w.split()[0])
    return n
def stretchw(rec):
    return [w.split(' needs')[0] + ' ' + w.split('up to ')[1].split(' ')[0] for w in rec.get('warnings', []) if 'needs up to' in w]
for k in keys:
    row = [k.ljust(22)]
    for d in data:
        r = d.get(k)
        if r is None:
            row.append('-'.ljust(34)); continue
        if 'error' in r:
            row.append(('ERR ' + r['error'])[:34].ljust(34)); continue
        ws = r['worstStretch']
        row.append(('p%d s%d fur %.3f foam %.3f %s' % (r['pieces'], splits(r), ws.get('fur', 0), ws.get('foam', 0), ';'.join(stretchw(r))))[:60].ljust(40))
    print(' | '.join(row))
