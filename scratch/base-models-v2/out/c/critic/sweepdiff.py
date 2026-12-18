import re, sys, collections
def load(p):
    d = {}
    for l in open(p):
        m = re.match(r'(FAIL|WARN) (\S+) (.+?): (.*)', l)
        if m and m.group(1) == 'FAIL': d[(m.group(2), m.group(3))] = m.group(4).strip()
    return d
def kind(s):
    k = []
    if 'does not fit its outline' in s: k.append('area')
    if 'crosses itself' in s: k.append('cross')
    if 'frontmost point' in s: k.append('front')
    if 'threw' in s: k.append('threw')
    if 'not finite' in s: k.append('nan')
    return '+'.join(k) or 'other'
b = load(sys.argv[1]); n = load(sys.argv[2])
print(open(sys.argv[1]).readline().strip(), '(baseline)'); print(open(sys.argv[2]).readline().strip(), '(new)')
new = sorted(set(n) - set(b)); both = sorted(set(n) & set(b)); gone = sorted(set(b) - set(n))
print(f'FAIL only in new: {len(new)}  in both: {len(both)}  only in baseline (fixed): {len(gone)}')
print('new-only by kind:', dict(collections.Counter(kind(n[k]) for k in new)))
print('in-both by kind (new reason):', dict(collections.Counter(kind(n[k]) for k in both)))
print('all new FAIL by kind:', dict(collections.Counter(kind(n[k]) for k in n)))
print('new-only by slider:', dict(collections.Counter(k[1] for k in new)))
print('new-only by base:', dict(collections.Counter(k[0] for k in new)))
for k in new: print('  NEW ', k[0], k[1], '|', kind(n[k]))
for k in both: print('  BOTH', k[0], k[1], '| new:', kind(n[k]), '| base:', kind(b[k]))
for k in gone: print('  GONE', k[0], k[1], '| base:', kind(b[k]))
