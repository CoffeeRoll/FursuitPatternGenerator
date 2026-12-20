import { describe, expect, it } from 'vitest'
import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import { emptySeamEdit, sanitizeDesign, type Design, type FoamLayout, type FurLayout } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, evaluateLayerSeams, type HeadRegions } from '../src/model/regions'
import { paramArea, polyAt } from '../src/model/furSeams'
import { buildPattern, type PatternResult } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

/**
 * The foam base has a seam layout of its own (design.foamLayout), edited apart from the fur's: editing the foam
 * seams never changes a fur piece, and editing the fur seams, the fur colours or the markings never changes a
 * foam piece. A design without a foam layout keeps the built-in foam pieces (see foamBaseline.test.ts).
 */
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

function all(): { name: string; design: Design }[] {
  const out: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const p of loadStyledPresets(style))
      for (const movingJaw of [false, true]) {
        const design = structuredClone(p.design)
        design.features = { ...design.features, baseType: 'foam', movingJaw }
        out.push({ name: `${style}/${p.id}${movingJaw ? '+jaw' : ''}`, design })
      }
  return out
}

const regionsOf = (d: Design): HeadRegions => buildRegions(designHead(d), d)

/** A seam across the back of the head, from the top strip to the side seam (on a fur or foam layout). */
function backSeam(d: Design, layer: 'fur' | 'foam', id: string) {
  const lay = evaluateLayerSeams(designHead(d), d, layer)
  const a = polyAt(lay.byId.get('topStrip')!.pts, 0.75)
  const b = polyAt(lay.byId.get('side')!.pts, 0.6)
  return {
    id,
    points: [a, [(a[0] + b[0]) / 2 + 0.2, (a[1] + b[1]) / 2], b] as [number, number][],
    mirror: true,
    closed: false,
    start: { seam: 'topStrip', t: 0.75 },
    end: { seam: 'side', t: 0.6 },
  }
}

/** Foam edits of every kind: a built-in seam moved, one removed, and a seam drawn. */
function foamEdited(d: Design): Design {
  const foamLayout: FoamLayout = {
    edits: {
      side: { ...emptySeamEdit(), offsets: [[0, 0.03], [0, 0.04], [0, 0.03]] },
      eyeLine: { ...emptySeamEdit(), hidden: true },
    },
    seams: [backSeam(d, 'foam', 'foam1')],
    darts: [],
  }
  return sanitizeDesign({ ...d, foamLayout })
}

/** Fur edits of every kind (a seam moved, one removed, one drawn, a fill), and the markings changed. */
function furEdited(d: Design): Design {
  const furLayout: FurLayout = {
    edits: {
      side: { ...emptySeamEdit(), offsets: [[0, -0.03], [0, -0.04], [0, -0.03]] },
      muzzleTop: { ...emptySeamEdit(), hidden: true },
    },
    seams: [backSeam(d, 'fur', 'fur1')],
    fills: [{ id: 'fill1', u: 1.2, v: 0.5, color: '#3355aa', mirror: true, pile: 30 }],
  }
  const markings = d.markings.map((m, i) => (i === 0 ? { ...m, size: Math.min(1, m.size + 0.2), color: '#aa2211' } : m)).slice(0, Math.max(1, d.markings.length - 1))
  return sanitizeDesign({ ...d, furLayout, markings, colors: { ...d.colors, base: '#556677' } })
}

const furPart = (r: PatternResult) => JSON.stringify([r.pieces.filter((p) => p.group !== 'foam'), r.seams.filter((s) => s.group !== 'foam')])
const foamPart = (r: PatternResult) => JSON.stringify([r.pieces.filter((p) => p.group === 'foam'), r.seams.filter((s) => s.group === 'foam')])

