import json, sys
from PIL import Image, ImageDraw
d=json.load(open(sys.argv[1])); out=sys.argv[2]
names=list(d.keys()); C=300
img=Image.new('RGB',(C*3,C*len(names)),'white'); dr=ImageDraw.Draw(img)
for r,nm in enumerate(names):
    e=d[nm]; xyz=e['xyz']; fr=e['frame']; W=e['halfW']; Hh=e['halfH']
    s=(C*0.42)/max(W,Hh)
    def poly(pts,cx,cy,col,close=True):
        P=[(cx+s*x,cy-s*y) for x,y in pts]+[(cx-s*x,cy-s*y) for x,y in reversed(pts)]
        dr.line(P+[P[0]],fill=col,width=2)
    # front view: x,y relative to mean y
    ys=[p[1] for p in xyz]; ym=(max(ys)+min(ys))/2
    poly([(p[0],p[1]-ym) for p in xyz],C*0.5,r*C+C*0.5,(180,40,80))
    sil=[(x,y-ym) for x,y in e['sil'] if y>-1e9]
    P=[(C*0.5+s*x,r*C+C*0.5-s*y) for x,y in sil]; dr.line(P,fill=(120,120,120),width=1)
    P=[(C*0.5-s*x,r*C+C*0.5-s*y) for x,y in sil]; dr.line(P,fill=(120,120,120),width=1)
    # frame view: a,b
    bs=[p[1] for p in fr]; bm=(max(bs)+min(bs))/2
    poly([(p[0],p[1]-bm) for p in fr],C*1.5,r*C+C*0.5,(40,80,180))
    # top view: x, z (z forward = down on screen)
    zs=[p[2] for p in xyz]; zm=(max(zs)+min(zs))/2
    poly([(p[0],(p[2]-zm)) for p in xyz],C*2.5,r*C+C*0.5,(40,140,60))
    dr.text((4,r*C+4),nm+'  front | along normal | top(z up)',fill='black')
img.save(out); print(out)
