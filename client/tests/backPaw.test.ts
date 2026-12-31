import { describe, expect, it } from 'vitest'
import { Mesh, TorusGeometry, type Object3D } from 'three'
import { defaultHandpaws, isBackPaw, PAW_RANGES as R, sanitizeHandpaws, type HandpawDesign } from '../src/handpaws/design'
import { hasEscapes } from '../src/handpaws/escapes'
import { REGION, type PawMesh } from '../src/handpaws/mesh'
import { backPaw, bend, bendMesh, bentLoop, buildBackPawMesh, chainAt, radiusAt } from '../src/handpaws/backPaw'
import { buildPawObjects } from '../src/handpaws/pawObjects'
import { buildHandpawPattern, type HandpawPattern } from '../src/handpaws/pattern'
import { buildPawGuide } from '../src/handpaws/guide'
import type { V3 } from '../src/handpaws/shape'

const SA = 6.35
const base = defaultHandpaws()
const loops: HandpawDesign = { ...base, style: 'loops' }
const glove: HandpawDesign = { ...base, style: 'glove' }

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const regions = (m: PawMesh) => new Set(m.region)
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((x) => {
    if (x instanceof Mesh) out.push(x)
  })
  return out
}

/** Each seam letter's edge lengths on its two sides (mm). */
function seamSides(p: HandpawPattern): Map<string, number[]> {
  const m = new Map<string, number[]>()
  for (const [k, len] of Object.entries(p.edges)) {
    const [letter, id] = k.split(' ')
    const ls = m.get(letter) ?? []
    // the lining's side last
    if (id === 'paw-lining') ls.push(len)
    else ls.unshift(len)
    m.set(letter, ls)
  }
  return m
}
/**
 * Whether a seam's two sides agree. The toe seam joins two parts of the same flattened back: within 3% (it ends on
 * rounded corners). The back is domed over the toes and the lining nearly flat, so round the edge the back may be
 * up to 8% longer, eased in between the notches; never shorter.
 */
function agree(letter: string, ls: number[]): boolean {
  if (ls.length !== 2) return false
  if (letter === 'C') return Math.abs(ls[0] - ls[1]) <= Math.max(3, 0.03 * Math.min(ls[0], ls[1]))
  const [back, lining] = ls
  return back >= lining * 0.98 - 2 && back <= lining * 1.08 + 2
}

describe('the back-of-hand paw style', () => {
  it('is saved with the design, and anything else reads as the full paw', () => {
    expect(base.style).toBe('mitten')
    expect(sanitizeHandpaws(JSON.parse(JSON.stringify(loops)))).toEqual(loops)
    expect(sanitizeHandpaws({ ...glove }).style).toBe('glove')
    expect(sanitizeHandpaws({ style: 'sock' }).style).toBe('mitten')
    expect(sanitizeHandpaws({}).style).toBe('mitten')
    expect([base, loops, glove].map(isBackPaw)).toEqual([false, true, true])
  })

  it('has no finger escapes: the fingertips are free already', () => {
    const e = { holes: ['thumb' as const], flip: true, toeBorder: false }
    expect(hasEscapes({ ...base, escapes: e })).toBe(true)
    expect(hasEscapes({ ...loops, escapes: e })).toBe(false)
  })
})

