import { describe, expect, it } from 'vitest'
import { defaultDesign, defaultFoamLayout, sanitizeDesign, type Design, type FurSeam } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, evaluateLayerSeams, markingGeoms } from '../src/model/regions'
import { blankEdits, MARK_PREFIX, paramArea, usesMarks, type UV } from '../src/model/furSeams'
import { colourSeamsOf } from '../src/model/colourSeams'
import { pointInPoly } from '../src/model/paramPath'
import { fillsOn, furPieceRows, keptName, withPieceName } from '../src/model/pieceNames'
import { arrangeFoamSeams, autoFoamSeams } from '../src/pattern/arrangeFoam'
import { checkFurStaged } from '../src/pattern/buildPattern'

/** A design (the default one has a lower face marking) with these drawn fur seams. */
function withSeams(seams: FurSeam[], d: Design): Design {
  return sanitizeDesign({ ...d, furLayout: { ...d.furLayout, seams } })
}

/**
 * A seam across the plain part of the left cheek that starts and ends on the edge of the lower face marking: its
 * ends at two points of that colour edge, its middle pushed away from the marking into the plain cheek.
 */
function cheekSeam(d: Design, attached: boolean): FurSeam {
  const model = designHead(d)
  const regions = buildRegions(model, d)
  const edge = colourSeamsOf(regions).find((c) => c.kind === 'colour' && c.regions.some((r) => r.id === 'cheek-L'))!
  const mk = edge.regions.find((r) => r.marking)!.marking!
  const plain = regions.fur.find((r) => r.id === 'cheek-L')!
  const n = edge.pts.length
  const a = edge.pts[Math.floor(n * 0.25)]
  const b = edge.pts[Math.floor(n * 0.75)]
  const mid: UV = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  // push the middle into the plain cheek
  let m: UV = mid
  for (const k of [0.15, 0.25, 0.35]) {
    for (const dir of [1, -1]) {
      const c: UV = [mid[0] + dir * k, mid[1] - dir * 0.05]
      if (plain.geom.some((p) => pointInPoly(c[0], c[1], p))) {
        m = c
        break
      }
    }
    if (m !== mid) break
  }
  const end = attached ? { seam: `${MARK_PREFIX}${mk.id}`, t: 0 } : null
  return { id: 'sMark', points: [a, m, b], mirror: true, closed: false, start: end, end }
}

