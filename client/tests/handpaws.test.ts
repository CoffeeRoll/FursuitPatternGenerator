import { inflateSync } from 'node:zlib'
import { beforeEach, describe, expect, it } from 'vitest'
import { defaultDesign } from '../src/model/design'
import { defaultHandpaws, PAW_RANGES, sanitizeHandpaws, toeColor, type HandpawDesign } from '../src/handpaws/design'
import { bodyHalfWidth, evalPaw, pawShape, type PadPart } from '../src/handpaws/shape'
import { fingerFit, TIGHT_ROOM, wearerHand } from '../src/handpaws/hand'
import { buildPawMesh, REGION } from '../src/handpaws/mesh'
import { InstancedMesh, Mesh, type BufferGeometry } from 'three'
import { buildPawObjects, pawFurSurfaces, pawPlacements, SKIN_UNDER_STRANDS } from '../src/handpaws/pawObjects'
import { FUR_LAYER } from '../src/render/furMaterial'
import { buildHandpawPattern, type HandpawPattern } from '../src/handpaws/pattern'
import { buildPawGuide } from '../src/handpaws/guide'
import { pawRequest } from '../src/handpaws/request'
import { computeLayout } from '../src/printout/layout'
import { renderPdf } from '../src/printout/renderPdf'
import { projectFile, readProject } from '../src/state/project'
import { currentProjectFile, useStore } from '../src/state/store'

const SA = 6.35
const SETTINGS = { paper: 'letter', orientation: 'portrait', units: 'in', seamAllowance: SA, marginMm: 10, overlapMm: 0 } as const
const R = PAW_RANGES

/** Each seam letter's edge lengths on its two sides (mm). */
function seamSides(p: HandpawPattern): Map<string, number[]> {
  const m = new Map<string, number[]>()
  for (const [k, len] of Object.entries(p.edges)) {
    const letter = k.split(' ')[0]
    m.set(letter, [...(m.get(letter) ?? []), len])
  }
  return m
}

/**
 * Whether a seam's two sides agree. Where the toe line meets the rim at a shallow angle, each piece's toe edge ends
 * somewhere along the same rounded corner, up to a millimetre or so apart: 2% of the seam, at least 2 mm.
 */
const agree = (ls: number[]) => ls.length === 2 && Math.abs(ls[0] - ls[1]) <= Math.max(2, 0.02 * Math.min(ls[0], ls[1]))

/** The closest any two pads come (mm), on a 1 mm grid of the palm plane. */
function padGap(d: HandpawDesign): number {
  const p = pawShape(d)
  let gap = Infinity
  for (let x = -95; x <= 95; x += 1)
    for (let y = 30; y <= 240; y += 1) {
      const v = p.pads.map((q) => q.f(x, y))
      for (let k = 0; k < v.length; k++) for (let m = k + 1; m < v.length; m++) gap = Math.min(gap, 2 * Math.max(v[k], v[m]))
    }
  return gap
}

describe('handpaw design', () => {
  it('defaults sit inside their ranges and survive sanitising', () => {
    const d = defaultHandpaws()
    expect(d.pairing).toBe('middleRing')
    expect(d.hand).toEqual({ length: R.handLength.default, width: R.handWidth.default })
    expect(sanitizeHandpaws(JSON.parse(JSON.stringify(d)))).toEqual(d)
  })

  it('clamps numbers, drops junk and unknown toes, and keeps good values', () => {
    const d = sanitizeHandpaws({
      hand: { length: 9999, width: 'wide' },
      pairing: 'ringLittle',
      padSize: -4,
      claws: false,
      colors: { fur: '#123456', pads: 'pink' },
      escapes: { beans: ['thumb', 'sixth', 'second'], flip: 'yes' },
    })
    expect(d.hand.length).toBe(R.handLength.max)
    expect(d.hand.width).toBe(R.handWidth.default)
    expect(d.pairing).toBe('middleRing')
    expect(d.padSize).toBe(R.padSize.min)
    expect(d.claws).toBe(false)
    expect(d.colors.fur).toBe('#123456')
    expect(d.colors.pads).toBe(defaultHandpaws().colors.pads)
    expect(d.escapes).toEqual({ beans: ['thumb', 'second'], flip: false })
    expect(sanitizeHandpaws({ toeLength: 1.2, sideToes: 9 })).toMatchObject({ toeLength: 1.2, sideToes: R.sideToes.max })
    expect(sanitizeHandpaws(null)).toEqual(defaultHandpaws())
  })

  it("takes the head's colours and pile", () => {
    const head = defaultDesign()
    head.colors = { ...head.colors, base: '#d9822b', earOuter: '#3a2a20', innerEar: '#f0b8c0' }
    head.fur = { ...head.fur, pile: 30 }
    const d = defaultHandpaws(head)
    expect(d.colors).toMatchObject({ fur: '#d9822b', toes: '#3a2a20', pads: '#f0b8c0' })
    expect(d.pile).toBe(30)
    // a head with ears in the body colour: the toes get a darker shade of it
    head.colors.earOuter = '#d9822b'
    expect(defaultHandpaws(head).colors.toes).not.toBe('#d9822b')
    expect(toeColor({ ...d, toeFur: false })).toBe(d.colors.fur)
  })
})

