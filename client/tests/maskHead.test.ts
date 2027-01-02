import { beforeAll, describe, expect, it } from 'vitest'
import { BASES, DEFAULT_MAMMAL_SHAPE, TOONY_BASE_PRESETS, TOONY_HEAD_SHAPES, buildHead, isMaskBase } from '../src/model/bases'
import type { Design } from '../src/model/design'
import { computeFit } from '../src/model/fit'
import type { HeadTables } from '../src/model/headModel'
import { presetDesign } from '../src/model/headShapeChoice'
import { EYES_BELOW_OPENING } from '../src/model/mannequin'
import { pointInPoly } from '../src/model/paramPath'
import { buildRegions } from '../src/model/regions'
import { eyesLinedUp, scaleHead, scaleToFit } from '../src/model/scaleToFit'
import type { TableSurface } from '../src/model/tableSurface'
import { openingAboveEyes } from '../src/model/vision'
import { sizedForWearer } from '../src/model/wearerSize'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import { checkBaseInvariants, formatInvariants } from './baseInvariants'
import { loadStyledPresets } from './presetLoader'

// The mask heads (bases/mask): a shell over the face worn against it, and a hood over the rest of
// the head. Every take builds every Toony mammal with the surface invariants, fits the wearer at
// any head size with the eyes behind the openings, and its base (foam or print) stops at the
// shell's edge while the fur covers the whole head.

const MASKS = ['maskCrown', 'maskFace', 'maskToony']
const PRINT = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'draft' as const, inset: 0, includeEars: true, includeEyes: true, jawHinge: 'bolt' as const }

