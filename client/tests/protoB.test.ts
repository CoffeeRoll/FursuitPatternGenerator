import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, buildHead, setToonyBase, TOONY_BASE_PRESETS } from '../src/model/bases'
import type { Design } from '../src/model/design'
import type { HeadTables } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import type { TableSurface } from '../src/model/tableSurface'
import { checkBaseInvariants, formatInvariants, type InvariantReport } from './baseInvariants'
import { loadStyledPresets } from './presetLoader'
import { noseLipSanity } from './protoBSanity'

// Prototype B (the cage base): the contract invariants on every Toony mammal and at every end
// of its own sliders, cheeks that inflate softly, and a build that is a pure function of the
// sliders (the worker's tables give the same head as the main thread's own build).

const SHAPE_GROUPS = ['head', 'muzzle', 'nose', 'cheeks', 'mouth']

describe('the cage base (protoB)', () => {
  let designs: { id: string; design: Design }[] = []
  beforeAll(() => {
    setToonyBase('protoB')
    designs = loadStyledPresets('toony').filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
  })
  afterAll(() => setToonyBase(null))
  const check = (r: InvariantReport, what: string) => {
    expect(r.mirror, `${what}: ${formatInvariants(r)}`).toBeLessThan(1e-6)
    expect(r.noseCentreInside, `${what}: ${formatInvariants(r)}`).toBe(true)
    expect(r.folds, `${what}: ${formatInvariants(r)}`).toBe(0)
    expect(r.fieldSign, `${what}: ${formatInvariants(r)}`).toBe(0)
  }

  it('builds every Toony mammal with the invariants and regions', () => {
    expect(designs).toHaveLength(11)
    for (const { id, design } of designs) {
      expect(design.base, id).toBe('protoB')
      const head = buildHead(design) as TableSurface
      check(checkBaseInvariants(head), id)
      const nose = head.noseOutline()
      for (let i = 1; i < nose.length; i++) expect(nose[i][0], id).toBeGreaterThan(nose[i - 1][0])
      expect(buildRegions(head, design), id).toBeTruthy()
    }
  }, 120_000)

  it('keeps the invariants at both ends of every shape slider on every mammal', () => {
    const defs = BASES.protoB.paramDefs.filter((d) => SHAPE_GROUPS.includes(d.group))
    for (const { id, design } of designs) {
      for (const d of defs) {
        for (const v of [d.min, d.max]) check(checkBaseInvariants(buildHead({ ...design, params: { ...design.params, [d.key]: v } }), 24, 40), `${id} ${d.key}=${v}`)
      }
    }
  }, 240_000)

  it('keeps a clean nose outline and lip line at both ends of every snout, nose and mouth slider', () => {
    // Review: muzzleHeight, muzzleVertical and noseWidth broke the nose (bow-tie, islands) and the
    // lip line (spikes, a tall arch) on short snouts while the invariants still held.
    const defs = BASES.protoB.paramDefs.filter((d) => ['muzzle', 'nose', 'mouth'].includes(d.group))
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
  }, 240_000)

  it('inflates the cheeks softly: height and outline grow together, the rim stays soft', () => {
    for (const id of ['base', 'fox', 'cat', 'rabbit']) {
      const design = designs.find((d) => d.id === id)!.design
      const at = (size: number) => buildHead({ ...design, params: { ...design.params, cheekSize: size } }) as TableSurface
      const flat = at(0)
      const zs: number[] = []
      for (let z = flat.zBack + 0.3 * (flat.zFront - flat.zBack); z < flat.zFront - 40; z += 4) zs.push(z)
      const ths: number[] = []
      for (let t = 0.6; t < 2.9; t += 0.04) ths.push(t)
      const radius = (h: TableSurface, z: number, t: number) => {
        const q = h.point(z, t)
        return Math.hypot(q[0], q[1] - (h.point(z, 0)[1] + h.point(z, Math.PI)[1]) / 2)
      }
      const base = zs.map((z) => ths.map((t) => radius(flat, z, t)))
      let lastH = 0
      let lastArea = 0
      for (const size of [10, 20, 30, 40, 50, 60, 70]) {
        const h = at(size)
        const d = zs.map((z, i) => ths.map((t, j) => radius(h, z, t) - base[i][j]))
        const top = Math.max(...d.flat())
        const area = d.flat().filter((v) => v > 0.15 * top).length
        // Steepest rise of the cheek over the head beneath it (mm per mm along the surface).
        let slope = 0
        for (let i = 0; i + 1 < zs.length; i++) {
          for (let j = 0; j + 1 < ths.length; j++) {
            const ds = Math.hypot(h.point(zs[i], ths[j])[0] - h.point(zs[i], ths[j + 1])[0], h.point(zs[i], ths[j])[1] - h.point(zs[i], ths[j + 1])[1])
            const dz = Math.hypot(...h.point(zs[i + 1], ths[j]).map((q, k) => q - h.point(zs[i], ths[j])[k]))
            slope = Math.max(slope, Math.abs(d[i + 1][j] - d[i][j]) / Math.max(1, dz), Math.abs(d[i][j + 1] - d[i][j]) / Math.max(1, ds))
          }
        }
        expect(top, `${id} ${size}`).toBeGreaterThan(lastH)
        expect(area, `${id} ${size}`).toBeGreaterThanOrEqual(lastArea)
        // A ball popping out would rise near vertically (slope > 1.5); the audit checks the rim's dihedral.
        expect(slope, `${id} ${size}`).toBeLessThan(0.9)
        expect(checkBaseInvariants(h, 30, 48).folds, `${id} ${size}`).toBe(0)
        lastH = top
        lastArea = area
      }
    }
  }, 120_000)

  it('is a pure function of the sliders: the worker tables give the main-thread head', () => {
    for (const id of ['fox', 'bear', 'rabbit']) {
      const design = designs.find((d) => d.id === id)!.design
      const a = BASES.protoB.build(design.params, {}) as TableSurface
      const b = BASES.protoB.build(design.params, {}) as TableSurface
      const t = a.tables as HeadTables
      const c = BASES.protoB.build(design.params, {}, t) as TableSurface
      expect(Array.from(b.tables.rT)).toEqual(Array.from(t.rT))
      for (let z = a.zBack + 1; z < a.zFront; z += 17) {
        for (let th = -3; th <= 3; th += 0.5) expect(c.point(z, th)).toEqual(a.point(z, th))
      }
      expect(c.eye.center).toEqual(a.eye.center)
      expect(c.lip.params).toEqual(a.lip.params)
    }
  }, 60_000)
})
