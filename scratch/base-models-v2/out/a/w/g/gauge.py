import math, sys
from PIL import Image, ImageDraw
H=1.6; LEN=math.hypot(1,H); RHO=H/(1+LEN); CY=H-RHO
def gauge(a,b,tri,p=4.0,side_bow=0.0):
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
    return (1-tri)*e+tri*q**(1/p)
def outline(tri,p=4.0,n=720):
    pts=[]
    for i in range(n+1):
        phi=math.pi*i/n   # 0 = up
        a=math.sin(phi); b=math.cos(phi)
        g=gauge(a,b,tri,p)
        pts.append((a/g,b/g))
    return pts
def metric(pts):
    ys=[q[1] for q in pts]; y0=min(ys); y1=max(ys); w=max(q[0] for q in pts)
    def wat(y):
        best=0
        for i in range(len(pts)-1):
            a=pts[i]; b=pts[i+1]
            if (a[1]-y)*(b[1]-y)>0 or a[1]==b[1]: continue
            x=a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0])
            best=max(best,abs(x))
        return 2*best
    lo=wat(y0+0.25*(y1-y0)); hi=wat(y0+0.75*(y1-y0))
    return 1-lo/hi, w, y1-y0
if __name__=='__main__':
    for p in (4.0,3.0,2.5):
        print('p',p)
        for s in (0,0.3,0.48,0.56,0.64,0.72,0.76,0.8,0.9,0.95,1.0):
            tri=1-(1-s)**1.3
            m=metric(outline(tri,p))
            print('  shape %.2f tri-weight %.2f  triangularity %.2f  aspect %.2f'%(s,tri,m[0],2*m[1]/m[2]))