describe('the back-of-hand paw model', { timeout: 60000 }, () => {
  const designs: [string, HandpawDesign][] = [
    ['loops', loops],
    ['glove', glove],
    ['small hand, short toes', { ...loops, hand: { length: R.handLength.min, width: R.handWidth.min }, toeLength: R.toeLength.min }],
    ['big plump glove', { ...glove, hand: { length: R.handLength.max, width: R.handWidth.max }, plump: R.plump.max, toeSize: R.toeSize.max }],
  ]

  it('lies on the back of the hand without cutting into it', () => {
    for (const [name, d] of designs) {
      const bp = backPaw(d)
      let inside = 0
      for (let x = bp.lo[0]; x <= bp.hi[0]; x += 3)
        for (let y = bp.wristEnd; y <= bp.hi[1]; y += 3)
          for (let z = bp.lo[2]; z <= bp.hi[2]; z += 2) {
            const p: V3 = [x, y, z]
            if (bp.hand(p) < -1.5) {
              inside++
              expect(bp.shell(p), `${name}: ${p.map(Math.round)}`).toBeGreaterThan(0)
            }
          }
      expect(inside, name).toBeGreaterThan(100)
    }
  })

  it('covers the back of the hand and every finger, with its top above the lining', () => {
    for (const [name, d] of designs) {
      const bp = backPaw(d)
      // the back of each finger at its middle, and the back of the hand
      const points = bp.chains.map((c) => chainAt(c, c.joints[1]))
      points.push([0, d.hand.length * 0.3, bp.z0])
      for (const q of points) {
        const top = bp.underside(q[0], q[1]) + 2
        expect(bp.shell([q[0], q[1], top]), `${name}: over ${q.map(Math.round)}`).toBeLessThan(0)
      }
      expect(bp.wristEnd, name).toBeLessThan(0)
    }
  })

  it('a loop round each finger’s first and middle bones and the thumb; straps across the palm and the wrist', () => {
    const bp = backPaw(loops)
    expect(bp.loops.length).toBe(9)
    expect(bp.loops.filter((l) => bp.chains[l.chain].name === 'thumb').length).toBe(1)
    for (const l of bp.loops) {
      const c = bp.chains[l.chain]
      expect(bp.hand(chainAt(c, l.u)), c.name).toBeLessThan(0)
      expect(l.u).toBeLessThan(c.joints[2])
    }
    expect(bp.strapAt.length).toBe(2)
    const [palm, wrist] = bp.strapAt
    expect(palm.y).toBeGreaterThan(0)
    expect(wrist.y).toBeGreaterThan(bp.wristEnd)
    expect(wrist.y).toBeLessThan(palm.y)
    expect(backPaw(glove).strapAt).toEqual([])
  })

  it('the claws sit on the toes', () => {
    for (const [name, d] of designs) {
      const bp = backPaw(d)
      expect(bp.claws.length, name).toBe(4)
      for (const c of bp.claws) expect(Math.abs(bp.shell(c.base)), `${name}: ${c.toe}`).toBeLessThan(8)
    }
  })
})

describe('bending the fingers', () => {
  const bp = backPaw(loops)
  const middle = bp.chains.find((c) => c.name === 'middle')!

  it('leaves the hand still and curls the fingers toward the palm', () => {
    const wrist: V3 = [0, 10, bp.z0]
    expect(bend(bp, wrist, 1)).toEqual(wrist)
    const tip = chainAt(middle, middle.len)
    expect(bend(bp, tip, 0)).toBe(tip)
    const bent = bend(bp, tip, 1)
    expect(bent[1]).toBeLessThan(tip[1] - 20)
    expect(bent[2]).toBeLessThan(tip[2] - 20)
  })

  it('turns each bone whole, so the finger keeps its length', () => {
    const [a, b] = [chainAt(middle, middle.joints[1] + 6), chainAt(middle, middle.joints[2] - 6)]
    expect(dist(bend(bp, a, 1), bend(bp, b, 1))).toBeCloseTo(dist(a, b), 0)
  })

  it('carries the loops with their fingers', () => {
    for (const l of bp.loops) {
      const f = bentLoop(bp, l, 1)
      const c = bp.chains[l.chain]
      expect(dist(f.centre, bend(bp, chainAt(c, l.u), 1, false, c))).toBeLessThan(1e-9)
      expect(Math.abs(f.along[0] * f.axis[0] + f.along[1] * f.axis[1] + f.along[2] * f.axis[2])).toBeLessThan(1e-6)
    }
  })
})

