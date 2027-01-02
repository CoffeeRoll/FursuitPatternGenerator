import { describe, expect, it } from 'vitest'
import { defaultFoamLayout, type Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, openingPolys } from '../src/model/regions'
import { dartSideAt, dartToSpot, onFoamEdge } from '../src/model/darts'
import { seamsFromCut } from '../src/model/furSeams'
import { buildPattern, checkFurStaged, checkLimits, FOAM_STEEP_BEVEL, FOAM_STRETCH_LIMIT, steepBevels, stretchPct, type FurCheck } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

const raccoon = (): Design => {
  const d = structuredClone(loadStyledPresets('toony').find((p) => p.id === 'raccoon')!.design)
  d.features.baseType = 'foam'
  return d
}
const SPLIT = { autoSplit: 0.12, quality: 'draft' as const }
const foamCheck = (d: Design): FurCheck => {
  const { check, search } = checkFurStaged(d, SPLIT, undefined, 'foam')
  const cuts = search.map((s) => s()).filter((c) => !!c)
  return { ...check, cuts }
}

describe('foam check', () => {
  const d = raccoon()
  const check = foamCheck(d)
  const cheek = check.pieces.find((p) => p.name.startsWith('Cheek'))!

  it('measures the foam pieces on the foam mid-surface, as the pattern flattens them, with the foam limits', () => {
    expect(check.layer).toBe('foam')
    const flat = buildPattern(d, { seamAllowance: 6.35, quality: 'draft', autoSplit: 0 }).pieces.find((p) => p.group === 'foam' && p.name.startsWith('Cheek'))!
    expect(Math.abs(cheek.stretch - flat.stats.maxStretch)).toBeLessThan(0.005)
    const lim = checkLimits('foam')
    expect(lim.limit).toBe(FOAM_STRETCH_LIMIT)
    for (const p of check.pieces) {
      if (p.status === 'failed') continue
      const want = p.stretch > lim.limit ? 'stretch' : p.width < lim.narrow ? 'narrow' : p.stretch > lim.snug ? 'snug' : 'ok'
      expect(p.status, p.name).toBe(want)
    }
    expect(cheek.status).toBe('stretch')
    // no seam of the built-in foam needs a very steep bevel
    expect(check.bevels).toEqual([])
  }, 60_000)

  it('finds the cuts the pattern makes across too-curved foam pieces, and Keep as a seam divides the piece there', () => {
    const regions = buildRegions(designHead(d), d)
    const cut = check.cuts.find((c) => c.name.startsWith('Cheek'))!
    expect(cut).toBeTruthy()
    expect(regions.foam.some((r) => cut.key.startsWith(r.id + '#'))).toBe(true)
    let n = 0
    const seams = seamsFromCut(designHead(d), regions.foamSeams, cut.lines, () => `keep${n++}`, openingPolys(regions))
    expect(seams.length).toBeGreaterThan(0)
    for (const s of seams) {
      expect(s.mirror).toBe(cut.lines.length % 2 === 0)
      expect(s.start).not.toBeNull()
      expect(s.end).not.toBeNull()
    }
    const kept: Design = { ...d, foamLayout: { ...defaultFoamLayout(), seams } }
    const after = buildRegions(designHead(kept), kept)
    expect(after.foamDangling).toEqual([])
    expect(after.foam.length).toBeGreaterThan(regions.foam.length)
    // the fur is not touched
    expect(JSON.stringify(after.fur)).toBe(JSON.stringify(regions.fur))
    // the kept seam does the pattern's split: the cheek is no longer cut by the pattern
    expect(foamCheck(kept).cuts.some((c) => c.name === 'Cheek')).toBe(false)
  }, 120_000)

  it('adds a dart from the nearest edge to the worst spot of a too-curved piece, which lowers its stretch', () => {
    const model = designHead(d)
    const edited: Design = { ...d, foamLayout: { ...defaultFoamLayout(), edits: {} } }
    const regions = buildRegions(model, d)
    const r = regions.foam.find((x) => cheek.key.startsWith(x.id + '#'))!
    const poly = r.geom[Number(cheek.key.split('#')[1])]
    const dart = dartToSpot(model, regions.foamSeams, poly, cheek.hotspot, cheek.pair, 'dart1')!
    expect(dart).toBeTruthy()
    expect(dart.points[1]).toEqual([...cheek.hotspot])
    const withDart: Design = { ...edited, foamLayout: { ...defaultFoamLayout(), darts: [dart] } }
    const after = buildRegions(designHead(withDart), withDart)
    expect(after.dartCuts.length).toBeGreaterThan(0)
    expect(after.dartCuts.every((c) => !c.problem)).toBe(true)
    const st = checkFurStaged(withDart, undefined, undefined, 'foam').check.pieces.find((p) => p.name.startsWith('Cheek'))!
    expect(st.stretch).toBeLessThan(cheek.stretch)
  }, 120_000)
})