describe('the mask heads', () => {
  const designs: Record<string, { id: string; design: Design }[]> = {}
  beforeAll(() => {
    for (const base of MASKS) designs[base] = loadStyledPresets('toony', base).filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
  })

  it('are the first head shapes offered, a mask the default, with the helmet kept', () => {
    expect(TOONY_HEAD_SHAPES.map((s) => s.id)).toEqual([...MASKS, 'toony'])
    expect(DEFAULT_MAMMAL_SHAPE).toBe('maskCrown')
    for (const base of MASKS) expect(isMaskBase(base)).toBe(true)
    expect(isMaskBase('toony')).toBe(false)
    expect(buildHead(loadStyledPresets('toony', 'toony').find((p) => p.id === 'fox')!.design).shellEdge).toBeUndefined()
  })

  it('build every Toony mammal with the surface invariants and a hood behind the shell', () => {
    for (const base of MASKS) {
      for (const { id, design } of designs[base]) {
        expect(design.base, id).toBe(base)
        const head = buildHead(design)
        const r = checkBaseInvariants(head)
        const what = `${base} ${id}: ${formatInvariants(r)}`
        expect(r.mirror, what).toBeLessThan(1e-6)
        expect(r.noseCentreInside, what).toBe(true)
        expect(r.folds, what).toBe(0)
        expect(r.fieldSign, what).toBe(0)
        const regions = buildRegions(head, design)
        expect(regions.hood.length, what).toBeGreaterThan(0)
        // The eyes, the nose tip and the mouth corner are on the shell; the back of the head is hood.
        const edge = head.shellEdge!
        expect(edge.behind(head.eye.center), what).toBeLessThan(-10)
        expect(edge.behind(head.evalUV(0, 0)), what).toBeLessThan(0)
        expect(edge.behind(head.point(head.zMouthCorner, 2)), what).toBeLessThan(0)
        expect(edge.behind(head.evalUV(0, 1)), what).toBeGreaterThan(edge.band)
      }
    }
  }, 300_000)

  it('fit the wearer out of the box at any head size, eyes behind the openings', () => {
    const bad: string[] = []
    for (const base of MASKS) {
      for (const { id, design } of designs[base]) {
        for (const circ of [480, 570, 607, 660]) {
          const d = sizedForWearer(design, { circumference: circ, eyeSpacing: 63 })
          const head = buildHead(d)
          const fit = computeFit(head, buildRegions(head, d), d)
          const above = openingAboveEyes(head)
          // The face rests a Face padding (12 mm) behind the shell; the eyes sit where a mask is worn.
          if (fit.status !== 'ok' || fit.minClearance < 10 || fit.minClearance > 13 || fit.vision.status !== 'clear' || Math.abs(above - EYES_BELOW_OPENING) > 1.5)
            bad.push(`${base} ${id} ${circ}: ${fit.status} ${fit.minClearance.toFixed(1)} ${fit.vision.status} eyes ${above.toFixed(1)}`)
        }
      }
    }
    expect(bad).toEqual([])
  }, 600_000)

  it('keep the hood a little outside the wearer’s head, inside the helmet it replaces', () => {
    for (const base of MASKS) {
      const { design } = designs[base].find((d) => d.id === 'fox')!
      const head = buildHead(design)
      const w = head.wearerHead()
      const back = head.evalUV(0, 1)
      // The back of the hood: Hood ease (8 mm) behind the back of the wearer's head.
      expect(w.center[2] - w.radii[2] - back[2], base).toBeGreaterThan(5)
      expect(w.center[2] - w.radii[2] - back[2], base).toBeLessThan(12)
      const helmet = buildHead({ ...loadStyledPresets('toony', 'toony').find((p) => p.id === 'fox')!.design })
      expect(head.dimensions().width, base).toBeLessThan(helmet.dimensions().width - 30)
      expect(head.dimensions().height, base).toBeLessThan(helmet.dimensions().height - 25)
    }
  })

  it('close the hood over the back of the skull: it is open only below the skull’s base', () => {
    for (const base of MASKS) {
      const { design } = designs[base].find((d) => d.id === 'fox')!
      const head = buildHead(design)
      const regions = buildRegions(head, design)
      const w = head.wearerHead()
      const open = (u: number, v: number) => regions.neck.some((poly) => pointInPoly(u, v, poly))
      let covered = 0
      let low = 0
      for (let i = 1; i < 48; i++) {
        for (let j = 1; j < 60; j++) {
          const u = (Math.PI * i) / 48
          const v = j / 60
          const x = head.evalUV(u, v)
          if (head.shellEdge!.behind(x) < 2) continue
          // On the hood: closed everywhere above the middle of the wearer's head...
          if (x[1] > w.center[1]) {
            covered++
            expect(open(u, v), `${base} hood open at height ${x[1].toFixed(0)}`).toBe(false)
          }
          // ...and open near the bottom of it, where the neck comes out.
          if (x[1] < w.center[1] - 0.8 * w.radii[1]) {
            low++
            expect(open(u, v), `${base} hood closed at height ${x[1].toFixed(0)}`).toBe(true)
          }
        }
      }
      expect(covered, base).toBeGreaterThan(100)
      expect(low, base).toBeGreaterThan(5)
      // The back of the head, level with the wearer's eyes, is hood.
      const back = head.evalUV(Math.PI - 0.3, 0.9)
      expect(back[1], base).toBeLessThan(w.center[1] + 40)
      expect(open(Math.PI - 0.3, 0.9), base).toBe(false)
    }
  })

  it('sit the wearer from the parameters alone: the worker’s tables give the same head', () => {
    const { design } = designs.maskFace.find((d) => d.id === 'cat')!
    const a = BASES.maskFace.build(design.params, {}) as TableSurface
    const b = BASES.maskFace.build(design.params, {}, a.tables as HeadTables)
    expect(b.wearerHead()).toEqual(a.wearerHead())
    for (const [th, v] of [[0.3, 0.2], [1.4, 0.55], [2.6, 0.8], [-1, 0.95]]) {
      const p = a.evalUV(th, v)
      const q = b.evalUV(th, v)
      expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeLessThan(1e-9)
      expect(b.shellEdge!.behind(q)).toBeCloseTo(a.shellEdge!.behind(p), 9)
    }
  })

  it('move the shell’s edge with the reach sliders, and the hood with Hood ease', () => {
    const { design } = designs.maskFace.find((d) => d.id === 'base')!
    const hoodArea = (params: Design['params']) => {
      const head = buildHead({ ...design, params })
      const hood = buildRegions(head, { ...design, params }).hood
      let n = 0
      for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) if (hood.some((poly) => pointInPoly(-Math.PI + (i + 0.5) * (Math.PI / 30), (j + 0.5) / 60, poly))) n++
      return { n, back: head.evalUV(0, 1)[2] }
    }
    const a = hoodArea(design.params)
    const further = hoodArea({ ...design.params, shellTop: 120, shellSide: 130 } as Design['params'])
    expect(further.n).toBeLessThan(a.n - 150)
    const loose = hoodArea({ ...design.params, hoodEase: 20 } as Design['params'])
    expect(a.back - loose.back).toBeGreaterThan(9)
    expect(a.back - loose.back).toBeLessThan(14)
  })

  it('stop the foam and the print at the shell’s edge, with fur over the whole head', () => {
    for (const base of MASKS) {
      const { design } = designs[base].find((d) => d.id === 'fox')!
      const head = buildHead(design)
      const edge = head.shellEdge!
      const regions = buildRegions(head, design)
      // No foam piece reaches behind the edge; the fur pieces together do.
      const reach = (list: typeof regions.foam) => {
        let far = -Infinity
        for (const r of list) for (const poly of r.geom) for (const [u, v] of poly[0]) far = Math.max(far, edge.behind(head.evalUV(u, v)))
        return far
      }
      expect(reach(regions.foam), base).toBeLessThan(1)
      expect(reach(regions.fur), base).toBeGreaterThan(edge.band)
      const pattern = buildPattern(design, { seamAllowance: 6, quality: 'draft' })
      expect(pattern.pieces.filter((p) => p.group === 'foam').length, base).toBeGreaterThan(4)
      expect(pattern.pieces.some((p) => p.group === 'fur' && p.name.startsWith('Back of head')), base).toBe(true)
      const printed = structuredClone(design)
      printed.features = { ...printed.features, baseType: 'printed' }
      const print = buildPrint(printed, PRINT)
      expect(print.warnings, base).toEqual([])
      let far = -Infinity
      for (const part of print.parts.filter((p) => p.kind === 'head')) {
        const P = part.positions
        for (let i = 0; i < P.length; i += 3) far = Math.max(far, edge.behind([P[i], P[i + 1], P[i + 2]]))
      }
      // The shell's rim is at the edge (its wall stands a little behind it).
      expect(far, base).toBeLessThan(8)
      expect(far, base).toBeGreaterThan(-8)
    }
  }, 300_000)

  it('scales to fit: a mask sits on the face at any size, so only one too tight for the wearer grows', () => {
    for (const base of ['maskCrown', 'maskFace', 'maskToony']) {
      const fox = presetDesign('fox', 'toony', base)!.design
      const asIs = scaleToFit(fox.params, 10, fox.base)
      expect(asIs.scale, base).toBe(1)
      expect(asIs.params, base).toBe(fox.params)
      // A bigger shell still has the wearer's eyes at its openings: nothing to shrink it for.
      const big = scaleHead(fox.params, 1.25, fox.base).params
      expect(eyesLinedUp(openingAboveEyes(buildHead({ ...fox, params: big }))), base).toBe(true)
      expect(scaleToFit(big, 10, fox.base).scale, base).toBe(1)
      // A bigger wearer: it grows a little at most, and fits.
      const wide = scaleToFit({ ...fox.params, wearerCircumference: 640 }, 10, fox.base)
      expect(wide.scale, base).toBeGreaterThanOrEqual(1)
      expect(wide.scale, base).toBeLessThan(1.1)
      expect(wide.clearance, base).toBeGreaterThanOrEqual(10)
      expect(eyesLinedUp(wide.eyes), base).toBe(true)
    }
  }, 300_000)
})
