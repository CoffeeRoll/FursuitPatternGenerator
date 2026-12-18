import sys, os
from PIL import Image, ImageDraw
O, B, which = sys.argv[1], sys.argv[2], sys.argv[3]
def sheet(out, rows, cw, ch, box=None):
    W = cw * max(len(r) for r in rows); H = (ch + 14) * len(rows)
    im = Image.new('RGB', (W, H), 'white'); dr = ImageDraw.Draw(im)
    for j, r in enumerate(rows):
        for i, cell in enumerate(r):
            if not cell: continue
            p, t = cell[0], cell[1]; bx = cell[2] if len(cell) > 2 else box
            try:
                a = Image.open(p).convert('RGB')
                if bx: a = a.crop(tuple(bx))
                a = a.resize((cw, ch), Image.LANCZOS)
                im.paste(a, (i * cw, j * (ch + 14) + 14))
            except Exception as e:
                t = t + ' MISSING'
            dr.text((i * cw + 3, j * (ch + 14) + 2), t, fill='black')
    im.save(out); print(out)
if which == 'clay':
    R = O + '/r'
    def c(d, base, view): return (f'{R}/{d}/{base.replace(":", "_")}_{view}.png', f'{base} {d} {view}')
    b1 = ['toony:ferret', 'toony:wolf', 'realistic:bear', 'toony:cat']
    sheet(O + '/sheet_puff.png', [[c('puff0', b, 'front'), c('puff05', b, 'front'), c('puff1', b, 'front'), c('puff0', b, 'q34'), c('puff05', b, 'q34'), c('puff1', b, 'q34')] for b in b1], 250, 250)
    sheet(O + '/sheet_shape.png', [[c('shape0', b, 'nose'), c('def', b, 'nose'), c('shape1', b, 'nose'), c('shape0', b, 'q34'), c('def', b, 'q34'), c('shape1', b, 'q34')] for b in b1], 250, 250)
    b2 = ['toony:ferret', 'toony:cat', 'realistic:wolf', 'toony:dragon']
    sheet(O + '/sheet_comboA.png', [[c('hugeTiny', b, 'front'), c('hugeTiny', b, 'side'), c('t0p0', b, 'side'), c('t0p35', b, 'side'), c('t60p0', b, 'side'), c('t60p35', b, 'side')] for b in b2], 250, 250)
    sheet(O + '/sheet_comboB.png', [[c('t0p0', b, 'q34'), c('t0p35', b, 'q34'), c('t60p0', b, 'q34'), c('t60p35', b, 'q34'), c('tinyP35', b, 'q34'), c('tinyP35', b, 'side')] for b in b2], 250, 250)
    sheet(O + '/sheet_comboC.png', [[c('lipmax', b, 'front'), c('lipmax', b, 'q34'), c('len0', b, 'front'), c('len0', b, 'side'), c('len0', b, 'q34'), c('hugeTiny', b, 'q34')] for b in b2], 250, 250)
if which == 'app':
    A = O + '/app'; BA = B + '/app'
    box2 = (960, 260, 2480, 1760); box1 = (480, 130, 1240, 880)
    T5 = ['Ferret', 'Wolf', 'Cat', 'Rabbit', 'Dragon']
    sheet(O + '/app_toony.png', [
        [(f'{BA}/col5/Toony_{n}_Front.png', f'BASE Toony {n} Front') for n in T5],
        [(f'{A}/col5t/Toony_{n}_Front.png', f'NEW Toony {n} Front') for n in T5],
        [(f'{A}/col5t/Toony_{n}_¾.png', f'NEW Toony {n} 3/4') for n in T5]], 300, 296, box2)
    R3 = ['Wolf', 'Bear', 'Otter']; J = [('Toony', 'Wolf'), ('Toony', 'Cat'), ('Realistic', 'Ferret')]
    def jd(st): return 'jawt' if st == 'Toony' else 'jawr'
    sheet(O + '/app_real_jaw.png', [
        [(f'{BA}/col5/Realistic_{n}_Front.png', f'BASE Realistic {n} Front') for n in R3] + [(f'{BA}/jaw/{s}_{n}_Front.png', f'BASE jaw {s} {n} Front') for s, n in J],
        [(f'{A}/col5r/Realistic_{n}_Front.png', f'NEW Realistic {n} Front') for n in R3] + [(f'{A}/{jd(s)}/{s}_{n}_Front.png', f'NEW jaw {s} {n} Front') for s, n in J],
        [(f'{A}/col5r/Realistic_{n}_¾.png', f'NEW Realistic {n} 3/4') for n in R3] + [(f'{A}/{jd(s)}/{s}_{n}_¾.png', f'NEW jaw {s} {n} 3/4') for s, n in J]], 250, 247, box2)
    sheet(O + '/app_fluffy.png', [
        [(f'{BA}/fluf3/Toony_{n}_Front.png', f'BASE Toony {n}') for n in T5],
        [(f'{A}/fluft/Toony_{n}_Front.png', f'NEW Toony {n}') for n in T5],
        [(f'{BA}/fluf3/Realistic_Wolf_Front.png', 'BASE Realistic Wolf'), (f'{A}/flufr/Realistic_Wolf_Front.png', 'NEW Realistic Wolf'), (f'{BA}/fluf3/Realistic_Bear_Front.png', 'BASE Realistic Bear'), (f'{A}/flufr/Realistic_Bear_Front.png', 'NEW Realistic Bear')]], 300, 296, box1)
