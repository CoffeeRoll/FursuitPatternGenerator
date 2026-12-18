"""compare.py config.json
Side-by-side sheets, one per base: rows = candidates, columns = views.
config: {"out": dir, "cands": {"P": dir, ...}, "bases": ["toony:ferret", ...] (optional), "cell": 270}
Each candidate dir holds clay/ (from the clay renderer), curv/, puff1/ and app/{col5,col1,fluf3}/ (from appshots.sh).
Writes <out>/<style>_<id>_A.png (clay front, 3/4, side, top),
       <out>/<style>_<id>_B.png (the app: nose and mouth close-up, front, 3/4, fluffy front, fluffy 3/4),
       <out>/<style>_<id>_C.png (curvature front, 3/4, low 3/4 + lip puff max front, 3/4) where available,
       <out>/<style>_<id>_D.png (the app with the moving jaw on and the mouth open 25 degrees) where available.
"""
import json, os, sys
from PIL import Image, ImageDraw
cfg = json.load(open(sys.argv[1]))
out = cfg['out']; os.makedirs(out, exist_ok=True)
cands = cfg['cands']; cell = cfg.get('cell', 270)
APP = {'base': 'Genericbase', 'bear': 'Bear', 'cat': 'Cat', 'deer': 'Deer', 'dragon': 'Dragon', 'ferret': 'Ferret', 'fox': 'Redfox', 'husky': 'Husky', 'otter': 'Otter', 'rabbit': 'Rabbit', 'raccoon': 'Raccoon', 'wolf': 'Wolf'}
ALL = [f'{s}:{i}' for s in ('toony', 'realistic') for i in APP]
bases = cfg.get('bases') or ALL
BOX = (480, 130, 1240, 880)      # the 3D view, in CSS pixels of a 1300 x 900 screenshot
CLOSE = (660, 480, 1060, 880)    # nose and mouth in the Front view at ZOOM=5
JAWF = (670, 500, 1050, 880)     # nose and open mouth, Front view at ZOOM=4 with the moving jaw on
JAWQ = (555, 380, 1055, 880)     # the same in the three-quarter view
def clay(kind, view):
    return lambda d, st, pid: (os.path.join(d, kind, f'{st}_{pid}_{view}.png'), None)
def app(kind, cam, box=BOX):
    return lambda d, st, pid: (os.path.join(d, 'app', kind, f'{st.capitalize()}_{APP[pid]}_{cam}.png'), box)
SHEETS = {
    'A': [('clay front', clay('clay', 'front')), ('clay 3/4', clay('clay', 'q34')), ('clay side', clay('clay', 'side')), ('clay top', clay('clay', 'top'))],
    'B': [('app, nose and mouth', app('col5', 'Front', CLOSE)), ('app front', app('col5', 'Front')), ('app 3/4', app('col5', '¾')), ('fluffy front', app('fluf3', 'Front')), ('fluffy 3/4', app('fluf3', '¾'))],
    'C': [('curvature front', clay('curv', 'front')), ('curvature 3/4', clay('curv', 'q34')), ('curvature low 3/4', clay('curv', 'low34')), ('lip puff max, front', clay('puff1', 'front')), ('lip puff max, 3/4', clay('puff1', 'q34'))],
    'D': [('jaw open, front', app('jaw', 'Front')), ('jaw open, nose and mouth', app('jaw', 'Front', JAWF)), ('jaw open, 3/4', app('jaw', '¾')), ('jaw open 3/4, nose and mouth', app('jaw', '¾', JAWQ))],
}
lab = 18; left = 26
made = []
for b in bases:
    st, pid = b.split(':')
    for name, cols in SHEETS.items():
        cells = {}
        for r, (L, d) in enumerate(cands.items()):
            for c, (title, fn) in enumerate(cols):
                path, box = fn(d, st, pid)
                if os.path.exists(path): cells[(r, c)] = (path, box)
        if not cells: continue
        im = Image.new('RGB', (left + cell * len(cols), lab + cell * len(cands)), 'white'); dr = ImageDraw.Draw(im)
        for c, (title, fn) in enumerate(cols): dr.text((left + c * cell + 4, 3), title, fill='black')
        for r, L in enumerate(cands): dr.text((8, lab + r * cell + cell // 2 - 6), L, fill='black')
        for (r, c), (path, box) in cells.items():
            t = Image.open(path).convert('RGB')
            if box: k = t.size[0] / 1300; t = t.crop(tuple(round(v * k) for v in box))
            w, h = t.size; s = min(w, h); t = t.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((cell - 2, cell - 2), Image.LANCZOS)
            im.paste(t, (left + c * cell + 1, lab + r * cell + 1))
        fn = os.path.join(out, f'{st}_{pid}_{name}.png'); im.save(fn); made.append(fn)
print(len(made), 'sheets in', out)