describe('the back-of-hand paw mesh and 3D view', { timeout: 60000 }, () => {
  const lm = buildBackPawMesh(loops, 2.6)
  const gm = buildBackPawMesh(glove, 2.6)

  it('draws the paw, its lining, the hand and the straps or the glove', () => {
    const l = regions(lm)
    for (const r of [REGION.fur, REGION.toes, REGION.lining, REGION.skin, REGION.strap]) expect(l.has(r), `loops ${r}`).toBe(true)
    for (const r of [REGION.pad, REGION.band, REGION.slit, REGION.glove, REGION.cap]) expect(l.has(r), `loops ${r}`).toBe(false)
    const g = regions(gm)
    expect(g.has(REGION.glove)).toBe(true)
    expect(g.has(REGION.cap)).toBe(true)
    expect(g.has(REGION.strap)).toBe(false)
    for (const v of lm.positions) expect(Number.isFinite(v)).toBe(true)
  })

  it('bends as one mesh, with unit normals', () => {
    const b = bendMesh(lm, backPaw(loops), 1)
    expect(b.positions.length).toBe(lm.positions.length)
    expect(b.indices).toBe(lm.indices)
    for (let v = 0; v < b.region.length; v += 97) {
      const n = Math.hypot(b.normals[v * 3], b.normals[v * 3 + 1], b.normals[v * 3 + 2])
      expect(n).toBeCloseTo(1, 3)
    }
    expect(bendMesh(lm, backPaw(loops), 0)).toBe(lm)
  })

  it('shows the elastic loops on a loops paw only, bent with the fingers', () => {
    const rings = (o: Object3D) => meshes(o).filter((m) => m.geometry instanceof TorusGeometry)
    const objects = buildPawObjects(bendMesh(lm, backPaw(loops), 1), loops, { bend: 1 })
    expect(rings(objects.group).length).toBe(9)
    expect(rings(buildPawObjects(gm, glove, {}).group).length).toBe(0)
    objects.dispose()
  })
})

describe('the back-of-hand paw pattern', { timeout: 60000 }, () => {
  const lp = buildHandpawPattern(loops, { seamAllowance: SA })
  const gp = buildHandpawPattern(glove, { seamAllowance: SA })

  it('a back, its toes and a lining; the glove paw adds a cap for each toe', () => {
    expect(lp.pieces.map((p) => p.id)).toEqual(['paw-back', 'paw-back-toes', 'paw-lining'])
    expect(gp.pieces.map((p) => p.id)).toEqual(['paw-back', 'paw-back-toes', 'paw-lining', 'paw-cap-thumb', 'paw-cap-second', 'paw-cap-third', 'paw-cap-fourth'])
    const lining = lp.pieces.find((p) => p.id === 'paw-lining')!
    expect(lining.material).toBe('Lining')
    expect(lining.color).not.toBe(loops.colors.fur)
    for (const p of gp.pieces) expect(p.stats.area, p.id).toBeGreaterThan(200)
    for (const p of gp.pieces.filter((q) => q.id.startsWith('paw-cap'))) expect(p.material).toBe('Lining')
  })

  it('the lining covers the same ground as the back', () => {
    const area = (p: HandpawPattern, ids: string[]) => p.pieces.filter((q) => ids.includes(q.id)).reduce((n, q) => n + q.stats.area, 0)
    const back = area(lp, ['paw-back', 'paw-back-toes'])
    const lining = area(lp, ['paw-lining'])
    // the back is cut over the paw's rounded top, so it is a little bigger
    expect(back).toBeGreaterThan(lining * 0.95)
    expect(back).toBeLessThan(lining * 1.35)
  })

  it('each seam has the same length on both sides', () => {
    for (const p of [lp, gp, buildHandpawPattern({ ...loops, toeFur: false }, { seamAllowance: SA })]) {
      const sides = seamSides(p)
      expect([...sides.keys()].sort()).toEqual(p.seams.map((s) => s.label).sort())
      for (const [letter, ls] of sides) expect(agree(letter, ls), `${letter}: ${ls.map(Math.round).join('/')}`).toBe(true)
    }
    expect(lp.seams.map((s) => s.label)).toEqual(['A', 'B', 'C'])
  })

  it('the seams still match at the extremes of the ranges', () => {
    const cases: Partial<HandpawDesign>[] = [
      { hand: { length: R.handLength.min, width: R.handWidth.min }, toeLength: R.toeLength.min },
      { hand: { length: R.handLength.max, width: R.handWidth.max }, plump: R.plump.max, toeSize: R.toeSize.max },
      { sideToes: R.sideToes.max, pairing: 'apart' },
    ]
    for (const c of cases) {
      const p = buildHandpawPattern({ ...loops, ...c }, { seamAllowance: SA })
      for (const [letter, ls] of seamSides(p)) expect(agree(letter, ls), `${JSON.stringify(c)} ${letter}: ${ls.map(Math.round).join('/')}`).toBe(true)
    }
  })

  it('marks where the loops, straps and caps go on the lining, and the claws on the toes', () => {
    const lining = (p: HandpawPattern) => p.pieces.find((q) => q.id === 'paw-lining')!
    // a short line across the lining for each loop
    expect(lining(lp).guides?.filter((g) => g.length === 2).length).toBe(9)
    expect(lining(lp).labels.filter((l) => l.text === 'strap').length).toBe(4)
    expect(lining(gp).labels.filter((l) => l.text === 'cap').length).toBe(4)
    expect(lining(gp).guides?.length).toBe(4)
    // a small circle for each claw, on the toe piece
    expect(lp.pieces.find((q) => q.id === 'paw-back-toes')!.guides?.length).toBe(4)
    expect(lp.pieces.find((q) => q.id === 'paw-back')!.guides ?? []).toEqual([])
  })
})

