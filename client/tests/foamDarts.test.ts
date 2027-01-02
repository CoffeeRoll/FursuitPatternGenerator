import { describe, expect, it } from 'vitest'
import polygonClipping from 'polygon-clipping'
import { emptySeamEdit, sanitizeDesign, sanitizeFoamLayout, type Design, type FoamDart } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { evaluateDarts } from '../src/model/darts'
import { buildRegions, evaluateLayerSeams, mirrorPoly, pointInRing, type Region } from '../src/model/regions'
import { paramArea } from '../src/model/furSeams'
import { buildPattern, checkFurStaged, DART_LABEL_HALF_CHAR, DART_LABEL_HALF_HEIGHT } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

/**
 * Darts in the foam base: a thin wedge cut from the edge of a foam piece to a tip inside it, which the flattener
 * opens into a V. Tests on the toony raccoon's cheek, a piece that curves two ways.
 */
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

// One load: a preset load gives the markings fresh ids, which show in the fur pieces.
const RACCOON = loadStyledPresets('toony', 'classic').find((p) => p.id === 'raccoon')!.design

function raccoon(darts: FoamDart[]): Design {
  const d = structuredClone(RACCOON)
  d.features = { ...d.features, baseType: 'foam' }
  if (darts.length) d.foamLayout = { edits: {}, seams: [], darts }
  return d
}

/** From the back edge of the cheek (a corner of its outline) toward its middle. */
const cheekDart = (over: Partial<FoamDart> = {}): FoamDart => ({
  id: 'dart-a',
  points: [
    [2.476, 0.498],
    [1.937, 0.423],
  ],
  mirror: true,
  start: null,
  ...over,
})

const cheek = (list: Region[], side: 'L' | 'R') => list.find((r) => r.panelId === 'cheek' && r.side === side)!
const area = (r: Region) => r.geom.reduce((a, p) => a + paramArea(p), 0)

