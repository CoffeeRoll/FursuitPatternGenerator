"""patdiff.py base.json new.json  -> prints what changed in the patterns (pieces, warnings, stretch)."""
import json, sys
a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
bad = 0
for k in b:
    A = a.get(k); B = b[k]
    if A is None: print(f'{k}: (no baseline)'); continue
    lines = []
    if 'error' in B:
        lines.append(f'  ERROR building the pattern: {B["error"]}'); bad += 1
    elif 'error' in A:
        lines.append('  (baseline failed, new works)')
    else:
        if A['pieces'] != B['pieces']: lines.append(f'  pieces {A["pieces"]} -> {B["pieces"]}')
        wa, wb = set(A['warnings']), set(B['warnings'])
        for w in sorted(wb - wa): lines.append(f'  + warning: {w}'); bad += 1
        for w in sorted(wa - wb): lines.append(f'  - warning gone: {w}')
        for g in sorted(set(A['worstStretch']) | set(B['worstStretch'])):
            x, y = A['worstStretch'].get(g, 0), B['worstStretch'].get(g, 0)
            if abs(x - y) >= 0.01: lines.append(f'  worst stretch [{g}] {x:.3f} -> {y:.3f}' + ('  (worse)' if y > x + 0.02 else ''))
        na = {p['name']: p for p in A['list']}; nb = {p['name']: p for p in B['list']}
        for n in sorted(set(nb) - set(na)): lines.append(f'  + piece: {n} (area {nb[n]["area"]}, max stretch {nb[n]["max"]})')
        for n in sorted(set(na) - set(nb)): lines.append(f'  - piece: {n}')
        for n in sorted(set(na) & set(nb)):
            if nb[n]['max'] > na[n]['max'] + 0.03: lines.append(f'  {n}: max stretch {na[n]["max"]:.3f} -> {nb[n]["max"]:.3f}')
    if lines: print(k); print('\n'.join(lines))
print(f'\n{bad} new warnings/errors')