describe('Keep as a seam follows the cut', () => {
  // At the pattern's own quality these cuts have several lines: the cat's Muzzle side is cut twice from the nose
  // tip, the dragon's Brow across and then through the eye opening.
  const cases: [string, 'toony' | 'realistic', boolean, string][] = [
    ['cat', 'toony', true, 'Muzzle side'],
    ['dragon', 'realistic', false, 'Brow'],
  ]
  for (const [id, style, movingJaw, piece] of cases)
    it(`${style} ${id}${movingJaw ? ' with a moving jaw' : ''}: the ${piece} divides as the pattern divides it`, () => {
      const d = structuredClone(loadStyledPresets(style, 'classic').find((p) => p.id === id)!.design)
      d.features = { ...d.features, baseType: 'foam', movingJaw }
      const opts = { seamAllowance: 6.35, quality: 'normal' as const, autoSplit: 0.12 }
      const { check, search } = checkFurStaged(d, { autoSplit: 0.12, quality: 'normal' }, undefined, 'foam')
      const cut = search.map((s) => s()).find((c) => c?.name === piece)!
      expect(cut.lines.length).toBeGreaterThan(2)
      const model = designHead(d)
      const regions = buildRegions(model, d)
      let n = 0
      const seams = seamsFromCut(model, regions.foamSeams, cut.lines, () => `keep${n++}`, openingPolys(regions))
      expect(seams.length).toBeGreaterThan(0)
      // each seam lies on a line of the cut (constant u or v), ends included unless they go on across an opening
      const onCut = (p: [number, number]) => cut.lines.some((l) => [0, 1].some((k) => l.every((q) => Math.abs(q[k] - l[0][k]) < 1e-9) && Math.abs(p[k] - l[0][k]) < 1e-9))
      for (const s of seams) {
        expect(s.start).not.toBeNull()
        expect(s.end).not.toBeNull()
        expect(s.points.slice(0, -1).every(onCut), s.id).toBe(true)
      }
      const kept: Design = { ...d, foamLayout: { ...defaultFoamLayout(), seams } }
      const after = buildRegions(designHead(kept), kept)
      expect(after.foamDangling).toEqual([])
      // as many pieces as the pattern cuts the piece into, none worse than the pattern's worst part
      const parts = buildPattern(d, opts).pieces.filter((p) => p.group === 'foam' && p.name.startsWith(piece + ' · '))
      const own = after.foam.filter((r) => r.name.startsWith(piece) && r.side === 'L').flatMap((r) => r.geom)
      expect(own.length).toBe(parts.length)
      const before = check.pieces.find((p) => p.name === piece)!
      const worst = Math.max(...parts.map((p) => p.stats.maxStretch))
      const now = checkFurStaged(kept, undefined, undefined, 'foam').check.pieces.filter((p) => p.name.startsWith(piece))
      for (const p of now) expect(p.stretch, p.name).toBeLessThan(Math.min(before.stretch, worst + 0.05))
    }, 120_000)
})

