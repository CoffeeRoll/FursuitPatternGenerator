import json, math, sys
from PIL import Image, ImageDraw
from gauge import metric
D=json.load(open('cg.json'))
H=1.6; LEN=math.hypot(1,H); RHO=H/(1+LEN); CY=H-RHO
def g_tri(a,b,p=4.0,ptop=None):
    k=1/(LEN*RHO)
    mid=1-(b+CY)*k
    top=b/RHO
    right=mid+H*a*k
    left=mid-H*a*k
    q=0
    for v in (top,right,left):
        if v>0: q+=v**p
    return q**(1/p)
def mk(tri,p=4.0):
    return lambda a,b: (1-tri)*math.hypot(a,b)+tri*g_tri(abs(a),b,p)
def unit_outline(g,n=360):
    pts=[]
    for i in range(n+1):
        phi=math.pi*i/n
        a=math.sin(phi); b=math.cos(phi)
        v=g(a,b)
        pts.append((a/v,b/v))
    return pts
def cval(e,a,b):
    # bilinear in grid
    NA=e['NA']; NB=e['NB']
    fa=min(max(a/e['a1']*NA,0),NA-1e-9); fb=min(max((b-e['b0'])/(e['b1']-e['b0'])*NB,0),NB-1e-9)
    i=int(fa); j=int(fb); ta=fa-i; tb=fb-j
    G=e['grid']
    v=[G[j][i],G[j][i+1],G[j+1][i],G[j+1][i+1]]
    if any(x is None for x in v): return None
    return (v[0]*(1-ta)+v[1]*ta)*(1-tb)+(v[2]*(1-ta)+v[3]*ta)*tb
def views(e,g):
    N=e['nose']; tau=math.atan2(N['ny'],N['nz'])
    u=unit_outline(g)
    aU=max(q[0] for q in u); b0U=min(q[1] for q in u); b1U=max(q[1] for q in u)
    # same extents as the model's outline: half width halfW, b from bLo to bHi
    ka=aU/N['halfW']; kb=(b1U-b0U)/(N['bHi']-N['bLo']); bc=N['bHi']-b1U/kb
    fr=[(ua/ka,bc+ub/kb) for ua,ub in u]
    front=[]; top=[]
    for a,b in fr:
        c=cval(e,a,b)
        if c is None: c=-30
        front.append((a,b*math.cos(tau)+c*math.sin(tau)))
        top.append((a,-(-b*math.sin(tau)+c*math.cos(tau))))
    return fr,front,top
def draw(cands,names,out,C=230):
    img=Image.new('RGB',(C*3*len(cands),C*len(names)+14),'white'); dr=ImageDraw.Draw(img)
    for r,nm in enumerate(names):
        e=D[nm]; N=e['nose']
        s=(C*0.42)/max(N['halfW'],N['halfH'])
        for ci,(label,g) in enumerate(cands):
            fr,front,top=views(e,g)
            for vi,(pts,col) in enumerate(((front,(180,40,80)),(fr,(40,80,180)),(top,(40,140,60)))):
                ys=[q[1] for q in pts]; ym=(max(ys)+min(ys))/2
                cx=(ci*3+vi)*C+C/2; cy=r*C+C/2+14
                P=[(cx+s*x,cy-s*(y-ym)) for x,y in pts]+[(cx-s*x,cy-s*(y-ym)) for x,y in reversed(pts)]
                dr.line(P+[P[0]],fill=col,width=2)
            m=metric(fr); mf=metric(front)
            dr.text((ci*3*C+4,r*C+16),'%s %s: tri n %.2f front %.2f'%(nm,label,m[0],mf[0]),fill='black')
    img.save(out); print(out)
if __name__=='__main__':
    names=['toony:wolf','toony:ferret','toony:base','toony:cat','realistic:wolf','toony:bear']
    def shape_of(nm): return D[nm]['shape']
    cands=[]
    for label,p in (('p4',4.0),('p3',3.0)):
        cands.append((label,None,p))
    # per-base gauge needs the base's own tri weight: build per row
    img=None
    C=230
    rows=[]
    import functools
    out=sys.argv[1] if len(sys.argv)>1 else 'ex0.png'
    img=Image.new('RGB',(C*3*len(cands),C*len(names)+14),'white'); dr=ImageDraw.Draw(img)
    for r,nm in enumerate(names):
        e=D[nm]; N=e['nose']; s=(C*0.42)/max(N['halfW'],N['halfH'])
        tri=N['tri']
        for ci,(label,_,p) in enumerate(cands):
            g=mk(tri,p)
            fr,front,top=views(e,g)
            for vi,(pts,col) in enumerate(((front,(180,40,80)),(fr,(40,80,180)),(top,(40,140,60)))):
                ys=[q[1] for q in pts]; ym=(max(ys)+min(ys))/2
                cx=(ci*3+vi)*C+C/2; cy=r*C+C/2+14
                P=[(cx+s*x,cy-s*(y-ym)) for x,y in pts]+[(cx-s*x,cy-s*(y-ym)) for x,y in reversed(pts)]
                dr.line(P+[P[0]],fill=col,width=2)
            m=metric(fr); mf=metric(front)
            dr.text((ci*3*C+4,r*C+16),'%s %s w%.2f: tri n %.2f front %.2f'%(nm,label,tri,m[0],mf[0]),fill='black')
    img.save(out); print(out)
