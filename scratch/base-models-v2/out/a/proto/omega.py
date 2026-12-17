import math
from PIL import Image, ImageDraw
def q5(p0,v0,a0,p1,v1,a1):
    # coefficients c0..c5 of the quintic Hermite on [0,1]
    c0=p0; c1=v0; c2=a0/2
    c3=-10*p0-6*v0-1.5*a0+0.5*a1-4*v1+10*p1
    c4=15*p0+8*v0+1.5*a0-a1+7*v1-15*p1
    c5=-6*p0-3*v0-0.5*a0+0.5*a1-3*v1+6*p1
    return (c0,c1,c2,c3,c4,c5)
def ev(c,t): return c[0]+t*(c[1]+t*(c[2]+t*(c[3]+t*(c[4]+t*c[5]))))
def make(D,xLobe,xJoin,k0=2.0,cc=2.5,rf=0.2):
    rnd=max(1.0,rf*xLobe)
    sL=math.hypot(xLobe,rnd)-rnd; sJ=math.hypot(xJoin,rnd)-rnd
    A=q5(0.3*D,-k0*D,0,-0.7*D,0,cc*D)
    r=(sJ-sL)/sL
    B=q5(-0.7*D,0,cc*D*r*r,0,0,0)
    def f(x):
        s=math.hypot(x,rnd)-rnd
        if s>=sJ: return 0.0
        if s<=sL: return ev(A,s/sL)
        return ev(B,(s-sL)/(sJ-sL))
    return f
def old(D,xLobe,xJoin):
    def f(x):
        ySplit=0.3*D
        if x<=xLobe: return ySplit-D*math.sin(math.pi/2*x/xLobe)**0.6
        return ySplit-D+0.7*D*(1-math.cos(math.pi/2*(min(x,xJoin)-xLobe)/max(1e-6,xJoin-xLobe)))
    return f
cases=[(8,10,30),(8,16.5,30),(8,5,12),(3,10,30),(15,12,36),(30,8,20),(8,3,6),(8,18,65)]
variants=[dict(k0=2.0,cc=2.5),dict(k0=2.4,cc=3.5),dict(k0=1.7,cc=2.0),dict(k0=2.2,cc=5)]
C=260; S=4.0
im=Image.new('RGB',(C*len(cases),C*(len(variants)+1)),'white'); d=ImageDraw.Draw(im)
for ci,(D,xl,xj) in enumerate(cases):
    for vi in range(len(variants)+1):
        f=old(D,xl,xj) if vi==0 else make(D,xl,xj,**variants[vi-1])
        ox=ci*C+C/2; oy=vi*C+C/2-10
        sc=min(S,(C/2-8)/(xj*1.15), (C/2-20)/max(1,D))
        pts=[]
        n=400
        mono=True; prev=None
        for i in range(-n,n+1):
            x=1.15*xj*i/n
            y=f(abs(x))
            pts.append((ox+x*sc,oy-y*sc))
        d.line(pts,fill=(200,30,40),width=2)
        d.line([(ox-xj*sc,oy),(ox+xj*sc,oy)],fill=(200,200,200))
        # min check
        ys=[f(1.15*xj*i/2000) for i in range(2001)]
        lo=min(ys); hi=max(ys)
        d.text((ci*C+4,vi*C+2),f"{'old' if vi==0 else variants[vi-1]} D{D} xl{xl} xj{xj}",fill='black')
        d.text((ci*C+4,vi*C+14),f"min {lo/D:.3f}D max {hi/D:.3f}D",fill='black')
im.save('omega.png')