describe('foam darts', () => {
  const plain = raccoon([])
  const darted = raccoon([cheekDart()])
  const regPlain = buildRegions(designHead(plain), plain)
  const reg = buildRegions(designHead(darted), darted)

  it('cut a thin wedge from the edge: the piece stays one polygon with a slit', () => {
    const cuts = reg.dartCuts
    expect(cuts.map((c) => [c.regionId, c.mirrored, c.problem ?? null])).toEqual([
      ['cheek-L', false, null],
      ['cheek-R', true, null],
    ])
    for (const side of ['L', 'R'] as const) {
      const before = cheek(regPlain.foam, side)
      const after = cheek(reg.foam, side)
      expect(after.geom.length).toBe(before.geom.length)
      expect(after.geom[0].length).toBe(before.geom[0].length)
      // a sliver comes out: less than one per cent of the piece
      expect(area(after)).toBeLessThan(area(before))
      expect(area(after)).toBeGreaterThan(area(before) * 0.99)
    }
    expect(cuts[0].length).toBeGreaterThan(60)
  })

  it('open into a V in the flattened piece, lower its stretch and are labelled on both sides', () => {
    const p0 = buildPattern(plain, draft)
    const p1 = buildPattern(darted, draft)
    expect(p0.darts).toBeUndefined()
    expect(p1.darts).toHaveLength(1)
    const pd = p1.darts![0]
    expect(pd.piece).toBe('Cheek')
    expect(pd.quantity).toBe(2)
    // the slit is 1 mm wide at the edge on the head; flat, it opens to the V the curve needs
    expect(pd.darts[0].name).toBe('Dart 1')
    expect(pd.darts[0].opening).toBeGreaterThan(20)
    const piece = p1.pieces.find((p) => p.id === pd.pieceId)!
    const dartLabels = piece.labels.filter((l) => l.text === 'Dart 1: glue closed')
    expect(dartLabels).toHaveLength(2)
    // each label's level text box lies inside the piece, clear of its edges, the dart's sides included
    const ring = [piece.outline, ...piece.holes]
    for (const l of dartLabels) {
      expect(pointInRing(l.x, l.y, piece.outline)).toBe(true)
      const hw = l.text.length * DART_LABEL_HALF_CHAR
      const box = { x0: l.x - hw, x1: l.x + hw, y0: l.y - DART_LABEL_HALF_HEIGHT, y1: l.y + DART_LABEL_HALF_HEIGHT }
      // Liang-Barsky: does the segment a-b enter the box?
      const enters = (a: [number, number], b: [number, number]) => {
        let t0 = 0
        let t1 = 1
        const dx = b[0] - a[0]
        const dy = b[1] - a[1]
        for (const [p, q] of [[-dx, a[0] - box.x0], [dx, box.x1 - a[0]], [-dy, a[1] - box.y0], [dy, box.y1 - a[1]]]) {
          if (p === 0) {
            if (q < 0) return false
          } else if (p < 0) t0 = Math.max(t0, q / p)
          else t1 = Math.min(t1, q / p)
          if (t0 > t1) return false
        }
        return true
      }
      for (const r of ring) for (let i = 0; i < r.length; i++) expect(enters(r[i], r[(i + 1) % r.length]), `${l.text} crosses an edge`).toBe(false)
    }
    const plainPiece = p0.pieces.find((p) => p.group === 'foam' && p.name === 'Cheek')!
    // matching marks: two on each side of the dart
    expect(piece.notches.length - plainPiece.notches.length).toBe(4)
    // the foam pieces are the same pieces otherwise
    const foamNames = (p: typeof p0) => p.pieces.filter((x) => x.group === 'foam').map((x) => x.name).sort()
    expect(foamNames(p1)).toEqual(foamNames(p0))
    const s0 = checkFurStaged(plain, undefined, undefined, 'foam').check.pieces.find((p) => p.key.startsWith('cheek-L#'))!
    const s1 = checkFurStaged(darted, undefined, undefined, 'foam').check.pieces.find((p) => p.key.startsWith('cheek-L#'))!
    expect(s1.stretch).toBeLessThan(s0.stretch - 0.03)
  }, 120_000)

  it('lower the stretch against the same edited foam without the dart, and leave the other pieces as they were', () => {
    // an edit that changes nothing still puts the foam on the seam engine, as a dart does
    const engine: Design = { ...plain, foamLayout: { edits: { side: emptySeamEdit() }, seams: [], darts: [] } }
    const s0 = checkFurStaged(engine, undefined, undefined, 'foam').check.pieces
    const s1 = checkFurStaged(darted, undefined, undefined, 'foam').check.pieces
    const at = (list: typeof s0, k: string) => list.find((p) => p.key.startsWith(k))!
    expect(at(s1, 'cheek-L#').stretch).toBeLessThan(at(s0, 'cheek-L#').stretch - 0.03)
    for (const p of s1) if (!p.key.startsWith('cheek-')) expect(p.stretch, p.name).toBe(at(s0, p.key).stretch)
  }, 120_000)

  it('are glued closed in the guide before any foam piece is joined, and listed in the cutting checklist', () => {
    const p0 = buildPattern(plain, draft)
    const p1 = buildPattern(darted, draft)
    const g0 = buildGuide(plain, p0, 'x')
    const g1 = buildGuide(darted, p1, 'x')
    expect(g0.steps.some((s) => s.title === 'Close the darts')).toBe(false)
    expect(g0.cut.find((c) => c.title === 'Foam')!.note).not.toMatch(/Dart/)
    const at = g1.steps.findIndex((s) => s.title === 'Close the darts')
    const first = g1.steps.findIndex((s) => s.title === 'Start the foam base')
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThan(first)
    const step = g1.steps[at]
    const cheekPiece = p1.pieces.find((p) => p.group === 'foam' && p.name === 'Cheek')!
    expect(step.parts).toEqual([cheekPiece.id])
    expect(step.scene.fresh).toEqual([cheekPiece.id])
    expect(step.text[0]).toContain('Dart 1 of the Cheek (both pieces)')
    expect(g1.cut.find((c) => c.title === 'Foam')!.note).toContain('Darts: Cheek: Dart 1.')
    // the rest of the guide is the plain design's
    expect(g1.steps.filter((s) => s.title !== 'Close the darts').map((s) => s.title)).toEqual(g0.steps.map((s) => s.title))
  })

  it('a mirrored dart gives a mirrored pair; a one-sided dart gives two different pieces', () => {
    const l = cheek(reg.foam, 'L')
    const r = cheek(reg.foam, 'R')
    const xor = polygonClipping.xor(l.geom.map(mirrorPoly), r.geom)
    expect(xor.reduce((a, p) => a + paramArea(p), 0)).toBeLessThan(1e-6)

    const one = raccoon([cheekDart({ mirror: false })])
    const regOne = buildRegions(designHead(one), one)
    expect(regOne.dartCuts.map((c) => c.regionId)).toEqual(['cheek-L'])
    expect(area(cheek(regOne.foam, 'R'))).toBeCloseTo(area(cheek(regPlain.foam, 'R')), 3)
    const pat = buildPattern(one, draft)
    const names = pat.pieces.filter((p) => p.group === 'foam' && p.name.startsWith('Cheek')).map((p) => `${p.name} x${p.quantity}`)
    expect(names.sort()).toEqual(['Cheek (left) x1', 'Cheek (right) x1'])
  }, 120_000)

  it('never change a fur piece', () => {
    expect(JSON.stringify(reg.fur)).toBe(JSON.stringify(regPlain.fur))
    const fur = (d: Design) => JSON.stringify(buildPattern(d, draft).pieces.filter((p) => p.group === 'fur'))
    expect(fur(darted)).toBe(fur(plain))
  }, 120_000)

  it('a dart whose start seam is gone or hidden keeps its point; one away from any edge is not cut', () => {
    const model = designHead(darted)
    const seams = evaluateLayerSeams(model, darted, 'foam')
    const [gone] = evaluateDarts(seams, [cheekDart({ start: { seam: 'no-such-seam', t: 0.5 } })])
    expect(gone.start).toBeNull()
    expect(gone.pts[0]).toEqual([2.476, 0.498])
    const hiddenDesign = raccoon([cheekDart({ start: { seam: 'side', t: 0.5 } })])
    hiddenDesign.foamLayout!.edits = { side: { hidden: true, offsets: [], start: null, end: null, startOffset: null, endOffset: null } }
    const [hidden] = evaluateDarts(evaluateLayerSeams(model, hiddenDesign, 'foam'), hiddenDesign.foamLayout!.darts)
    expect(hidden.start).toBeNull()
    expect(hidden.pts[0]).toEqual([2.476, 0.498])

    // a dart left in the middle of the piece (its start 25 mm in from the edge) is reported, not cut
    const inner = raccoon([cheekDart({ points: [[2.1, 0.45], [1.937, 0.423]] })])
    const regInner = buildRegions(designHead(inner), inner)
    expect(regInner.dartCuts.map((c) => c.problem)).toEqual(['edge', 'edge'])
    expect(area(cheek(regInner.foam, 'L'))).toBeCloseTo(area(cheek(regPlain.foam, 'L')), 3)
  })

  it('each copy of a mirrored dart is judged on its own piece: a copy off any edge is not cut, never a closed hole', () => {
    // a one-sided foam seam across the left cheek, and a mirrored dart started on it: its copy on the right starts
    // in the middle of the right cheek, which has no such seam
    const d = raccoon([])
    const seam = { id: 'one', points: [[0.95, 0.48], [1.0, 0.62]] as [number, number][], closed: false, mirror: false, start: { seam: 'eyeLine', t: 0.5 }, end: { seam: 'jawBack', t: 0.7 } }
    const model = designHead(d)
    const layout = { edits: {}, seams: [seam], darts: [] as FoamDart[] }
    const one = evaluateLayerSeams(model, { ...d, foamLayout: layout }, 'foam').byId.get('one')!
    const mid = one.pts[Math.floor(one.pts.length / 2)]
    const dart: FoamDart = { id: 'asym', points: [[mid[0], mid[1]], [mid[0] + 0.25, mid[1] + 0.02]], mirror: true, start: { seam: 'one', t: 0.5 } }
    const withDart: Design = { ...d, foamLayout: { ...layout, darts: [dart] } }
    const before = buildRegions(model, { ...d, foamLayout: layout })
    const r = buildRegions(designHead(withDart), withDart)
    expect(r.dartCuts.map((c) => [c.mirrored, !!c.regionId, c.problem ?? null])).toEqual([
      [false, true, null],
      [true, false, 'edge'],
    ])
    // the right cheek is as it was: no closed hole
    const right = r.foam.filter((x) => x.panelId === 'cheek' && x.side === 'R')
    expect(right.map((x) => x.geom)).toEqual(before.foam.filter((x) => x.panelId === 'cheek' && x.side === 'R').map((x) => x.geom))
    const p = buildPattern(withDart, draft)
    expect(p.darts?.length).toBe(1)
    expect(p.darts![0].piece).toMatch(/\(left\)/)
  })

  it('a mirrored dart in a centre piece gives two darts told apart, each labelled on both sides and closed in the guide', () => {
    const plainStrip = regPlain.foam.find((x) => x.id === 'topStrip-C')!
    const ring = plainStrip.geom[0][0] as [number, number][]
    const st = ring.reduce((a, b) => (b[0] > a[0] ? b : a))
    const cx = ring.reduce((a, b) => a + b[0], 0) / ring.length
    const cy = ring.reduce((a, b) => a + b[1], 0) / ring.length
    const d = raccoon([{ id: 'cen', points: [[st[0], st[1]], [st[0] + (cx - st[0]) * 0.5 + 0.02, st[1] + (cy - st[1]) * 0.5]], mirror: true, start: null }])
    const r = buildRegions(designHead(d), d)
    expect(r.dartCuts.map((c) => [c.name, c.regionId])).toEqual([
      ['Dart 1 (left)', 'topStrip-C'],
      ['Dart 1 (right)', 'topStrip-C'],
    ])
    const p = buildPattern(d, draft)
    const strip = p.pieces.find((x) => x.group === 'foam' && x.name === 'Head top strip')!
    const labels = strip.labels.filter((l) => l.text.startsWith('Dart')).map((l) => l.text)
    expect(labels.sort()).toEqual(['Dart 1 (left): glue closed', 'Dart 1 (left): glue closed', 'Dart 1 (right): glue closed', 'Dart 1 (right): glue closed'])
    expect(p.darts).toHaveLength(1)
    expect(p.darts![0].darts.map((x) => x.name)).toEqual(['Dart 1 (left)', 'Dart 1 (right)'])
    for (const x of p.darts![0].darts) expect(x.opening).toBeGreaterThan(0)
    const step = buildGuide(d, p, 'x').steps.find((s) => s.title === 'Close the darts')!
    expect(step.text[0]).toContain('Dart 1 (left) and Dart 1 (right) of the Head top strip')
  })

  it('a dart that runs from its start into no piece is reported as outside, not as cutting its piece in two', () => {
    // from the eye opening's edge into the opening
    const eye = regPlain.eyes.L
    const c: [number, number] = [eye.reduce((a, p) => a + p[0], 0) / eye.length, eye.reduce((a, p) => a + p[1], 0) / eye.length]
    const e = eye[0] as [number, number]
    const d = raccoon([cheekDart({ points: [[e[0], e[1]], [e[0] + (c[0] - e[0]) * 0.9, e[1] + (c[1] - e[1]) * 0.9]] })])
    const r = buildRegions(designHead(d), d)
    expect(r.dartCuts.map((x) => x.problem)).toEqual(['outside', 'outside'])
  })

  it('sanitize gives a repeated dart id a new one', () => {
    const l = sanitizeFoamLayout({ edits: {}, seams: [], darts: [cheekDart(), cheekDart({ points: [[2.4, 0.5], [2.0, 0.45]] })] })!
    expect(l.darts).toHaveLength(2)
    expect(l.darts[0].id).toBe('dart-a')
    expect(l.darts[1].id).not.toBe('dart-a')
  })

  it('load, save and sanitize', () => {
    const layout = sanitizeFoamLayout({
      edits: {},
      seams: [],
      darts: [
        { id: 'd1', points: [[0.5, 0.4], [0.6, 0.45], [0.62, 0.5]], mirror: false, start: { seam: 'side', t: 0.3, flip: true } },
        { id: 'd2', points: [[0.5, 0.4]] }, // one point: dropped
        { points: [[0.1, 0.2], [0.2, 'x'], [0.3, 0.3]] }, // a bad point is dropped; mirror defaults on; an id is made
        'nonsense',
      ],
    })!
    expect(layout.darts).toHaveLength(2)
    expect(layout.darts[0]).toEqual({ id: 'd1', points: [[0.5, 0.4], [0.6, 0.45], [0.62, 0.5]], mirror: false, start: { seam: 'side', t: 0.3, flip: true } })
    expect(layout.darts[1].points).toEqual([[0.1, 0.2], [0.3, 0.3]])
    expect(layout.darts[1].mirror).toBe(true)
    expect(layout.darts[1].start).toBeNull()
    expect(layout.darts[1].id).toMatch(/^d/)
    // a layout with only darts is kept, and survives a save and load
    const saved = JSON.parse(JSON.stringify(darted))
    const loaded = sanitizeDesign(saved)
    expect(loaded.foamLayout).toEqual({ edits: {}, seams: [], darts: [cheekDart()] })
  })
})