describe('handpaw shape', () => {
  it('keeps the pads apart across the ranges', () => {
    const d = defaultHandpaws()
    const cases: Partial<HandpawDesign>[] = [
      {},
      { padSize: R.padSize.max, beanSize: R.beanSize.max },
      { toeSize: R.toeSize.min, padSize: R.padSize.max, beanSize: R.beanSize.max },
      { toeSize: R.toeSize.max, beanSize: R.beanSize.max },
      { pairing: 'indexMiddle', padSize: R.padSize.max, beanSize: R.beanSize.max },
      { hand: { length: R.handLength.max, width: R.handWidth.min } },
      { hand: { length: R.handLength.min, width: R.handWidth.max } },
    ]
    for (const c of cases) expect(padGap({ ...d, ...c }), JSON.stringify(c)).toBeGreaterThan(6.5)
  })

  it('the palm pad is an upside-down Mickey: one big lobe toward the toes, two smaller ones toward the wrist', () => {
    const p = pawShape(defaultHandpaws())
    const pad = p.pads[0]
    const { x: px, y: py, w, h } = p.palmPad
    // the lowest point of the pad in each column, and how wide it is along a row
    const lowest = (x: number) => {
      for (let y = py - h; y < py + h; y += 0.1) if (pad.f(x, y) < 0) return y
      return Infinity
    }
    const width = (y: number) => {
      let n = 0
      for (let x = px - w; x <= px + w; x += 0.25) if (pad.f(x, y) < 0) n++
      return n * 0.25
    }
    const ear = lowest(px + w * 0.34)
    expect(Math.abs(lowest(px - w * 0.34) - ear)).toBeLessThan(0.3)
    // the edge toward the wrist dips up between the two small lobes
    expect(lowest(px) - ear).toBeGreaterThan(1)
    // narrow on top, widest across the small lobes
    expect(width(py + h * 0.3)).toBeLessThan(w * 0.66)
    expect(width(py - h * 0.25)).toBeGreaterThan(w * 0.9)
    // the pattern piece has a dart into each lobe and one into the dip
    const piece = buildHandpawPattern(defaultHandpaws(), { seamAllowance: SA }).pieces.find((q) => q.id === 'paw-pad')!
    expect(piece.guides.length).toBe(4)
  })

  it('straight sides from the cuff out to the side toes, with no dent below them', () => {
    const d = defaultHandpaws()
    const p = pawShape(d)
    // the outline's half-width, row by row, across the palm plane
    const half = (y: number) => {
      let x = 0
      while (evalPaw(p, x, y, 0, true).d < 0) x += 0.25
      return x
    }
    const side = Math.min(...p.toes.filter((t) => t.id === 'thumb' || t.id === 'fourth').map((t) => t.y))
    let last = half(5)
    for (let y = 10; y <= side; y += 5) {
      const w = half(y)
      expect(w, `y ${y}`).toBeGreaterThan(last - 0.3)
      last = w
    }
    // the body's sides run straight up the cuff, then slant out in a straight line
    for (let y = -20; y < 0; y += 5) expect(bodyHalfWidth(p, y)).toBeCloseTo(p.wristWidth / 2, 5)
    const a = bodyHalfWidth(p, 40)
    const b = bodyHalfWidth(p, 70)
    const c = bodyHalfWidth(p, 100)
    expect(c - b).toBeCloseTo(b - a, 5)
    expect(bodyHalfWidth(p, p.shoulderY)).toBeCloseTo(p.bodyWidth / 2, 5)
  })

  it('the toes are longer than they are wide, and the beans oval along them', () => {
    const d = defaultHandpaws()
    const p = pawShape(d)
    // how far a bean reaches from its centre, along its toe and across it
    const reach = (b: PadPart, ux: number, uy: number) => {
      let t = 0
      while (b.f(b.cx + ux * t, b.cy + uy * t) < 0) t += 0.1
      return t
    }
    for (const [k, t] of p.toes.entries()) {
      expect(t.len / t.r, t.id).toBeGreaterThan(1.15)
      const bean = p.pads[k + 1]
      const along = reach(bean, t.dir[0], t.dir[1]) + reach(bean, -t.dir[0], -t.dir[1])
      const across = reach(bean, -t.dir[1], t.dir[0]) + reach(bean, t.dir[1], -t.dir[0])
      expect(along / across, t.id).toBeGreaterThan(1.25)
    }
    // the side toes are as wide as the middle ones by default
    const [thumb, second] = p.toes
    expect(thumb.r).toBeCloseTo(second.r, 5)
  })

  it('toe length and side toes change only what they say', () => {
    const d = defaultHandpaws()
    const p = pawShape(d)
    const long = pawShape({ ...d, toeLength: R.toeLength.max })
    for (const [k, t] of long.toes.entries()) {
      expect(t.len).toBeGreaterThan(p.toes[k].len * 1.25)
      expect(t.r).toBeCloseTo(p.toes[k].r, 5)
      // the toe grows out from the paw, not into it
      expect((t.x - p.toes[k].x) * t.dir[0] + (t.y - p.toes[k].y) * t.dir[1]).toBeGreaterThan(0)
    }
    expect(long.hi[1]).toBeGreaterThan(p.hi[1] + 10)
    const small = pawShape({ ...d, sideToes: R.sideToes.min })
    for (const [k, t] of small.toes.entries()) {
      const side = t.id === 'thumb' || t.id === 'fourth'
      if (side) expect(t.r).toBeLessThan(p.toes[k].r * 0.85)
      else expect(t).toEqual(p.toes[k])
    }
  })

  it('the centre pad stays clear of the toe beans by default', () => {
    expect(padGap(defaultHandpaws())).toBeGreaterThan(8)
  })

  it('builds a closed, coloured surface', () => {
    const d = defaultHandpaws()
    const m = buildPawMesh(pawShape(d), 3)
    const n = m.positions.length / 3
    expect(n).toBeGreaterThan(2000)
    expect(m.indices.length % 3).toBe(0)
    expect(Math.max(...m.indices)).toBeLessThan(n)
    const regions = new Set(m.region)
    for (const r of [REGION.fur, REGION.toes, REGION.pad, REGION.band]) expect(regions.has(r)).toBe(true)
    // every edge is shared by exactly two triangles (no holes)
    const edges = new Map<string, number>()
    for (let i = 0; i < m.indices.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = m.indices[i + k]
        const b = m.indices[i + ((k + 1) % 3)]
        const key = a < b ? `${a},${b}` : `${b},${a}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    const open = [...edges.values()].filter((c) => c !== 2).length
    expect(open / edges.size).toBeLessThan(0.002)
  })
})

describe('the wearer’s hand inside', () => {
  it('has room for every finger by default, each reaching into its toe', () => {
    for (const pairing of ['middleRing', 'indexMiddle'] as const) {
      const d = { ...defaultHandpaws(), pairing }
      const fit = fingerFit(d, pawShape(d))
      expect(fit.map((f) => f.name)).toEqual(['thumb', 'index', 'middle', 'ring', 'little'])
      for (const f of fit) {
        expect(f.room, `${pairing} ${f.name}`).toBeGreaterThan(TIGHT_ROOM + 3)
        expect(f.inToe, `${pairing} ${f.name}`).toBe(true)
      }
      // the shared toe holds both its fingers
      const shared = pairing === 'middleRing' ? 'third' : 'second'
      expect(fit.filter((f) => f.toe === shared).length).toBe(2)
    }
  })

  it('fits the hands at the ends of the size ranges', () => {
    const d = defaultHandpaws()
    for (const hand of [
      { length: R.handLength.min, width: R.handWidth.min },
      { length: R.handLength.max, width: R.handWidth.max },
      { length: R.handLength.max, width: R.handWidth.min },
    ]) {
      const fit = fingerFit({ ...d, hand }, pawShape({ ...d, hand }))
      for (const f of fit) expect(f.room, `${JSON.stringify(hand)} ${f.name}`).toBeGreaterThan(TIGHT_ROOM)
    }
  })

  it('warns about a slim paw with small toes, and plumper or bigger toes give the fingers more room', () => {
    const d = { ...defaultHandpaws(), plump: R.plump.min, toeSize: R.toeSize.min }
    const tight = fingerFit(d, pawShape(d))
    expect(tight.some((f) => f.room < TIGHT_ROOM)).toBe(true)
    const least = (x: HandpawDesign) => Math.min(...fingerFit(x, pawShape(x)).map((f) => f.room))
    expect(least({ ...d, toeSize: 1 })).toBeGreaterThan(least(d) + 2)
    expect(least({ ...d, plump: 1 })).toBeGreaterThan(least(d) + 2)
  })

  it('the hand sits inside the paw: the palm and finger bones start inside it', () => {
    const d = defaultHandpaws()
    const p = pawShape(d)
    const h = wearerHand(d, p)
    for (const q of [h.palm.a, h.palm.b, ...h.fingers.map((f) => f.bones[0].a)]) expect(evalPaw(p, q[0], q[1], q[2], true).d).toBeLessThan(-5)
  })
})

describe('handpaw 3D view', () => {
  const d = defaultHandpaws()
  const shape = pawShape(d)
  const fine = buildPawMesh(shape, 2.2)
  const coarse = buildPawMesh(shape, 3.2)
  const shellsOf = (o: { group: import('three').Group }) => {
    const found: InstancedMesh[] = []
    o.group.traverse((x) => {
      if (x instanceof InstancedMesh) found.push(x)
    })
    return found
  }

  it('fluffy: the shells grow from the coarse surface, on the fur layer (out of the contact shadow)', () => {
    const o = buildPawObjects(fine, d, { furry: true, shellMesh: coarse })
    const [shells] = shellsOf(o)
    expect(shells).toBeDefined()
    expect(shells.geometry.getAttribute('position').count).toBe(coarse.region.length)
    expect(shells.layers.isEnabled(FUR_LAYER)).toBe(true)
    expect(shells.layers.isEnabled(0)).toBe(false)
    // the skin itself stays on the default layer and casts the realistic view's shadow
    const skin = o.group.children[0].children.find((x) => x instanceof Mesh && x.userData.skin) as Mesh
    expect(skin.geometry.getAttribute('position').count).toBe(fine.region.length)
    expect(skin.layers.isEnabled(0)).toBe(true)
    // slow devices: half the shells while the view moves, all of them again once it rests
    const all = shells.count
    o.thinShells!(true)
    expect(shells.count).toBe(Math.ceil(all / 2))
    o.thinShells!(false)
    expect(shells.count).toBe(all)
    o.dispose()
  })

  it('realistic: no shells, the skin under the fur darkened, the pads keep their colour', () => {
    const o = buildPawObjects(fine, d, { furry: true, strands: true })
    expect(shellsOf(o)).toHaveLength(0)
    expect(o.thinShells).toBeNull()
    const skin = o.group.children[0].children[0] as Mesh
    const col = (skin.geometry as BufferGeometry).getAttribute('color')
    const plain = buildPawObjects(fine, d, { furry: false })
    const base = ((plain.group.children[0].children[0] as Mesh).geometry as BufferGeometry).getAttribute('color')
    const at = (r: number) => fine.region.findIndex((x) => x === r)
    const fur = at(REGION.fur)
    const pad = at(REGION.pad)
    expect(col.getX(fur)).toBeCloseTo(base.getX(fur) * SKIN_UNDER_STRANDS, 5)
    expect(col.getX(pad)).toBeCloseTo(base.getX(pad), 5)
    o.dispose()
    plain.dispose()
  })

  it('the strands grow on the body and toe fur only, in their colours', () => {
    const surfaces = pawFurSurfaces(fine, { ...d, toeFur: true })
    expect(surfaces.map((s) => s.color)).toEqual([d.colors.fur, d.colors.toes])
    let tris = 0
    for (const s of surfaces) {
      const n = s.mesh.positions.length / 3
      expect(s.mesh.normals.length).toBe(n * 3)
      expect(s.mesh.uvs.length).toBe(n * 2)
      expect(Math.max(...s.mesh.indices)).toBeLessThan(n)
      expect(s.pile).toBe(d.pile)
      tris += s.mesh.indices.length / 3
    }
    // the pads and the ribbing are left bare
    let bare = 0
    for (let t = 0; t < fine.indices.length; t += 3) {
      const rs = [0, 1, 2].map((k) => fine.region[fine.indices[t + k]])
      if (rs.some((r) => r === REGION.pad || r === REGION.band)) bare++
    }
    expect(bare).toBeGreaterThan(0)
    expect(tris).toBe(fine.indices.length / 3 - bare)
    // one-colour paws: the toes take the body colour
    expect(pawFurSurfaces(fine, { ...d, toeFur: false }).every((s) => s.color === d.colors.fur)).toBe(true)
  })

  it('a pair: the left paw is the right one mirrored', () => {
    const [one] = pawPlacements(shape, false)
    expect(one.determinant()).toBeCloseTo(1)
    const [right, left] = pawPlacements(shape, true)
    expect(right.determinant()).toBeCloseTo(1)
    expect(left.determinant()).toBeCloseTo(-1)
    expect(right.elements[12]).toBeCloseTo(-left.elements[12])
  })

  it('see-through: a faint paw in flat colours, with no fur over it, to show the hand', () => {
    const o = buildPawObjects(fine, d, { furry: true, strands: true, shellMesh: coarse, seeThrough: true })
    expect(shellsOf(o).length).toBe(0)
    const mats: import('three').Material[] = []
    o.group.traverse((x) => {
      if (x instanceof Mesh) mats.push(x.material as import('three').Material)
    })
    expect(mats.length).toBeGreaterThan(0)
    for (const m of mats) {
      expect(m.transparent).toBe(true)
      expect(m.opacity).toBeLessThan(0.5)
      expect(m.depthWrite).toBe(false)
    }
    o.dispose()
  })
})

describe('handpaw pattern', () => {
  const d = defaultHandpaws()
  const pat = buildHandpawPattern(d, { seamAllowance: SA })

  it('has the reference paw pieces', () => {
    expect(pat.pieces.map((p) => p.id)).toEqual([
      'paw-back',
      'paw-back-toes',
      'paw-palm',
      'paw-palm-toes',
      'paw-pad',
      'paw-bean-thumb',
      'paw-bean-second',
      'paw-bean-third',
      'paw-bean-fourth',
      'paw-cuff',
    ])
    for (const p of pat.pieces.filter((q) => q.material === 'Faux fur')) {
      expect(p.quantity).toBe(2)
      expect(p.mirrored).toBe(true)
      // the nap runs toward the toes
      expect(p.arrow!.dy).toBeGreaterThan(0)
    }
    expect(pat.notes).toEqual([])
    expect(pat.dimensions.width).toBeGreaterThan(120)
    expect(pat.dimensions.length).toBeGreaterThan(220)
  })

  it('each seam has the same length on both sides', () => {
    const sides = seamSides(pat)
    expect([...sides.keys()].sort()).toEqual(pat.seams.map((s) => s.label).sort())
    for (const [letter, ls] of sides) {
      expect(ls.length, letter).toBe(2)
      expect(Math.abs(ls[0] - ls[1]), letter).toBeLessThan(2)
      expect(agree(ls), letter).toBe(true)
    }
  })

  it('the seams still match at the extremes of the ranges', () => {
    const cases: Partial<HandpawDesign>[] = [
      { hand: { length: R.handLength.min, width: R.handWidth.min }, plump: R.plump.min },
      { hand: { length: R.handLength.max, width: R.handWidth.max }, plump: R.plump.max },
      { toeSize: R.toeSize.max, padSize: R.padSize.max, beanSize: R.beanSize.max, pairing: 'indexMiddle' },
      { cuffLength: R.cuffLength.max, cuffBand: false },
      // toes far apart: the body fur once reached the rim between the two middle toes and cut the toe piece in two
      { hand: { length: 175, width: R.handWidth.max }, plump: 1.14, toeSize: R.toeSize.min, pairing: 'indexMiddle' },
      { toeLength: R.toeLength.max, sideToes: R.sideToes.max, toeSize: R.toeSize.max },
      { toeLength: R.toeLength.min, sideToes: R.sideToes.min, toeSize: R.toeSize.min },
    ]
    for (const c of cases) {
      const p = buildHandpawPattern({ ...d, ...c }, { seamAllowance: SA })
      // one piece each for the back, the palm and their toes
      for (const id of ['paw-back', 'paw-back-toes', 'paw-palm', 'paw-palm-toes']) expect(p.pieces.filter((q) => q.id === id).length).toBe(1)
      for (const [letter, ls] of seamSides(p)) expect(agree(ls), `${JSON.stringify(c)} ${letter}: ${ls.map(Math.round).join('/')}`).toBe(true)
    }
  })

  it('warns when the cuff is too tight to get a hand through', () => {
    const p = buildHandpawPattern({ ...d, plump: R.plump.min, hand: { length: R.handLength.min, width: R.handWidth.max } }, { seamAllowance: SA })
    expect(p.notes.join(' ')).toMatch(/cuff/i)
  })

  it('warns when a finger has little room inside, and not by default', () => {
    expect(buildHandpawPattern(d, { seamAllowance: SA }).notes.join(' ')).not.toMatch(/finger/)
    const p = buildHandpawPattern({ ...d, plump: R.plump.min, toeSize: R.toeSize.min }, { seamAllowance: SA })
    expect(p.notes.join(' ')).toMatch(/room for the .*finger/)
  })

  it('one-colour paws have no toe pieces or toe seams', () => {
    const p = buildHandpawPattern({ ...d, toeFur: false }, { seamAllowance: SA })
    expect(p.pieces.some((q) => q.id.endsWith('-toes'))).toBe(false)
    expect(p.seams.length).toBe(2)
  })

  it('bean flaps: those beans are cut twice per paw and the toes get slits', () => {
    const p = buildHandpawPattern({ ...d, escapes: { beans: ['thumb', 'second'], flip: false } }, { seamAllowance: SA })
    expect(p.pieces.find((q) => q.id === 'paw-bean-thumb')!.quantity).toBe(4)
    expect(p.pieces.find((q) => q.id === 'paw-bean-third')!.quantity).toBe(2)
    const palmToes = p.pieces.find((q) => q.id === 'paw-palm-toes')!
    expect(palmToes.labels.filter((l) => l.text === 'slit').length).toBe(2)
  })

  it('flip-top: an opening on the palm, a faced flap, and no beans on the flap', () => {
    const p = buildHandpawPattern({ ...d, escapes: { beans: [], flip: true } }, { seamAllowance: SA })
    expect(p.pieces.some((q) => q.id === 'paw-flap-facing')).toBe(true)
    expect(p.pieces.find((q) => q.id === 'paw-palm-toes')!.name).toMatch(/flap/i)
    expect(p.pieces.find((q) => q.id === 'paw-palm')!.labels.some((l) => /open/i.test(l.text))).toBe(true)
    for (const [letter, ls] of seamSides(p)) if (ls.length === 2) expect(agree(ls), letter).toBe(true)
  })
})

describe('handpaw printout and guide', () => {
  const d = defaultHandpaws()
  const pat = buildHandpawPattern(d, { seamAllowance: SA })

  it('prints with the paw wording on the cover', async () => {
    const req = pawRequest(pat, { ...SETTINGS, seamAllowance: 10 }, 'Ash handpaws')
    expect(req.subject).toBe('handpaws')
    expect(req.pieces[0].seamAllowance).toBe(10)
    expect(req.pieces[0].info.some((l) => l.startsWith('Seam allowance 10.0 mm'))).toBe(true)
    const bytes = await renderPdf(req, computeLayout(req))
    const text = latin1Streams(bytes)
    expect(text).toContain('finished paw approx.')
    expect(text).not.toContain('finished head')
    expect(text).toContain('other paw')
  })

  it('the guide covers every piece and names the seams it sews', () => {
    const { guide, scenes } = buildPawGuide(d, pat, 'Ash handpaws', 'mm')
    expect(scenes.length).toBe(guide.steps.length)
    const cut = guide.cut.flatMap((g) => g.pieces.map((p) => p.id))
    expect(cut.sort()).toEqual(pat.pieces.map((p) => p.id).sort())
    const ids = new Set(pat.pieces.map((p) => p.id))
    for (const s of guide.steps) for (const id of s.parts) expect(ids.has(id), `${s.title}: ${id}`).toBe(true)
    const all = guide.steps.flatMap((s) => s.text).join(' ')
    for (const s of pat.seams) expect(all, s.label).toContain(`seam ${s.label}`)
    expect(guide.materials.some((m) => /claws/i.test(m.what))).toBe(true)
    expect(guide.intro?.length).toBeGreaterThan(0)
  })

  it('buys enough fur for the longest piece', () => {
    const { guide } = buildPawGuide(d, pat, 'Ash handpaws', 'mm')
    const fur = guide.materials[0].amount
    const metres = parseFloat(fur)
    const back = pat.pieces.find((p) => p.id === 'paw-back')!
    const ys = back.outline.map((q) => q[1])
    expect(metres * 1000).toBeGreaterThan(Math.max(...ys) - Math.min(...ys) + 2 * SA)
  })

  it('escapes change the steps and the gloves', () => {
    const beans = buildPawGuide({ ...d, escapes: { beans: ['thumb', 'second'], flip: false } }, buildHandpawPattern({ ...d, escapes: { beans: ['thumb', 'second'], flip: false } }, { seamAllowance: SA }), 'x', 'in')
    expect(beans.guide.steps.some((s) => s.title === 'Make the bean flaps')).toBe(true)
    expect(beans.guide.materials.find((m) => m.what.includes('gloves'))!.note).toContain('thumb and index fingers')
    const flip = buildPawGuide({ ...d, escapes: { beans: [], flip: true } }, buildHandpawPattern({ ...d, escapes: { beans: [], flip: true } }, { seamAllowance: SA }), 'x', 'in')
    expect(flip.guide.steps.some((s) => /flap/i.test(s.title))).toBe(true)
    expect(flip.guide.materials.find((m) => m.what.includes('gloves'))!.note).toMatch(/fingerless/i)
  })
})

/** A PDF's decompressed content streams, joined. */
function latin1Streams(bytes: Uint8Array): string {
  const text = Buffer.from(bytes).toString('latin1')
  const out: string[] = []
  const re = />>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    const end = text.indexOf('\nendstream', start)
    try {
      out.push(inflateSync(Buffer.from(bytes.subarray(start, end))).toString('latin1'))
    } catch {
      // an image stream
    }
  }
  return out.join('\n')
}

/** An in-memory Storage. */
class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, value)
  }
}

describe('handpaws in a project', () => {
  beforeEach(() => {
    globalThis.localStorage = new MemoryStorage()
  })

  it('round-trips the paws in the project file, and leaves them out when not started', () => {
    const paws = { ...defaultHandpaws(), pairing: 'indexMiddle' as const, padPuff: 9 }
    const file = JSON.parse(JSON.stringify(projectFile({ name: 'Ash', head: null, handpaws: paws, started: { handpaws: true } })))
    const p = readProject(file)
    expect(p.started.handpaws).toBe(true)
    expect(p.handpaws).toEqual(paws)
    const none = projectFile({ name: 'Ash', head: defaultDesign(), handpaws: paws, started: { head: true } })
    expect('handpaws' in none).toBe(false)
  })

  it("new paws take the head's colours; paw undo leaves the head alone", () => {
    const st = useStore.getState()
    st.newProject('Ash')
    st.openPiece('head')
    st.setColor('base', '#d9822b')
    st.openPiece('handpaws')
    expect(useStore.getState().piece).toBe('handpaws')
    expect(useStore.getState().handpaws.colors.fur).toBe('#d9822b')

    st.checkpoint()
    st.editPaws((x) => ({ ...x, padPuff: 11 }))
    expect(useStore.getState().handpaws.padPuff).toBe(11)
    st.undo()
    expect(useStore.getState().handpaws.padPuff).toBe(defaultHandpaws().padPuff)
    expect(useStore.getState().design.colors.base).toBe('#d9822b')
    st.redo()
    expect(useStore.getState().handpaws.padPuff).toBe(11)

    const file = currentProjectFile(useStore.getState())
    expect(file.handpaws!.padPuff).toBe(11)
    expect(file.head!.colors.base).toBe('#d9822b')
    // reopening the paws keeps them as they were
    st.openPiece('head')
    st.openPiece('handpaws')
    expect(useStore.getState().handpaws.padPuff).toBe(11)
  })
})
