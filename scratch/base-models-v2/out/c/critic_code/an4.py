import json, statistics
d=json.load(open('cc4_new.json'))
names=['tilt','D','W','H','ey','ez','front','edgeTop','edgeSide','edgeBot','rake','settle']
# thresholds: what counts as a jump for one slider step
for base,rows in d.items():
    print('==',base)
    for key,row in rows.items():
        thr=[r for r in row if isinstance(r[1],str)]
        if thr: print('  ',key,'THROWS at',[r[0] for r in thr][:8], thr[0][1])
        ok=[r for r in row if not isinstance(r[1],str)]
        jumps=[]
        for ci,nm in enumerate(names, start=1):
            steps=[ok[i+1][ci]-ok[i][ci] for i in range(len(ok)-1)]
            if not steps: continue
            med=statistics.median([abs(s) for s in steps])
            for i,s in enumerate(steps):
                lim = 4.0 if nm=='tilt' else 2.5
                if abs(s) > max(lim, 4*med):
                    jumps.append('%s %g->%g: %s %+.1f (typical %.2f)'%(key,ok[i][0],ok[i+1][0],nm,s,med))
        # dead stretches: front/edge all unchanged over >= 4 consecutive steps
        dead=[]
        run=0; start=None
        for i in range(len(ok)-1):
            same = all(abs(ok[i+1][ci]-ok[i][ci])<0.03 for ci in (1,2,3,4,5,6,7,8,9,10))
            if same:
                if run==0: start=ok[i][0]
                run+=1
            else:
                if run>=3: dead.append('%g..%g'%(start,ok[i][0]))
                run=0
        if run>=3: dead.append('%g..%g'%(start,ok[-1][0]))
        first=ok[0]; last=ok[-1]
        print('  %-14s first %s'%(key,first)); print('  %-14s last  %s'%('',last))
        if dead: print('     DEAD (nothing of the nose changes):',dead)
        for j in jumps[:10]: print('     JUMP',j)
print('cols: v,',names)