describe('the foam layout in a saved design', () => {
  it('is left out when it has only the built-in seams, and its edits, seams and darts are kept', () => {
    for (const { design } of all()) expect('foamLayout' in sanitizeDesign(structuredClone(design))).toBe(false)
    const d = all()[0].design
    expect('foamLayout' in sanitizeDesign({ ...d, foamLayout: { edits: {}, seams: [], darts: [] } })).toBe(false)
    const junk = { seams: [{ points: [[0, 0]] }, { points: 'x' }], darts: [{ points: [[0.1, 0.5]] }, { points: 'x' }, null], fills: [{ u: 0, v: 0.5 }] }
    expect('foamLayout' in sanitizeDesign({ ...d, foamLayout: junk })).toBe(false)
    const kept = sanitizeDesign({
      ...d,
      foamLayout: {
        edits: { side: { hidden: true } },
        seams: [{ id: 's1', points: [[0.5, 0.4], [0.6, 0.5]], start: { seam: 'side', t: 2 } }],
        darts: [{ id: 'd1', points: [[0.5, 0.4], [0.55, 0.45]], start: { seam: 'side', t: 0.3 } }, { points: [[0.2, 0.2], [0.3, 0.3]], mirror: false }],
        fills: [{ u: 0, v: 0.5, color: '#ff0000' }],
      },
    })
    expect(kept.foamLayout).toEqual({
      edits: { side: { ...emptySeamEdit(), hidden: true } },
      seams: [{ id: 's1', points: [[0.5, 0.4], [0.6, 0.5]], mirror: true, closed: false, start: { seam: 'side', t: 1 }, end: null }],
      darts: [
        { id: 'd1', points: [[0.5, 0.4], [0.55, 0.45]], mirror: true, start: { seam: 'side', t: 0.3 } },
        { id: kept.foamLayout!.darts[1].id, points: [[0.2, 0.2], [0.3, 0.3]], mirror: false, start: null },
      ],
    })
  })

  it('starts from the same built-in seams as the fur, the moving jaw\'s lip line fixed in both and its jaw back in the foam', () => {
    for (const { name, design } of all().slice(0, 4)) {
      const model = designHead(design)
      const fur = evaluateLayerSeams(model, design, 'fur')
      const foam = evaluateLayerSeams(model, design, 'foam')
      const jaw = design.features.movingJaw
      // with a moving jaw the foam's jaw back (the hinge side of the jaw cut) is fixed too; the fur's stays editable
      const furKinds = fur.seams.map((s) => [s.id, jaw && s.id === 'jawBack' ? 'fixed' : s.kind, s.pts])
      expect(foam.seams.map((s) => [s.id, s.kind, s.pts]), name).toEqual(furKinds)
      expect(foam.byId.get('lip')?.kind ?? null, name).toBe(jaw ? 'fixed' : null)
      expect(foam.byId.get('jawBack')?.kind, name).toBe(jaw ? 'fixed' : 'builtin')
    }
  })
})

