import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, SHARED_PARAM_DEFS, buildHead, setToonyBase, TOONY_BASE_PRESETS } from '../src/model/bases'
import type { Design } from '../src/model/design'
import type { HeadBase } from '../src/model/headBase'
import { buildRegions } from '../src/model/regions'
import type { TableSurface } from '../src/model/tableSurface'
import { checkBaseInvariants, formatInvariants, type InvariantReport } from './baseInvariants'
import { loadStyledPresets } from './presetLoader'

// Prototype C (profiles): the contract invariants on all eleven Toony mammals and at every shape
// slider end, the cheek Fullness sweep, and the build being a pure function of the sliders.

type V = [number, number, number]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Samples where the surface offset inward by d along the normals turns over (I8: the foam), not
 * counting the nose cap (cut out as the nose opening; classic turns over there too). */
function offsetFolds(head: HeadBase, d: number, nz = 30, nt = 48): number {
  const vNose = Math.max(...head.noseOutline().map(([, v]) => v))
  const q = (z: number, t: number): V => {
    const p = head.point(z, t)
    const n = head.normal(z, t)
    return [p[0] - d * n[0], p[1] - d * n[1], p[2] - d * n[2]]
  }
  let folds = 0
  for (let i = 0; i <= nz; i++) {
    const z = head.zOfV(0.06 + (0.88 * i) / nz)
    if (head.vOfZ(z) < vNose) continue
    for (let k = 1; k < nt; k++) {
      const t = (Math.PI * k) / nt
      const m = cross(sub(q(z + 1, t), q(z - 1, t)), sub(q(z, t + 0.01), q(z, t - 0.01)))
      if (dot(m, head.normal(z, t)) <= 0) folds++
    }
  }
  return folds
}

