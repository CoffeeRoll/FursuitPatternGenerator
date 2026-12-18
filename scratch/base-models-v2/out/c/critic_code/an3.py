import json
n=json.load(open('cc2_new.json')); b=json.load(open('cc2_base.json')); c=json.load(open('cc3_new.json'))
def fmt(a,bb):
    out=[]
    for x,y in zip(a,bb):
        if x is None or y is None: out.append('  n/a')
        else: out.append('%+5.1f'%(x-y))
    return ' '.join(out)
print('new - base. prof: z of the front on the centre line at y = ycTip +10,0,-10,-20,-30,-40 | plan: z at y=ycTip-10 for x=10,20,30 | mouth corner (x, y, z) | lowest chin y | new abs prof')
for k in n['per']:
    p=n['per'][k]; q=b['per'][k]
    print('%-18s prof %s | plan %s | corner %s | chinLow %+5.1f | new prof %s  base prof %s' % (k, fmt(p['prof'],q['prof']), fmt(p['plan'],q['plan']), fmt(p['corner'],q['corner']), p['chinLow']-q['chinLow'], p['prof'], q['prof']))
print('\nchinRecede = 0: front profile relative to zTip0 at y = ycTip +10,0,-10,-20,-30,-40 (new | base)')
for k in n['chin0']:
    print('  %-18s new %s | base %s' % (k, n['chin0'][k]['prof'], b['chin0'][k]['prof']))
print('\nlip off-line angles p99/max: attempt mesh rows | same surface on even rows   ; eye rows: v of the eye, row spacing there as a multiple of even spacing')
import statistics
fp=[];ep=[];fm=[];em=[]
for k,v in c['per'].items():
    fp.append(v['fine'][0]);ep.append(v['even'][0]);fm.append(v['fine'][1]);em.append(v['even'][1])
    print('  %-18s %5.1f/%5.1f | %5.1f/%5.1f   vEye %.2f eyeRow x%.2f  vStop %.2f' % (k,v['fine'][0],v['fine'][1],v['even'][0],v['even'][1],v['vEye'],v['eyeRow'],v['vStop']))
print('  p99 min/med/max: fine %.1f/%.1f/%.1f  even %.1f/%.1f/%.1f ; max: fine %.1f/%.1f/%.1f even %.1f/%.1f/%.1f' % (min(fp),statistics.median(fp),max(fp),min(ep),statistics.median(ep),max(ep),min(fm),statistics.median(fm),max(fm),min(em),statistics.median(em),max(em)))
print('\nphiltrum / lip curve sliders: v:move/settle/ySplit/drop/arm')
for base,rows in c['sliders'].items():
    print('==',base)
    for key,row in rows.items():
        print('  %-8s '%key[:8]+'  '.join('%g:%.1f/%.1f/%.1f/%.1f/%.1f'%(r['v'],r['move'],r['settle'],r['ySplit'] if r['ySplit'] is not None else -1,r['drop'] if r['drop'] is not None else -1,r['arm'] if r['arm'] is not None else -1) for r in row))
