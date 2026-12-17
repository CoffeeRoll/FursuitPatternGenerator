import math, sys
from PIL import Image, ImageDraw
H=1.6; LEN=math.hypot(1,H); RHO=H/(1+LEN); CY=H-RHO
def gauge(a,b,tri,p=4.0,blunt=None):
    e=math.hypot(a,b)
    if tri<=0: return e
    k=1/(LEN*RHO)
    mid=1-(b+CY)*k
    top=b/RHO
    right=mid+H*a*k
    left=mid-H*a*k
    q=0
    for v in (top,right,left):
        if v>0: q+=v**p
    if blunt is not None:
        # a fourth side below: horizontal line at distance blunt*(apex distance) below the centre
        apex=CY  # incentre to apex distance along -b ... apex at b=-(H-RHO)=-CY
        bot=-b/(blunt*apex)
        if bot>0: q+=bot**p
    return (1-tri)*e+tri*q**(1/p)
def outline(tri,p=4.0,blunt=None,n=720):
    pts=[]
    for i in range(n+1):
        phi=math.pi*i/n
        g=gauge(math.sin(phi),math.cos(phi),tri,p,blunt)
        pts.append((math.sin(phi)/g,math.cos(phi)/g))
    return pts
def triang(pts):
    b0=min(p[1] for p in pts); b1=max(p[1] for p in pts)
    def width(frac):
        y=b0+(b1-b0)*frac
        best=0
        for i in range(len(pts)-1):
            (x0,y0),(x1,y1)=pts[i],pts[i+1]
            if (y0-y)*(y1-y)<=0 and y0!=y1:
                t=(y-y0)/(y1-y0); best=max(best,x0+(x1-x0)*t)
        return best
    return 1-width(0.25)/width(0.75), (max(p[0] for p in pts)*2)/(b1-b0)
def draw(cases,fn,W=58,Hh=38):
    cell=260
    im=Image.new('RGB',(cell*len(cases),cell+20),'white'); d=ImageDraw.Draw(im)
    for ci,(label,pts) in enumerate(cases):
        b0=min(p[1] for p in pts); b1=max(p[1] for p in pts); aM=max(p[0] for p in pts)
        sx=W/2/aM; sy=Hh/(b1-b0)
        sc=3.6
        poly=[(cell*ci+cell/2+p[0]*sx*sc, 20+cell/2-(p[1]-(b0+b1)/2)*sy*sc) for p in pts]
        poly+= [(cell*ci+cell/2-p[0]*sx*sc, 20+cell/2-(p[1]-(b0+b1)/2)*sy*sc) for p in reversed(pts)]
        d.polygon(poly,fill=(190,110,120),outline=(60,20,30))
        t,asp=triang(pts)
        d.text((cell*ci+4,2),f"{label} tri={t:.2f}",fill='black')
    im.save(fn)
if __name__=='__main__':
    cases=[]
    for ns in (0,0.3,0.5,0.6,0.75,0.85,1.0):
        tri=1-(1-ns)**1.3
        cases.append((f"ns{ns} p4",outline(tri)))
    draw(cases,'gauge_cur.png')
    cases=[]
    for ns in (0.3,0.5,0.6,0.75,0.85,1.0):
        tri=1-(1-ns)**1.3
        cases.append((f"ns{ns} p3",outline(tri,3.0)))
    draw(cases,'gauge_p3.png')
    cases=[]
    for ns in (0.3,0.5,0.6,0.75,0.85,1.0):
        tri=1-(1-ns)**1.3
        cases.append((f"ns{ns} blunt.8",outline(tri,4.0,0.8)))
    draw(cases,'gauge_blunt.png')
    cases=[]
    for ns in (0.3,0.5,0.6,0.75,0.85,1.0):
        tri=1-(1-ns)**1.3
        cases.append((f"ns{ns} blunt.7p3",outline(tri,3.0,0.7)))
    draw(cases,'gauge_blunt2.png')
