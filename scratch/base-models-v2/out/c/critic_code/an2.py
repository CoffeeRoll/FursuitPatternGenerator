import json
n=json.load(open('cc_new.json')); b=json.load(open('cc_base.json'))
S=n['sliders']
for base,rows in S.items():
    print('==',base)
    for key,row in rows.items():
        if key=='noseTilt':
            print('  tilt  v:move/used  '+'  '.join('%g:%.1f/%.1f'%(r['v'],r['move'],r['tilt']) for r in row))
        elif key=='noseProtrusion':
            print('  prot  v:move/D/cap/lead  '+'  '.join('%g:%.1f/%.1f/%.1f/%.1f'%(r['v'],r['move'],r['D'],r['cap'],r['lead']) for r in row))
        elif key=='chinRecede':
            print('  chin  v:move/rake  '+'  '.join('%g:%.1f/%.2f'%(r['v'],r['move'],r['rake']) for r in row))
        else:
            print('  puff  v:move  '+'  '.join('%g:%.2f'%(r['v'],r['move']) for r in row))
print('== timing (ms, best of n)  new | base')
for k in n['timing']:
    a=n['timing'][k]; c=b['timing'][k]
    print(' ',k)
    for f in ['full','fromTables','regions','mesh','lipGrid']:
        print('    %-11s %7.1f | %7.1f   x%.2f'%(f,a[f],c[f],a[f]/c[f]))
    print('    pure(max mm between fresh and from-tables) %.2g  lipLineSame %s | base %.2g' % (a['pure'],a['lipLineSame'],c['pure']))
    print('    underNose1600 %.1f ms (hits %d)  point+normal1600 %.1f ms' % (a['underNose1600'],a['underNoseHits'],a['pointNormal1600']))
