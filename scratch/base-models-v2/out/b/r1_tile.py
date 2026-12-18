import sys
from PIL import Image
d=sys.argv[1]; out=sys.argv[2]; bases=sys.argv[3].split(','); views=sys.argv[4].split(','); c=int(sys.argv[5]) if len(sys.argv)>5 else 300
W=Image.new('RGB',(c*len(views),c*len(bases)),'white')
for r,b in enumerate(bases):
    for k,v in enumerate(views):
        im=Image.open(f'{d}/{b}_{v}.png').convert('RGB').resize((c,c),Image.LANCZOS)
        W.paste(im,(k*c,r*c))
W.save(out)