describe('the back-of-hand paw guide', { timeout: 60000 }, () => {
  const lp = buildHandpawPattern(loops, { seamAllowance: SA })
  const gp = buildHandpawPattern(glove, { seamAllowance: SA })
  const lg = buildPawGuide(loops, lp, 'x', 'mm')
  const gg = buildPawGuide(glove, gp, 'x', 'in')

  it('covers every piece and names the seams it sews', () => {
    for (const [{ guide, scenes }, pat] of [
      [lg, lp],
      [gg, gp],
    ] as const) {
      expect(scenes.length).toBe(guide.steps.length)
      expect(guide.cut.flatMap((g) => g.pieces.map((p) => p.id)).sort()).toEqual(pat.pieces.map((p) => p.id).sort())
      const ids = new Set(pat.pieces.map((p) => p.id))
      for (const s of guide.steps) for (const id of s.parts) expect(ids.has(id), `${s.title}: ${id}`).toBe(true)
      const all = guide.steps.flatMap((s) => s.text).join(' ')
      for (const s of pat.seams) expect(all, s.label).toContain(`seam ${s.label}`)
    }
  })

  it('sews loops and straps on the loops paw, caps and a glove on the half glove', () => {
    const titles = (g: typeof lg) => g.guide.steps.map((s) => s.title)
    expect(titles(lg)).toEqual(expect.arrayContaining(['The finger loops', 'The straps']))
    expect(titles(lg)).not.toContain('The fingertip caps')
    expect(titles(gg)).toEqual(expect.arrayContaining(['The fingertip caps', 'Sew it to the glove']))
    expect(titles(gg)).not.toContain('The straps')
    expect(lg.guide.materials.filter((m) => /elastic/.test(m.what)).length).toBe(3)
    expect(gg.guide.materials.some((m) => /fingerless gloves/.test(m.what))).toBe(true)
    // a picture of the paw worn with the fingers bent
    expect(lg.scenes.some((s) => s.bent && s.finished)).toBe(true)
  })

  it('each finger loop is a little smaller round than its finger', () => {
    const bp = backPaw(loops)
    const text = lg.guide.steps.find((s) => s.title === 'The finger loops')!.text[0]
    const lengths = [...text.matchAll(/(\d+) mm/g)].map((m) => Number(m[1])).filter((n) => n > 10)
    expect(lengths.length).toBe(9)
    for (const [i, l] of bp.loops.entries()) {
      const round = 2 * Math.PI * radiusAt(bp.chains[l.chain], l.u)
      expect(lengths[i] - 10).toBeLessThan(round)
      expect(lengths[i] - 10).toBeGreaterThan(round * 0.7)
    }
  })
})
