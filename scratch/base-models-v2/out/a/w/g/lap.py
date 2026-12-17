import json, sys
from PIL import Image
d=json.load(open(sys.argv[1])); n=d['n']
def lapimg(vals,gain):
    im=Image.new('RGB',(n,n),(128,128,128)); px=im.load()
    for j in range(1,n-1):
        for i in range(1,n-1):
            c=vals[j*n+i]; nb=[vals[j*n+i-1],vals[j*n+i+1],vals[(j-1)*n+i],vals[(j+1)*n+i]]
            if c is None or any(v is None for v in nb): continue
            l=(sum(nb)-4*c)*gain
            v=max(-1,min(1,l))
            if v>0: px[i,j]=(int(255-200*v),int(255-200*v),255)   # concave (z dips less) blue
            else: px[i,j]=(255,int(255+200*v),int(255+200*v))
    return im
names=['hull z','bump','lip','lift','clear','final z']
cols=[[ (h[k] if h else None) for h in d['hull']] for k in range(5)]+[d['fin']]
gain=float(sys.argv[3]) if len(sys.argv)>3 else 30
S=3
out=Image.new('RGB',(n*S*3,n*S*2),'white')
for k,v in enumerate(cols):
    g=gain*(0.05 if names[k]=='clear' else 1)
    im=lapimg(v,g*(n/180.0)**2).resize((n*S,n*S),Image.NEAREST)
    out.paste(im,((k%3)*n*S,(k//3)*n*S))
out.save(sys.argv[2]); print(sys.argv[2])