describe('seams ending on a colour edge', () => {
  const base = defaultDesign()
  const before = buildRegions(designHead(base), base)

  it('splits the piece between the colour edge and the seam', () => {
    const loose = withSeams([cheekSeam(base, false)], base)
    const r0 = buildRegions(designHead(loose), loose)
    // with free ends the seam divides nothing
    expect(r0.danglingSeams).toContain('sMark')
    expect(r0.fur.length).toBe(before.fur.length)

    const d = withSeams([cheekSeam(base, true)], base)
    expect(usesMarks(d.furLayout)).toBe(true)
    const r = buildRegions(designHead(d), d)
    expect(r.furLayoutFailed).toBe(false)
    expect(r.danglingSeams).toEqual([])
    // the plain cheek is now two pieces on each side; the lower face's pieces are as before
    // (the two are told apart by a position word: "Cheek · front", "Cheek · back")
    const plainL = r.fur.filter((x) => x.side === 'L' && x.panelId.startsWith('cheek') && !x.marking).flatMap((x) => x.geom)
    const plainL0 = before.fur.filter((x) => x.side === 'L' && x.panelId.startsWith('cheek') && !x.marking).flatMap((x) => x.geom)
    expect(plainL.length).toBe(plainL0.length + 1)
    const marked = (rg: typeof r) => rg.fur.filter((x) => x.marking).map((x) => `${x.name}:${x.geom.length}`).sort()
    expect(marked(r).length).toBe(marked(before).length)
    // the marking's pieces keep their names (no position word from the extra face)
    for (const x of r.fur.filter((q) => q.marking)) expect(x.name).toMatch(/· Lower face$/)
    // the same area is covered
    const total = (rg: typeof r) => rg.fur.reduce((a, x) => a + x.geom.reduce((b, p) => b + paramArea(p), 0), 0)
    expect(total(r)).toBeCloseTo(total(before), 3)
  })

  it('keeps the end on the edge as the marking changes', () => {
    const seam = cheekSeam(base, true)
    const d0 = withSeams([seam], base)
    const mk = d0.markings[0]
    const d = sanitizeDesign({ ...d0, markings: [{ ...mk, size: Math.min(1, (mk.size ?? 0.5) + 0.1) }] })
    const model = designHead(d)
    const lay = evaluateLayerSeams(model, d, 'fur')
    const s = lay.byId.get('sMark')!
    expect(s.start?.seam).toBe(`${MARK_PREFIX}${mk.id}`)
    // the evaluated end lies on the marking's outline
    const g = markingGeoms(model, d).get(mk.id)!
    const onEdge = (p: UV) =>
      Math.min(
        ...g.flatMap((poly) => poly.flatMap((ring) => ring.map((q) => Math.hypot((q[0] - p[0]) * 0.35, q[1] - p[1])))),
      )
    expect(onEdge(s.pts[0])).toBeLessThan(0.01)
    expect(onEdge(s.pts[s.pts.length - 1])).toBeLessThan(0.01)
    const r = buildRegions(model, d)
    expect(r.danglingSeams).toEqual([])
  })

  it('lets go of the edge when the marking is turned off', () => {
    const d0 = withSeams([cheekSeam(base, true)], base)
    const d = sanitizeDesign({ ...d0, markings: d0.markings.map((m) => ({ ...m, enabled: false })) })
    const r = buildRegions(designHead(d), d)
    expect(r.furLayoutFailed).toBe(false)
    expect(r.danglingSeams).toContain('sMark')
  })

  it('keeps colour-edge ends through a save', () => {
    const d = withSeams([cheekSeam(base, true)], base)
    const again = sanitizeDesign(JSON.parse(JSON.stringify(d)))
    expect(again.furLayout.seams[0].start).toEqual(d.furLayout.seams[0].start)
  })
})

