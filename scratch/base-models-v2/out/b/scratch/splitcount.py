import json, sys, re
b = json.load(open('/tmp/claude-0/s/720324897355/scratchpad/v2/base/patstat.json'))
n = json.load(open(sys.argv[1]))
suf = re.compile(r'( · (upper|lower|front|back))+$')
def count(rec, group):
    # pieces produced by auto-splitting, and the number of originals they came from
    names = [p['name'] for p in rec['list'] if p['group'] == group]
    parts = [x for x in names if suf.search(x)]
    roots = set(suf.sub('', x) for x in parts)
    return len(parts), len(roots)
tot = {'fur': [0, 0], 'foam': [0, 0]}
worse = []
for k in n:
    if k not in b: continue
    row = [k.ljust(22)]
    for g in ('fur', 'foam'):
        pb, rb = count(b[k], g)
        pn, rn = count(n[k], g)
        tot[g][0] += pb; tot[g][1] += pn
        row.append('%s parts %d -> %d (from %d -> %d)' % (g, pb, pn, rb, rn))
        if pn > pb: worse.append((k, g, pb, pn))
    wb = b[k]['worstStretch']; wn = n[k]['worstStretch']
    row.append('worst fur %.3f -> %.3f foam %.3f -> %.3f' % (wb.get('fur', 0), wn.get('fur', 0), wb.get('foam', 0), wn.get('foam', 0)))
    print(' | '.join(row))
print('totals', tot)
print('worse:', worse)