describe('foam check details', () => {
  const d = raccoon()
  const model = designHead(d)
  const regions = buildRegions(model, d)

  it('shows a piece over the limit above the limit, never as the limit itself', () => {
    expect(stretchPct({ stretch: 0.1203, status: 'stretch' }, 'foam')).toBe(13)
    expect(stretchPct({ stretch: 0.135, status: 'stretch' }, 'foam')).toBe(14)
    expect(stretchPct({ stretch: 0.1196, status: 'snug' }, 'foam')).toBe(12)
    expect(stretchPct({ stretch: 0.1502, status: 'stretch' }, 'fur')).toBe(16)
    expect(stretchPct({ stretch: 0.1502, status: 'snug' }, 'foam')).toBe(15)
  })

  it('a dart starts only on an edge of a foam piece: the centre line inside the Head top strip is none', () => {
    const strip = regions.foam.find((r) => r.id === 'topStrip-C')!
    expect(strip).toBeTruthy()
    const ring = strip.geom[0][0]
    const vs = ring.map((p) => p[1])
    const vMid = (Math.min(...vs) + Math.max(...vs)) / 2
    expect(onFoamEdge(model, regions.foam, [0, vMid])).toBe(false)
    expect(onFoamEdge(model, regions.foam, [ring[3][0], ring[3][1]])).toBe(true)
  })

  it('a second dart to the new worst spot does not start on the slit of the first', () => {
    const check = foamCheck(d)
    const cheek = check.pieces.find((p) => p.name.startsWith('Cheek'))!
    const at = cheek.key.lastIndexOf('#')
    const piece = (rg: typeof regions) => rg.foam.find((x) => x.id === cheek.key.slice(0, at))!.geom[Number(cheek.key.slice(at + 1))]
    const first = dartToSpot(model, regions.foamSeams, piece(regions), cheek.hotspot, cheek.pair, 'dart1')!
    const one: Design = { ...d, foamLayout: { ...defaultFoamLayout(), darts: [first] } }
    const r1 = buildRegions(designHead(one), one)
    expect(r1.dartCuts.every((c) => !c.problem)).toBe(true)
    const cheek1 = checkFurStaged(one, undefined, undefined, 'foam').check.pieces.find((p) => p.key === cheek.key)!
    const second = dartToSpot(model, r1.foamSeams, piece(r1), cheek1.hotspot, cheek1.pair, 'dart2', r1.dartCuts)!
    expect(second).toBeTruthy()
    expect(dartSideAt(r1.dartCuts, second.points[0][0], second.points[0][1], 1e-4)).toBeNull()
    // it is cut on its own, without the first dart
    const two: Design = { ...d, foamLayout: { ...defaultFoamLayout(), darts: [second] } }
    const r2 = buildRegions(designHead(two), two)
    expect(r2.dartCuts.length).toBeGreaterThan(0)
    expect(r2.dartCuts.every((c) => !c.problem)).toBe(true)
  }, 120_000)

  it('flags a foam seam whose bevel reaches the limit, at its steepest spot on the seam', () => {
    const T = d.params.foamThickness
    const all = steepBevels(model, T, regions.foamSeams, 0)
    expect(all.length).toBeGreaterThan(0)
    const top = all.reduce((a, b) => (b.max > a.max ? b : a))
    expect(steepBevels(model, T, regions.foamSeams, top.max).map((b) => b.id)).toContain(top.id)
    expect(steepBevels(model, T, regions.foamSeams, top.max + 0.5).map((b) => b.id)).not.toContain(top.id)
    // the built-in raccoon foam stays under the foam's own limit
    expect(top.max).toBeLessThan(FOAM_STEEP_BEVEL)
    const seam = regions.foamSeams.seams.find((s) => s.id === top.id)!
    expect(top.pair).toBe(seam.mirror)
    const segD = (p: number[], a: number[], b: number[]) => {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])
    }
    const onSeam = Math.min(...seam.pts.slice(1).map((b, i) => segD(top.at, seam.pts[i], b)))
    expect(onSeam).toBeLessThan(1e-6)
  }, 60_000)
})