describe('piece names', () => {
  const d = defaultDesign()
  const regions = buildRegions(designHead(d), d)
  const rows = furPieceRows(regions.fur)

  it('lists every fur piece once, pairs as one row', () => {
    const count = regions.fur.reduce((a, r) => a + r.geom.length, 0)
    expect(rows.reduce((a, r) => a + (r.pair ? 2 : 1), 0)).toBe(count)
    for (const r of rows) expect(pointInPoly(r.at[0], r.at[1], r.poly)).toBe(true)
  })

  it('names a piece (both sides of a pair) and takes the name back', () => {
    const row = rows.find((r) => r.pair && r.name === 'Cheek')!
    const fills = withPieceName(d.furLayout.fills, row.poly, row.at, 'Left cheek fluff base', row.pair, () => 'fN')
    expect(fills).toHaveLength(1)
    const named = sanitizeDesign({ ...d, furLayout: { ...d.furLayout, fills } })
    const r2 = buildRegions(designHead(named), named)
    const hits = r2.fur.filter((r) => r.name === 'Left cheek fluff base')
    expect(hits.map((r) => r.side).sort()).toEqual(['L', 'R'])
    // the colour stays the piece's own
    for (const h of hits) expect(h.color).toBe(regions.fur.find((r) => r.id === 'cheek-L')!.color)
    // the list shows it as named, still one pair
    const rows2 = furPieceRows(r2.fur)
    const row2 = rows2.find((r) => r.name === 'Left cheek fluff base')!
    expect(row2.named).toBe(true)
    expect(row2.pair).toBe(true)
    // clearing the name removes the name-only fill
    expect(withPieceName(fills, row2.poly, row2.at, null, true, () => 'x')).toEqual([])
  })

  it('puts the name on a painted piece’s own fill, and painting keeps it', () => {
    const row = rows.find((r) => r.name === 'Brow')!
    const painted = [{ id: 'f1', u: row.at[0], v: row.at[1], color: '#112233', mirror: true, pile: null }]
    const fills = withPieceName(painted, row.poly, row.at, 'Forehead', row.pair, () => 'fN')
    expect(fills).toEqual([{ ...painted[0], name: 'Forehead' }])
    expect(keptName(fillsOn(fills, row.poly))).toBe('Forehead')
    // the name goes, the paint stays
    expect(withPieceName(fills, row.poly, row.at, null, row.pair, () => 'x')).toEqual(painted)
  })

  it('cleans names when a design is loaded', () => {
    const named = sanitizeDesign({
      ...d,
      furLayout: {
        ...d.furLayout,
        seams: [{ id: 's1', points: [[0.5, 0.2], [0.6, 0.3]], mirror: true, closed: false, start: null, end: null, name: '  My   seam ' }],
        fills: [{ id: 'f1', u: 0.5, v: 0.3, color: null, mirror: true, pile: null, name: 'x'.repeat(80) }],
      },
    })
    expect(named.furLayout.seams[0].name).toBe('My seam')
    expect(named.furLayout.fills[0].name).toHaveLength(40)
    const blankName = sanitizeDesign({ ...d, furLayout: { ...d.furLayout, fills: [{ id: 'f1', u: 0.5, v: 0.3, color: '#ffffff', mirror: true, pile: null, name: '   ' }] } })
    expect('name' in blankName.furLayout.fills[0]).toBe(false)
  })

  it('names drawn seams in the seam list', () => {
    const nd = withSeams([{ ...cheekSeam(d, true), name: 'Cheek split' }], d)
    const lay = evaluateLayerSeams(designHead(nd), nd, 'fur')
    expect(lay.byId.get('sMark')!.name).toBe('Cheek split')
  })
})

describe('starting the seams from scratch', () => {
  it('leaves one fur piece (and the lip line with a moving jaw)', () => {
    for (const movingJaw of [false, true]) {
      const d0 = defaultDesign()
      const d = sanitizeDesign({ ...d0, markings: [], features: { ...d0.features, movingJaw }, furLayout: { edits: blankEdits(), seams: [], fills: [] } })
      const model = designHead(d)
      const lay = evaluateLayerSeams(model, d, 'fur')
      expect(lay.seams.filter((s) => !s.hidden).map((s) => s.id)).toEqual(movingJaw ? ['lip'] : [])
      const r = buildRegions(model, d)
      expect(r.furLayoutFailed).toBe(false)
      if (!movingJaw) expect(r.fur.reduce((a, x) => a + x.geom.length, 0)).toBe(1)
    }
  })

  it('splits the head in two with one seam down the centre line', () => {
    const d0 = defaultDesign()
    const centre: FurSeam = {
      id: 'c',
      points: [
        [0, 0],
        [0, 1],
      ],
      mirror: false,
      closed: false,
      start: { seam: '@front', t: 0.5 },
      end: { seam: '@back', t: 0.5 },
    }
    const d = sanitizeDesign({ ...d0, markings: [], furLayout: { edits: blankEdits(), seams: [centre], fills: [] } })
    const r = buildRegions(designHead(d), d)
    expect(r.danglingSeams).toEqual([])
    expect(r.fur.map((x) => x.side).sort()).toEqual(['L', 'R'])
  })
})

