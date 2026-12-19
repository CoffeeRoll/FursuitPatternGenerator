import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { buildRegions, pointInPoly, type HeadRegions, type Region } from '../src/model/regions'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { regionPile } from '../src/model/fur'
import { applyPick, describePick, findPiece, type PickTarget } from '../src/model/picking'

/** A point inside a piece (and not under a later piece), found on a grid over its bounds. */
function pointIn(regions: HeadRegions, r: Region): [number, number] {
  for (const poly of r.geom) {
    const ring = poly[0]
    const us = ring.map((p) => p[0])
    const vs = ring.map((p) => p[1])
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
    for (let i = 1; i < 30; i++)
      for (let j = 1; j < 30; j++) {
        const u = u0 + ((u1 - u0) * i) / 30
        const v = v0 + ((v1 - v0) * j) / 30
        if (pointInPoly(u, v, poly) && findPiece(regions, u, v)?.id === r.id) return [u, v]
      }
  }
  throw new Error(`no point in ${r.id}`)
}

function setup(d: Design = defaultDesign()) {
  const model = new HeadModel(d.params)
  return { model, d, regions: buildRegions(model, d) }
}

describe('click to edit: fur pieces', () => {
  it('a plain piece is edited on its own, on both sides, through a fill', () => {
    const { model, d, regions } = setup()
    const r = regions.fur.find((x) => !x.marking && x.side === 'L')!
    const [u, v] = pointIn(regions, r)
    const t: PickTarget = { kind: 'piece', u, v }
    const info = describePick(d, regions, t)!
    expect(info.scope).toBe('piece')
    expect(info.mirror).toBe(true)
    expect(info.color).toBe(r.color)
    expect(info.pile!.inherited).toBe(true)
    expect(info.scopes.map((s) => s.value)).toEqual(['piece', 'base'])

    const d2 = applyPick(d, regions, t, 'piece', { color: '#123456' })
    expect(d2.furLayout.fills).toHaveLength(1)
    expect(d2.furLayout.fills[0]).toMatchObject({ color: '#123456', pile: null, mirror: true })
    const r2 = buildRegions(model, d2)
    expect(findPiece(r2, u, v)!.color).toBe('#123456')
    expect(findPiece(r2, -u, v)!.color).toBe('#123456')
    expect(d2.colors.base).toBe(d.colors.base)

    // the pile on the same piece changes the same fill
    const d3 = applyPick(d2, r2, t, 'piece', { pile: 40 })
    expect(d3.furLayout.fills).toHaveLength(1)
    expect(d3.furLayout.fills[0].pile).toBe(40)
    const r3 = buildRegions(model, d3)
    expect(regionPile(d3, findPiece(r3, -u, v)!)).toBe(40)
    expect(describePick(d3, r3, t)!.reset).toBe('Reset piece')

    // reset: back to the base colour and pile
    const d4 = applyPick(d3, r3, t, 'piece', { reset: true })
    expect(d4.furLayout.fills).toHaveLength(0)
  })

  it('a pile-only change keeps the piece colour, and a fill with nothing left goes away', () => {
    const { model, d, regions } = setup()
    const r = regions.fur.find((x) => !x.marking && x.side === 'L')!
    const [u, v] = pointIn(regions, r)
    const t: PickTarget = { kind: 'piece', u, v }
    const d2 = applyPick(d, regions, t, 'piece', { pile: 12 })
    expect(d2.furLayout.fills[0]).toMatchObject({ color: null, pile: 12 })
    const r2 = buildRegions(model, d2)
    expect(findPiece(r2, u, v)!.color).toBe(r.color)
    // survives saving and loading
    expect(sanitizeDesign(JSON.parse(JSON.stringify(d2))).furLayout.fills[0].color).toBeNull()
    const d3 = applyPick(d2, r2, t, 'piece', { pile: null })
    expect(d3.furLayout.fills).toHaveLength(0)
  })

  it('a slider drag over regions that are a step behind changes one fill', () => {
    const { d, regions } = setup()
    const r = regions.fur.find((x) => !x.marking && x.side === 'L')!
    const [u, v] = pointIn(regions, r)
    const t: PickTarget = { kind: 'piece', u, v }
    let d2 = d
    for (const p of [20, 21, 22, 23]) {
      d2 = applyPick(d2, regions, t, 'piece', { pile: p })
      // what the card shows follows the design, not the old regions
      expect(describePick(d2, regions, t)!.pile!.value).toBe(p)
    }
    expect(d2.furLayout.fills).toHaveLength(1)
    expect(d2.furLayout.fills[0].pile).toBe(23)
  })

  it('turning off both sides keeps the change on the clicked side', () => {
    const { model, d, regions } = setup()
    const r = regions.fur.find((x) => !x.marking && x.side === 'L')!
    const [u, v] = pointIn(regions, r)
    const d2 = applyPick(d, regions, { kind: 'piece', u, v }, 'piece', { color: '#00ff00' })
    const r2 = buildRegions(model, d2)
    // now from the other side
    const right: PickTarget = { kind: 'piece', u: -u, v }
    expect(describePick(d2, r2, right)!.mirror).toBe(true)
    const d3 = applyPick(d2, r2, right, 'piece', { mirror: false })
    const r3 = buildRegions(model, d3)
    expect(findPiece(r3, -u, v)!.color).toBe('#00ff00')
    expect(findPiece(r3, u, v)!.color).toBe(r.color)
  })

  it('a marking piece changes the whole marking by default, or just itself', () => {
    const { model, d, regions } = setup()
    const r = regions.fur.find((x) => x.marking)!
    const [u, v] = pointIn(regions, r)
    const t: PickTarget = { kind: 'piece', u, v }
    const info = describePick(d, regions, t)!
    expect(info.scope).toBe('marking')
    expect(info.scopes.map((s) => s.value)).toEqual(['piece', 'marking'])
    const d2 = applyPick(d, regions, t, 'marking', { color: '#abcdef', pile: 30 })
    const m = d2.markings.find((x) => x.id === r.marking!.id)!
    expect(m.color).toBe('#abcdef')
    expect(m.pile).toBe(30)
    expect(d2.furLayout.fills).toHaveLength(0)
    // just this piece: a fill, the marking unchanged
    const d3 = applyPick(d, regions, t, 'piece', { color: '#fedcba' })
    expect(d3.markings).toEqual(d.markings)
    expect(findPiece(buildRegions(model, d3), u, v)!.color).toBe('#fedcba')
  })

  it('all base fur sets the head colour and pile', () => {
    const { d, regions } = setup()
    const r = regions.fur.find((x) => !x.marking)!
    const [u, v] = pointIn(regions, r)
    const d2 = applyPick(d, regions, { kind: 'piece', u, v }, 'base', { color: '#445566', pile: 33 })
    expect(d2.colors.base).toBe('#445566')
    expect(d2.fur.pile).toBe(33)
    expect(d2.furLayout.fills).toHaveLength(0)
    // a scope that does not fit the piece falls back to its default
    expect(describePick(d, regions, { kind: 'piece', u, v }, 'marking')!.scope).toBe('piece')
  })
})

