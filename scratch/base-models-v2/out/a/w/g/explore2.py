import json, math, sys
from PIL import Image, ImageDraw
from gauge import metric
from explore import D, mk, unit_outline, cval, views
# What planform (frame view) would show the designed rounded triangle from the front?
def front_design(e,g):
    N=e['nose']; tau=math.atan2(N['ny'],N['nz'])
    fr,front,top=views(e,g)
    # front-view extents of the current outline
    ys=[q[1] for q in front]; y0=min(ys); y1=max(ys)
    u=unit_outline(g)
    aU=max(q[0] for q in u); b0U=min(q[1] for q in u); b1U=max(q[1] for q in u)
    out=[]
    for ua,ub in u:
        x=ua/aU*N['halfW']; yf=y0+(ub-b0U)/(b1U-b0U)*(y1-y0)
        # lowest b with b cos + c sin >= yf, scanning up from the bottom
        best=None; bestv=-1e9; found=None
        nb=400
        for j in range(nb+1):
            b=e['b0']+(e['b1']-e['b0'])*j/nb
            c=cval(e,x,b)
            if c is None: continue
            v=b*math.cos(tau)+c*math.sin(tau)
            if v>bestv: bestv=v; best=b
            if v>=yf: found=b; break
        out.append((x, found if found is not None else best))
    return out
names=['toony:wolf','toony:ferret','toony:base','toony:cat','realistic:wolf','toony:bear']
C=230
img=Image.new('RGB',(C*4,C*len(names)+14),'white'); dr=ImageDraw.Draw(img)
for r,nm in enumerate(names):
    e=D[nm]; N=e['nose']; s=(C*0.42)/max(N['halfW'],N['halfH']); tau=math.atan2(N['ny'],N['nz'])
    g=mk(N['tri'],4.0)
    fr,front,top=views(e,g)
    fd=front_design(e,g)
    fdfront=[]
    for a,b in fd:
        c=cval(e,a,b); c=-30 if c is None else c
        fdfront.append((a,b*math.cos(tau)+c*math.sin(tau)))
    for vi,(pts,col) in enumerate(((front,(180,40,80)),(fr,(40,80,180)),(fdfront,(180,40,80)),(fd,(40,80,180)))):
        ys=[q[1] for q in pts]; ym=(max(ys)+min(ys))/2
        cx=vi*C+C/2; cy=r*C+C/2+14
        P=[(cx+s*x,cy-s*(y-ym)) for x,y in pts]+[(cx-s*x,cy-s*(y-ym)) for x,y in reversed(pts)]
        dr.line(P+[P[0]],fill=col,width=2)
    dr.text((4,r*C+16),'%s: now front | now frame (tri %.2f) | front-designed front | its frame view (tri %.2f)'%(nm,metric(fr)[0],metric(fd)[0]),fill='black')
img.save('ex1.png'); print('ok')