describe('arrange foam seams for less curve', () => {
  it('moves the foam seams so the most curved piece is flatter, keeping the same pieces', { timeout: 120000 }, () => {
    const d = defaultDesign()
    const before = checkFurStaged(d, undefined, undefined, 'foam').check
    const res = arrangeFoamSeams(d, { maxTries: 60 })
    expect(res.improved).toBe(true)
    // the starting stretch is the one the check shows
    expect(res.startWorst).toBeCloseTo(Math.max(...before.pieces.map((p) => p.stretch)), 3)
    expect(res.worst).toBeLessThan(res.startWorst - 0.01)
    // what the search found is what the check (and the pattern) gets once it is applied, saved and loaded again
    const arranged = sanitizeDesign(JSON.parse(JSON.stringify({ ...d, foamLayout: res.layout })))
    const after = checkFurStaged(arranged, undefined, undefined, 'foam').check
    expect(Math.max(...after.pieces.map((p) => p.stretch))).toBeCloseTo(res.worst, 3)
    expect(after.pieces.length).toBe(before.pieces.length)
    expect(after.pieces.every((p) => p.status !== 'failed' && p.width >= 20)).toBe(true)
    // the mouth line and the fur stay as they were
    expect(res.layout.edits.mouth?.offsets.flat().every((x) => x === 0) ?? true).toBe(true)
    expect(arranged.furLayout).toEqual(d.furLayout)
  })

  it('reports progress and keeps the layout when nothing helps', () => {
    const d = defaultDesign()
    const seen: number[] = []
    const res = arrangeFoamSeams(d, { maxTries: 3, target: 1, onProgress: (p) => seen.push(p.tries) })
    // already flatter than the target: it stops at once with the layout it was given
    expect(res.improved).toBe(false)
    expect(res.layout).toEqual(d.foamLayout ?? defaultFoamLayout())
    expect(seen.length).toBeGreaterThan(0)
  })
})

describe('auto seams for the foam base', () => {
  it('lays out the foam seams and adds darts where pieces are still too curved', { timeout: 180000 }, () => {
    const d = defaultDesign()
    const before = checkFurStaged(d, undefined, undefined, 'foam').check
    const phases: string[] = []
    const res = autoFoamSeams(d, { maxTries: 40, onProgress: (p) => phases.push(p.phase) })
    expect(res.improved).toBe(true)
    expect(res.worst).toBeLessThan(res.startWorst - 0.03)
    expect(phases).toContain('seams')
    expect(phases).toContain('darts')
    expect(phases[phases.length - 1]).toBe('done')
    // darts were added, each cut on its piece (both sides of a mirrored one), and the pieces are the same pieces
    expect(res.layout.darts.length).toBeGreaterThan(0)
    expect(res.darts).toBe(res.layout.darts.reduce((n, x) => n + (x.mirror ? 2 : 1), 0))
    expect(res.pieces).toBe(res.startPieces)
    const arranged = sanitizeDesign(JSON.parse(JSON.stringify({ ...d, foamLayout: res.layout })))
    const regions = buildRegions(designHead(arranged), arranged)
    expect(regions.dartCuts.length).toBe(res.darts)
    expect(regions.dartCuts.every((c) => c.regionId && !c.problem)).toBe(true)
    // what it reports is what the check (and the pattern) gets once applied, saved and loaded again
    const after = checkFurStaged(arranged, undefined, undefined, 'foam').check
    expect(Math.max(...after.pieces.map((p) => p.stretch))).toBeCloseTo(res.worst, 3)
    expect(after.pieces.length).toBe(before.pieces.length)
    expect(after.pieces.every((p) => p.status !== 'failed' && p.width >= 20)).toBe(true)
    expect(arranged.furLayout).toEqual(d.furLayout)
  })

  it('keeps the seams you drew when asked to only move them', { timeout: 120000 }, () => {
    const d = defaultDesign()
    const loop: FurSeam = {
      id: 'patch1',
      points: [
        [1.2, 0.62],
        [1.5, 0.62],
        [1.5, 0.72],
        [1.2, 0.72],
      ],
      mirror: true,
      closed: true,
      start: null,
      end: null,
    }
    const mine = sanitizeDesign({ ...d, foamLayout: { edits: {}, seams: [loop], darts: [] } })
    const res = autoFoamSeams(mine, { from: 'mine', darts: false, maxTries: 20 })
    expect(res.layout.seams.map((s) => s.id)).toEqual(['patch1'])
    expect(res.layout.darts).toEqual([])
    expect(res.pieces).toBe(res.startPieces)
  })
})