// The invariant sweep builds about 1000 heads (about 25 s): a long timeout for the whole file.
describe('prototype C (profiles)', { timeout: 180_000 }, () => {
  let designs: { id: string; design: Design }[] = []
  let classic: { id: string; design: Design }[] = []
  beforeAll(() => {
    classic = loadStyledPresets('toony').filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
    setToonyBase('protoC')
    designs = loadStyledPresets('toony').filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
  })
  afterAll(() => setToonyBase(null))

  const withParams = (design: Design, over: Record<string, number>): Design => ({ ...design, params: { ...design.params, ...over } })

  it('builds every Toony mammal with sensible landmarks and regions', () => {
    expect(designs).toHaveLength(TOONY_BASE_PRESETS.length)
    for (const { id, design } of designs) {
      expect(design.base, id).toBe('protoC')
      const head = buildHead(design)
      expect(head.base, id).toBe('protoC')
      expect(head.eye.param.z, id).toBeLessThan(head.zFront)
      expect(head.eye.center[1], id).toBeGreaterThan(head.cheekCenter[1])
      expect(head.ear.point[1], id).toBeGreaterThan(head.eye.center[1])
      expect(head.zMouthCorner, id).toBeLessThan(head.zFront)
      const nose = head.noseOutline()
      for (let i = 1; i < nose.length; i++) expect(nose[i][0], id).toBeGreaterThan(nose[i - 1][0])
      expect(buildRegions(head, design).panels.length, id).toBeGreaterThan(0)
    }
  })

  it('keeps the contract invariants on every mammal and at every shape slider end', () => {
    // Mirror symmetry, the front pole inside the nose outline with a margin and no folds.
    // Star-shaped slices with param z = world z hold by construction (radii per slice).
    const bad: string[] = []
    const check = (r: InvariantReport, what: string) => {
      if (r.mirror > 1e-6 || r.noseMargin < 5 || !r.noseCentreInside || r.folds > 0) bad.push(`${what}: ${formatInvariants(r)}`)
    }
    const shared = new Set(SHARED_PARAM_DEFS.map((d) => d.key))
    const defs = BASES.protoC.paramDefs.filter((d) => !shared.has(d.key))
    for (const { id, design } of designs) {
      const head = buildHead(design)
      check(checkBaseInvariants(head), id)
      for (const d of defs) {
        for (const v of [d.min, d.max]) check(checkBaseInvariants(buildHead(withParams(design, { [d.key]: v })), 24, 36), `${id} ${d.key}=${v}`)
      }
    }
    expect(bad, bad.join('\n')).toEqual([])
  })

  it('has no step around the skull at any shape slider end (the poles\' width caps stay at the poles)', () => {
    // The surface across the middle of the skull moves by well under a millimetre between slices
    // 0.8 mm apart; a step there (once a switch between the front and back caps at z = 0, up to 7 mm)
    // shows as a ring around the head. The fold check's 60 degree criterion does not see it.
    const bad: string[] = []
    const step = (head: HeadBase & { C?: number }) => {
      const c = (head as unknown as { C: number }).C
      let m = 0
      for (let z = -0.3 * c; z <= 0.3 * c; z += 1)
        for (let k = 1; k < 12; k++) {
          const t = (Math.PI * k) / 12
          const a = head.point(z + 0.4, t)
          const b = head.point(z - 0.4, t)
          m = Math.max(m, Math.hypot(a[0] - b[0], a[1] - b[1]))
        }
      return m
    }
    const shared = new Set(SHARED_PARAM_DEFS.map((d) => d.key))
    const defs = BASES.protoC.paramDefs.filter((d) => !shared.has(d.key))
    for (const { id, design } of designs) {
      for (const d of defs)
        for (const v of [d.min, d.max]) {
          const s = step(buildHead(withParams(design, { [d.key]: v })))
          if (s > 1) bad.push(`${id} ${d.key}=${v}: step ${s.toFixed(2)} mm`)
        }
    }
    expect(bad, bad.join('\n')).toEqual([])
  })

  it('offsets inward by the foam thickness no worse than the classic base', () => {
    // I8: the surface offset by the default (12.7 mm) and the thickest (26 mm) foam. Both bases
    // turn over only at the snout's front corners, just outside the nose opening (a corner
    // rounder than the foam is thick); over the eleven mammals protoC must not do worse.
    for (const d of [12.7, 26]) {
      const ours = designs.map(({ design }) => offsetFolds(buildHead(design), d))
      const theirs = classic.map(({ design }) => offsetFolds(buildHead(design), d))
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
      expect(sum(ours), `${d} mm: protoC ${ours.join(' ')} vs classic ${theirs.join(' ')}`).toBeLessThanOrEqual(sum(theirs))
    }
  })

  it('inflates the cheeks gently from flat to chubby (Fullness)', () => {
    // The cheek's rise over the flat face (radial, same rays): its height and its outline (the
    // area raised more than 1 mm) grow at every step, in even steps, its slope (the tilt of the
    // surface against the flat face's, at the same surface parameters) stays soft and nothing
    // folds. (The rise's own gradient is not used for the slope: a radial bump moves points along
    // the slice rays, not the normal, so at the snout's root the rise varies with the ray's angle
    // where the surface itself barely tilts.)
    const bad: string[] = []
    for (const { id, design } of designs) {
      const flat = buildHead(withParams(design, { cheekSize: 0 })) as TableSurface
      const zs: number[] = []
      for (let z = flat.zFace - 120; z < flat.zFront - 5; z += 3) zs.push(z)
      const ts: number[] = []
      for (let t = 0.3; t < 2.9; t += 0.04) ts.push(t)
      // Same rays on both heads: the rise is the move along the flat head's normal.
      const base = zs.map((z) => ts.map((t) => ({ p: flat.point(z, t), n: flat.normal(z, t) })))
      let prevHeight = 0
      let prevArea = 0
      const steps: number[] = []
      for (let size = 10; size <= 70; size += 10) {
        const head = buildHead(withParams(design, { cheekSize: size })) as TableSurface
        const rise = zs.map((z, i) => ts.map((t, j) => dot(sub(head.point(z, t), base[i][j].p), base[i][j].n)))
        let height = 0
        let area = 0
        let slope = 0
        for (let i = 0; i < zs.length; i++) {
          for (let j = 0; j < ts.length; j++) {
            height = Math.max(height, rise[i][j])
            if (rise[i][j] > 1) area++
            const c = Math.min(1, dot(head.normal(zs[i], ts[j]), base[i][j].n))
            slope = Math.max(slope, Math.sqrt(1 - c * c) / Math.max(c, 1e-6))
          }
        }
        const r = checkBaseInvariants(head, 30, 48)
        const what = `${id} Fullness ${size}: height ${height.toFixed(1)} area ${area} slope ${slope.toFixed(2)} folds ${r.folds}`
        if (height <= prevHeight || area <= prevArea || slope > 1.4 || r.folds > 0) bad.push(what)
        steps.push(height - prevHeight)
        prevHeight = height
        prevArea = area
      }
      // A snap: one step much bigger than the one before it.
      if (steps.some((s, i) => i > 0 && s > 1.8 * steps[i - 1])) bad.push(`${id}: uneven Fullness steps ${steps.map((s) => s.toFixed(1)).join(' ')}`)
    }
    expect(bad, bad.join('\n')).toEqual([])
  })

  it('is a pure function of the sliders (the head worker path rebuilds the same head)', () => {
    for (const { id, design } of designs) {
      const a = buildHead(design) as TableSurface
      const b = buildHead(design, { base: 'protoC', data: structuredClone(a.tables) })
      const c = buildHead(design) as TableSurface
      for (const [z, t] of [[0, 0.3], [a.zFront - 5, 2], [a.zBack + 5, -1], [a.zFace, 1.4]] as [number, number][]) {
        expect(b.point(z, t), id).toEqual(a.point(z, t))
        expect(c.point(z, t), id).toEqual(a.point(z, t))
      }
      expect(b.zFront, id).toBe(a.zFront)
      expect(b.eye.center, id).toEqual(a.eye.center)
      expect(b.cheekCenter, id).toEqual(a.cheekCenter)
      expect(b.ear.point, id).toEqual(a.ear.point)
      expect(b.zMouthCorner, id).toBe(a.zMouthCorner)
      expect(b.noseOutline(), id).toEqual(a.noseOutline())
      expect(b.lip, id).toEqual(a.lip)
    }
  })
})
