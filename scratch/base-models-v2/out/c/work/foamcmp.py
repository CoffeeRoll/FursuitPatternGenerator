import json, sys
# foamcmp.py before.jsonl after.jsonl : per base / quality / split the worst foam piece before -> after, warnings, pieces worse by > 0.03
def load(p):
    d = {}
    for l in open(p):
        r = json.loads(l); d[(r['base'], r['quality'], r['autoSplit'])] = r
    return d
a, b = load(sys.argv[1]), load(sys.argv[2])
worse = 0; warnA = 0; warnB = 0; tA = 0; tB = 0; nA = 0; nB = 0
for k in b:
    ra, rb = a.get(k), b[k]
    if 'error' in rb or ra is None or 'error' in ra:
        print(k, 'ERROR', (ra or {}).get('error'), rb.get('error')); continue
    warnA += len(ra['warnings']); warnB += len(rb['warnings']); tA += ra['ms']; tB += rb['ms']; nA += len(ra['pieces']); nB += len(rb['pieces'])
    flag = ''
    if rb['worst'] > ra['worst'] + 0.03: flag = '  << WORSE'; worse += 1
    if rb['warnings'] or ra['warnings'] or flag or abs(rb['worst'] - ra['worst']) > 0.02 or len(ra['pieces']) != len(rb['pieces']):
        wp = max(rb['pieces'], key=lambda x: x[1])
        print(f"{k[0]:18s} {k[1]:6s} split {k[2]:<4} worst {ra['worst']:.3f} -> {rb['worst']:.3f} ({wp[0]}) pieces {len(ra['pieces'])} -> {len(rb['pieces'])} warn {len(ra['warnings'])} -> {len(rb['warnings'])}{flag}")
print(f"TOTAL builds {len(b)}: foam warnings {warnA} -> {warnB}; foam pieces {nA} -> {nB}; worse by >0.03: {worse}; time {tA/1000:.1f}s -> {tB/1000:.1f}s; max worst {max(r['worst'] for r in a.values() if 'worst' in r):.3f} -> {max(r['worst'] for r in b.values() if 'worst' in r):.3f}")