describe('foam pieces from the foam layout', () => {
  it('an edit that changes no seam gives the built-in foam pieces again (to a few square millimetres)', () => {
    let worst = 0
    for (const { name, design } of all()) {
      const before = regionsOf(design).foam
      const d = sanitizeDesign({ ...design, foamLayout: { edits: { side: emptySeamEdit() }, seams: [], darts: [] } })
      expect(d.foamLayout, name).toBeDefined()
      const r = regionsOf(d)
      expect(r.foamLayoutFailed, name).toBe(false)
      expect(r.foam.map((x) => `${x.id} ${x.name}`).sort(), name).toEqual(before.map((x) => `${x.id} ${x.name}`).sort())
      for (const x of r.foam) {
        const y = before.find((q) => q.id === x.id)!
        const xor = polygonClipping.xor(x.geom, y.geom) as MultiPolygon
        const diff = xor.reduce((a, p) => a + paramArea(p), 0)
        worst = Math.max(worst, diff)
        // The head's parameter map is 2 pi in area for some 0.2 m^2 of head: 1e-4 is about 3 mm^2, a sliver
        // along an edge where the traced seams and the panel outlines differ by a fraction of a millimetre.
        expect(diff, `${name} ${x.id}`).toBeLessThan(1e-4)
      }
    }
    expect(worst).toBeLessThan(1e-4)
  }, 300_000)

  it('foam edits never change a fur piece, and fur, colour and marking edits never change a foam piece', () => {
    for (const { name, design } of all()) {
      const base = regionsOf(design)
      const foam = regionsOf(foamEdited(design))
      expect(foam.foamLayoutFailed, name).toBe(false)
      expect(foam.foamDangling, name).toEqual([])
      expect(foam.foam, name).not.toEqual(base.foam)
      expect(foam.fur, name).toEqual(base.fur)
      expect(foam.furSeams.seams, name).toEqual(base.furSeams.seams)
      expect(foam.danglingSeams, name).toEqual(base.danglingSeams)

      const fur = regionsOf(furEdited(design))
      expect(fur.fur, name).not.toEqual(base.fur)
      expect(fur.foam, name).toEqual(base.foam)
      expect(fur.foamSeams.seams, name).toEqual(base.foamSeams.seams)
    }
  }, 300_000)

  it('the moving jaw\'s cut (lip line and hinge) stays a foam seam whatever the foam layout says', () => {
    const jawEdits = (hidden: boolean) => ({
      lip: { ...emptySeamEdit(), hidden, offsets: [[0.2, 0.1]] as [number, number][] },
      jawBack: { ...emptySeamEdit(), hidden, offsets: [[0, 0.05], [0, 0.06], [0, 0.05]] as [number, number][] },
    })
    for (const { name, design } of all().filter((x) => x.design.features.movingJaw).slice(0, 6))
      for (const hidden of [true, false]) {
        const base = regionsOf(design)
        const d = sanitizeDesign({ ...design, foamLayout: { edits: jawEdits(hidden), seams: [], darts: [] } })
        const r = regionsOf(d)
        for (const id of ['lip', 'jawBack']) {
          const s = r.foamSeams.byId.get(id)!
          expect(s.pts, `${name} ${id}`).toEqual(base.foamSeams.byId.get(id)!.pts)
          expect([s.kind, s.hidden], `${name} ${id}`).toEqual(['fixed', false])
          // the editor shows the same fixed seam
          expect(evaluateLayerSeams(designHead(d), d, 'foam').byId.get(id)!.kind, `${name} ${id}`).toBe('fixed')
        }
        expect(r.foam.map((x) => x.id).sort(), name).toEqual(base.foam.map((x) => x.id).sort())
      }
    // The fur keeps its editable jaw back.
    const jawed = all().find((x) => x.design.features.movingJaw)!.design
    expect(evaluateLayerSeams(designHead(jawed), jawed, 'fur').byId.get('jawBack')!.kind).toBe('builtin')
    // In the pattern and the guide the jaw is still cut off at its hinge and built on its own.
    const pick = all().find((x) => x.name === 'toony/raccoon+jaw')!.design
    const d = sanitizeDesign({ ...pick, foamLayout: { edits: jawEdits(true), seams: [], darts: [] } })
    const r = buildPattern(d, draft)
    expect(JSON.stringify(r.pieces.filter((p) => p.group === 'foam'))).toContain('Jaw back · hinge')
    const steps = buildGuide(d, r, 'x').steps
    expect(steps.find((s) => s.title === 'Build the moving jaw')?.parts.length).toBeGreaterThan(0)
  }, 180_000)

  it('a foam seam across the moving jaw leaves both halves on the jaw, cut at the hinge and built on their own', () => {
    const design = all().find((x) => x.name === 'toony/raccoon+jaw')!.design
    const lay = evaluateLayerSeams(designHead(design), design, 'foam')
    const a = polyAt(lay.byId.get('lip')!.pts, 0.75)
    const b = polyAt(lay.byId.get('jawBack')!.pts, 0.5)
    const cross = {
      id: 'cross',
      points: [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b] as [number, number][],
      mirror: true,
      closed: false,
      start: { seam: 'lip', t: 0.75 },
      end: { seam: 'jawBack', t: 0.5 },
    }
    const d = sanitizeDesign({ ...design, foamLayout: { edits: {}, seams: [cross], darts: [] } })
    const r = buildPattern(d, draft)
    const jawPieces = r.pieces.filter((p) => p.group === 'foam' && p.name.startsWith('Lower jaw'))
    expect(jawPieces.length).toBeGreaterThanOrEqual(2)
    expect(r.jawFoam?.slice().sort()).toEqual(jawPieces.map((p) => p.id).sort())
    expect(JSON.stringify(jawPieces)).toContain('Jaw back · hinge')
    expect(JSON.stringify(jawPieces)).not.toContain('Jaw opening')
    const steps = buildGuide(d, r, 'x').steps
    expect(steps.find((s) => s.title === 'Build the moving jaw')?.parts.slice().sort()).toEqual(jawPieces.map((p) => p.id).sort())
    for (const s of steps.filter((s) => s.title === 'Build up the foam base' || s.title === 'Start the foam base'))
      for (const p of jawPieces) expect(s.parts, s.title).not.toContain(p.id)
  }, 120_000)

  it('the pattern and the guide follow the foam layout, and the fur pattern stays as it was', () => {
    const pick = all().filter((x) => ['toony/raccoon', 'toony/fox+jaw', 'realistic/wolf'].includes(x.name))
    expect(pick.length).toBe(3)
    for (const { name, design } of pick) {
      const base = buildPattern(design, draft)
      const foam = buildPattern(foamEdited(design), draft)
      const fur = buildPattern(furEdited(design), draft)
      expect(furPart(foam), name).toBe(furPart(base))
      expect(foamPart(fur), name).toBe(foamPart(base))
      expect(foamPart(foam), name).not.toBe(foamPart(base))
      // The drawn foam seam cuts the back of the head in two, and the guide glues the new pieces.
      const backs = foam.pieces.filter((p) => p.group === 'foam' && p.name.startsWith('Back of head'))
      expect(backs.length, name).toBeGreaterThanOrEqual(2)
      const guide = JSON.stringify(buildGuide(foamEdited(design), foam, name).steps)
      for (const p of backs) expect(guide, `${name} ${p.name}`).toContain(p.name)
      expect(foam.seams.filter((s) => s.group === 'foam' && s.bevel).length, name).toBeGreaterThan(0)
    }
  }, 300_000)
})
