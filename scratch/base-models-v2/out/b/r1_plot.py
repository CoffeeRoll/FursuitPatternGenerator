import json,sys
from PIL import Image, ImageDraw
d=json.load(open(sys.argv[1]))
keys=list(d.keys())
c=200
W=Image.new('RGB',(c*len(keys),c+20),'white')
dr=ImageDraw.Draw(W)
for i,k in enumerate(keys):
    o=d[k]['outline']
    # aspect: width 1.3 x height like a typical nose (W 31, H 22 half sizes)
    ax=1.35
    pts=[(i*c+c/2+q[0]*c*0.36*ax/1.0, c/2-q[1]*c*0.36) for q in o]
    pts+= [(i*c+c/2-q[0]*c*0.36*ax, c/2-q[1]*c*0.36) for q in reversed(o)]
    dr.polygon(pts,fill=(170,90,110),outline=(60,20,30))
    dr.text((i*c+5,c+4),f"shape {k} tri {d[k]['tri']}",fill='black')
W.save(sys.argv[2]); print({k:d[k]['tri'] for k in keys})
