import json
n=json.load(open('cc_new.json')); b=json.load(open('cc_base.json'))
P=n['per']; Q=b['per']
def f(x): return 'nan' if x!=x else ('%.1f'%x)
print('base           | dzFront dzStop dzMC dyCorn | chinDy@-3 -8 -15 -25 mid | halfW d@-3 -8 -15 -25 mid | topDy@-15 -25 mid back | tiltMax used asked | rake recede | W/Hask D cap settle amp')
for k in P:
    p=P[k]; q=Q[k]
    s=p['slices']; t=q['slices']
    def d(i,j):
        a=s[i][j]; c=t[i][j]
        if a is None or c is None: return ' n/a'
        return '%+5.1f'%(a-c)
    a=p['asked']
    print('%-18s| %+5.1f %+6.1f %+5.1f %+5.1f | %s %s %s %s %s | %s %s %s %s %s | %s %s %s %s | %5.1f %5.1f %2d %s| %.2f %.2f %s| %4.1f/%4.1f of %4.1f/%4.1f D%4.1f cap%4.1f st%4.1f amp%4.1f' % (
      k, p['zFront']-q['zFront'], p['zStop']-q['zStop'], p['zMouthCorner']-q['zMouthCorner'], p['yCorner']-q['yCorner'],
      d(0,1),d(1,1),d(2,1),d(3,1),d(4,1), d(0,2),d(1,2),d(2,2),d(3,2),d(4,2), d(2,0),d(3,0),d(4,0),d(5,0),
      p['tiltMaxDeg'],p['tiltUsedDeg'],p['tiltAsked'],'CLAMP' if p['tiltUsedDeg']<p['tiltAsked']-0.05 else '     ',
      p['rake'],p['recede'],'DEADCHIN' if p['recede']<=p['rake']+1e-9 else '        ',
      2*p['noseW'],2*p['noseH'],a[0],a[1],p['noseD'],p['noseCap'],p['lipSettle'],p['lipAmp'] if p['lipAmp'] is not None else -1))
print()
print('zStop base/new, muzzle length (zTip0-zFace), zFront-zStop new:')
for k in P:
    p=P[k]; q=Q[k]
    print('  %-18s zStop %7.1f -> %7.1f  muzLen %5.1f  front-stop base %5.1f new %5.1f  zMC %6.1f -> %6.1f' % (k,q['zStop'],p['zStop'],p['zTip0']-p['zFace'],q['zFront']-q['zStop'],p['zFront']-p['zStop'],q['zMouthCorner'],p['zMouthCorner']))
