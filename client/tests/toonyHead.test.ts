import { beforeAll, describe, expect, it } from 'vitest'
import { BASES, TOONY_BASE, TOONY_BASE_PRESETS, buildHead } from '../src/model/bases'
import type { Design } from '../src/model/design'
import { THETA_MOUTH, type HeadTables } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import type { TableSurface } from '../src/model/tableSurface'
import { computeVision } from '../src/model/vision'
import { clearanceFor, eyesLinedUp } from '../src/model/scaleToFit'
import { sizedForWearer } from '../src/model/wearerSize'
import { checkBaseInvariants, formatInvariants, type InvariantReport } from './baseInvariants'
import { loadStyledPresets } from './presetLoader'
import { noseLipSanity } from './protoBSanity'

// The Toony head (bases/toony): the cage head's surface with the profile head's seam landmarks.
// The contract invariants on every Toony mammal and at every end of its own sliders, and every
// preset fitting the wearer out of the box, at any head size.

const SHAPE_GROUPS = ['head', 'muzzle', 'nose', 'cheeks', 'mouth']

describe('the Toony head', () => {
  let designs: { id: string; design: Design }[] = []
  beforeAll(() => {
    designs = loadStyledPresets('toony').filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
  })
  const check = (r: InvariantReport, what: string) => {
    expect(r.mirror, `${what}: ${formatInvariants(r)}`).toBeLessThan(1e-6)
    expect(r.noseCentreInside, `${what}: ${formatInvariants(r)}`).toBe(true)
    expect(r.folds, `${what}: ${formatInvariants(r)}`).toBe(0)
    expect(r.fieldSign, `${what}: ${formatInvariants(r)}`).toBe(0)
  }

  it('is the base every Toony mammal loads on', () => {
    expect(TOONY_BASE).toBe('toony')
    expect(designs).toHaveLength(11)
    for (const { id, design } of designs) expect(design.base, id).toBe('toony')
  })

  it('builds every Toony mammal with the invariants, regions and the profile head’s mouth layout', () => {
    for (const { id, design } of designs) {
      const head = buildHead(design) as TableSurface
      check(checkBaseInvariants(head), id)
      expect(buildRegions(head, design), id).toBeTruthy()
      // The mouth corner at the usual angle, below the eye, the seam corner under the eye: the
      // muzzle seam sweeps from the stop under the eye to the jaw.
      expect(head.layout?.thetaMouth ?? THETA_MOUTH, id).toBeCloseTo(THETA_MOUTH, 6)
      expect(head.zSeamCorner, id).toBeLessThan(head.zMouthCorner)
      expect(head.zMouthCorner, id).toBeGreaterThan(head.eye.center[2])
    }
  }, 120_000)

  it('keeps the invariants at both ends of every shape slider on every mammal', () => {
    const defs = BASES.toony.paramDefs.filter((d) => SHAPE_GROUPS.includes(d.group))
    for (const { id, design } of designs) {
      for (const d of defs) {
        for (const v of [d.min, d.max]) check(checkBaseInvariants(buildHead({ ...design, params: { ...design.params, [d.key]: v } }), 24, 40), `${id} ${d.key}=${v}`)
      }
    }
  }, 300_000)

  it('keeps a clean nose outline and lip line at both ends of every snout, nose and mouth slider', () => {
    const defs = BASES.toony.paramDefs.filter((d) => ['muzzle', 'nose', 'mouth'].includes(d.group))
    const bad: string[] = []
    for (const { id, design } of designs) {
      const s0 = noseLipSanity(buildHead(design))
      if (s0.length) bad.push(`${id}: ${s0.join(',')}`)
      for (const d of defs)
        for (const v of [d.min, d.max]) {
          const s = noseLipSanity(buildHead({ ...design, params: { ...design.params, [d.key]: v } }))
          if (s.length) bad.push(`${id} ${d.key}=${v}: ${s.join(',')}`)
        }
    }
    expect(bad).toEqual([])
  }, 300_000)

  it('widens the skull above the eyes with Crown width, and only there', () => {
    const design = designs.find((d) => d.id === 'base')!.design
    const at = (w: number) => buildHead({ ...design, params: { ...design.params, upperHeadWidth: w } }) as TableSurface
    const narrow = at(0.9)
    const wide = at(1.15)
    const z = narrow.zBack + 0.35 * (narrow.zFront - narrow.zBack)
    const width = (h: TableSurface, th: number) => Math.abs(h.point(z, th)[0])
    // Up on the skull (theta near the top) it is much wider; under the jaw barely (the smooth
    // surface carries a little of it down).
    const top = width(wide, 0.9) - width(narrow, 0.9)
    expect(top).toBeGreaterThan(8)
    expect(Math.abs(width(wide, 2.9) - width(narrow, 2.9))).toBeLessThan(top / 4)
  })

  it('fits every preset out of the box, for any head size: room, a clear view, and nothing for Scale to fit to do', () => {
    const bad: string[] = []
    for (const { id, design } of designs) {
      for (const circumference of [480, 570, 607, 660]) {
        const d = sizedForWearer(design, { circumference, eyeSpacing: 63 })
        const room = clearanceFor(d.params, d.base)
        const v = computeVision(buildHead(d), 10)
        const above = v.openingY - v.wearerEyeY
        if (room < 10 || v.status !== 'clear' || !eyesLinedUp(above)) bad.push(`${id} ${circumference}: room ${room.toFixed(1)} ${v.status} ${above.toFixed(0)}`)
      }
    }
    expect(bad).toEqual([])
  }, 300_000)

  it('is a pure function of the sliders: the worker tables give the main-thread head', () => {
    for (const id of ['fox', 'bear']) {
      const design = designs.find((d) => d.id === id)!.design
      const a = BASES.toony.build(design.params, {}) as TableSurface
      const t = a.tables as HeadTables
      const c = BASES.toony.build(design.params, {}, t) as TableSurface
      for (let z = a.zBack + 1; z < a.zFront; z += 17) {
        for (let th = -3; th <= 3; th += 0.5) expect(c.point(z, th)).toEqual(a.point(z, th))
      }
      expect(c.eye.center).toEqual(a.eye.center)
      expect(c.lip.params).toEqual(a.lip.params)
      expect(c.zMouthCorner).toEqual(a.zMouthCorner)
    }
  }, 60_000)
})