describe('click to edit: other parts', () => {
  it('ears set the ear colours and piles, both ears at once', () => {
    const { d, regions } = setup()
    const outer = describePick(d, regions, { kind: 'ear', part: 'outer', side: 'left' })!
    expect(outer.pile!.inherited).toBe(true)
    expect(outer.pile!.value).toBe(d.fur.pile)
    const d2 = applyPick(d, regions, { kind: 'ear', part: 'outer', side: 'right' }, null, { color: '#111111', pile: 15 })
    expect(d2.colors.earOuter).toBe('#111111')
    expect(d2.earFur.back).toBe(15)
    const d3 = applyPick(d2, regions, { kind: 'ear', part: 'inner', side: 'left' }, null, { color: '#ffeeee', pile: 50 })
    expect(d3.colors.innerEar).toBe('#ffeeee')
    expect(d3.earFur.inner).toBe(50)
    expect(applyPick(d3, regions, { kind: 'ear', part: 'inner', side: 'left' }, null, { pile: null }).earFur.inner).toBeNull()
  })

  it('the border on the ear front is the back fur: same colour and pile as the ear backs', () => {
    const { d, regions } = setup()
    const rim = describePick(d, regions, { kind: 'ear', part: 'rim', side: 'left' })!
    expect(rim.title).toBe('Ear front border')
    expect(rim.detail).toMatch(/same fur as the ear backs/)
    expect(rim.color).toBe(d.colors.earOuter)
    // Painting or editing the border changes the ear backs too.
    const d2 = applyPick(d, regions, { kind: 'ear', part: 'rim', side: 'right' }, null, { color: '#222222', pile: 18 })
    expect(d2.colors.earOuter).toBe('#222222')
    expect(d2.earFur.back).toBe(18)
    expect(d2.colors.innerEar).toBe(d.colors.innerEar)
  })

  it('the ear fluff sets the tuft colour and pile, both ears at once', () => {
    const { d: d0, regions } = setup()
    const d = { ...d0, earFluff: { ...d0.earFluff, enabled: true } }
    const fluff = describePick(d, regions, { kind: 'ear', part: 'fluff', side: 'left' })!
    expect(fluff.title).toBe('Ear fluff')
    expect(fluff.color).toBe(d.earFluff.color)
    expect(fluff.pile!.value).toBe(d.earFluff.pile)
    expect(fluff.pile!.inherited).toBe(false)
    const d2 = applyPick(d, regions, { kind: 'ear', part: 'fluff', side: 'right' }, null, { color: '#ffffff', pile: 90 })
    expect(d2.earFluff).toEqual({ ...d.earFluff, color: '#ffffff', pile: 90 })
    expect(d2.colors).toEqual(d.colors)
    expect(d2.earFur).toEqual(d.earFur)
    // The pile stays within the tuft's limits.
    expect(applyPick(d, regions, { kind: 'ear', part: 'fluff', side: 'left' }, null, { pile: 1000 }).earFluff.pile).toBe(150)
  })

  it('hair, neck and nose', () => {
    const { d, regions } = setup()
    const hair = describePick(d, regions, { kind: 'hair' })!
    expect(hair.color).toBe(d.colors.base)
    expect(hair.reset).toBeNull()
    const d2 = applyPick(d, regions, { kind: 'hair' }, null, { color: '#ff0000', pile: 999 })
    expect(d2.hair.color).toBe('#ff0000')
    expect(d2.hair.pile).toBe(150)
    expect(applyPick(d2, regions, { kind: 'hair' }, null, { reset: true }).hair.color).toBeNull()
    expect(applyPick(d, regions, { kind: 'skirt' }, null, { color: '#00ff00' }).skirt.color).toBe('#00ff00')
    expect(applyPick(d, regions, { kind: 'nose' }, null, { color: '#222222' }).colors.nose).toBe('#222222')
    expect(describePick(d, regions, { kind: 'nose' })!.pile).toBeNull()
  })
})
