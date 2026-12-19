import { describe, expect, it } from 'vitest'
import { EYE_SHAPE_KEYS, EYE_SHAPE_PRESETS, EyeOutline, activeEyeShapePreset, rawEyePoint, type EyeShapeParams } from '../src/model/eyeShape'
import { HeadModel } from '../src/model/headModel'
import { PARAM_DEF_MAP, defaultParams, sanitizeParams, type HeadParams } from '../src/model/params'
import { buildEyeRing } from '../src/model/regions'
import { buildEyeMesh } from '../src/render/featureGeometry'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import type { Design } from '../src/model/design'
import { loadPresets, loadStyledPresets } from './presetLoader'

const N = 240
const outline = (p: EyeShapeParams) => {
  const o = new EyeOutline(p)
  return Array.from({ length: N }, (_, i) => o.at((2 * Math.PI * i) / N))
}

/** True when every turn of the closed outline goes the same way (allowing straight runs). */
function convex(pts: [number, number][]): boolean {
  let sign = 0
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i]
    const [bx, by] = pts[(i + 1) % pts.length]
    const [cx, cy] = pts[(i + 2) % pts.length]
    const cr = (bx - ax) * (cy - by) - (by - ay) * (cx - bx)
    if (Math.abs(cr) < 1e-9) continue
    const s = Math.sign(cr)
    if (sign && s !== sign) return false
    sign = s
  }
  return true
}

/** Corner-case and random shapes across every slider's range. */
function shapes(): EyeShapeParams[] {
  const base = defaultParams()
  const out: EyeShapeParams[] = EYE_SHAPE_PRESETS.map((p) => p.shape)
  for (const k of EYE_SHAPE_KEYS) {
    for (const v of [PARAM_DEF_MAP[k].min, PARAM_DEF_MAP[k].max]) out.push({ ...base, [k]: v })
  }
  out.push({ ...base, eyeUpperLid: 0, eyeLowerLid: 0 })
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 60; i++) {
    const s = { ...base }
    for (const k of EYE_SHAPE_KEYS) s[k] = PARAM_DEF_MAP[k].min + rnd() * (PARAM_DEF_MAP[k].max - PARAM_DEF_MAP[k].min)
    out.push(s)
  }
  return out
}

describe('eye shapes', () => {
  it('give every existing design the eyes it had', () => {
    for (const style of ['toony', 'realistic'] as const) {
      for (const { design } of loadStyledPresets(style)) {
        const m = new HeadModel(design.params)
        const al = design.params.eyeAlmond * 0.9
        for (let i = 0; i < 90; i++) {
          const t = (2 * Math.PI * i) / 90
          const s = Math.sin(t)
          const [x, y] = m.eyeShape(t)
          expect(x).toBeCloseTo(Math.cos(t), 9)
          expect(y).toBeCloseTo(s * Math.pow(Math.abs(s), al), 9)
        }
      }
    }
    // A design saved before the shape controls existed gets the neutral values.
    const old = sanitizeParams({ eyeAlmond: 0.4 })
    expect(old.eyeUpperLid).toBe(1)
    expect(old.eyeLowerLid).toBe(1)
    expect(old.eyeInnerCorner).toBe(0)
    expect(old.eyeTeardrop).toBe(0)
  }, 30000)

  it('are always convex around their centre, with the corners at the ends', () => {
    for (const p of shapes()) {
      const pts = outline(p)
      for (const q of pts) expect(Number.isFinite(q[0]) && Number.isFinite(q[1])).toBe(true)
      expect(convex(pts), JSON.stringify(p)).toBe(true)
      // The centre (where the iris goes) is inside: the outline winds once around it.
      let wind = 0
      for (let i = 0; i < pts.length; i++) {
        const a = Math.atan2(pts[i][1], pts[i][0])
        const b = Math.atan2(pts[(i + 1) % pts.length][1], pts[(i + 1) % pts.length][0])
        wind += ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
      }
      expect(Math.abs(wind)).toBeCloseTo(2 * Math.PI, 3)
      expect(rawEyePoint(p, 0)[0]).toBe(1)
      expect(rawEyePoint(p, 0)[1]).toBeCloseTo(p.eyeOuterCorner)
      expect(rawEyePoint(p, Math.PI)[0]).toBeCloseTo(-1)
      expect(rawEyePoint(p, Math.PI)[1]).toBeCloseTo(p.eyeInnerCorner)
    }
  })

  it('know how far they reach', () => {
    for (const p of shapes()) {
      const o = new EyeOutline(p)
      const r = o.reach(40, 30)
      for (const [x, y] of outline(p)) expect(Math.hypot(40 * x, 30 * y)).toBeLessThanOrEqual(r + 0.5)
      expect(o.top).toBeGreaterThan(0)
      expect(o.bottom).toBeLessThan(0)
    }
  })

  it('move the lids and corners they say they do', () => {
    const base = defaultParams()
    const top = (p: EyeShapeParams) => Math.max(...outline(p).map(([, y]) => y))
    const bottom = (p: EyeShapeParams) => Math.min(...outline(p).map(([, y]) => y))
    expect(top({ ...base, eyeUpperLid: 0.3 }) - bottom({ ...base, eyeUpperLid: 0.3 })).toBeCloseTo(1.3, 2)
    expect(top({ ...base, eyeLowerLid: 0 }) - bottom({ ...base, eyeLowerLid: 0 })).toBeCloseTo(1, 2)
    // The upper lid peaks where it is told to.
    const peaked = { ...base, eyeUpperPeak: 0.5 }
    const best = Array.from({ length: 721 }, (_, i) => (Math.PI * i) / 720).reduce((a, t) => (rawEyePoint(peaked, t)[1] > rawEyePoint(peaked, a)[1] ? t : a), 0)
    expect(Math.cos(best)).toBeCloseTo(0.5, 2)
    // Teardrop: a sharper inner corner than outer.
    const tear = { ...base, eyeTeardrop: 0.8 }
    const slope = (x: number) => Math.abs(rawEyePoint(tear, Math.acos(x))[1])
    expect(slope(-0.98)).toBeLessThan(slope(0.98))
  })

  it('name the preset a design matches', () => {
    for (const pr of EYE_SHAPE_PRESETS) expect(activeEyeShapePreset({ ...defaultParams(), ...pr.shape })?.id).toBe(pr.id)
    expect(activeEyeShapePreset({ ...defaultParams(), eyeUpperLid: 0.77 })).toBeNull()
  })

  it('build eyes, openings, sockets, patterns and print parts for every preset', { timeout: 120000 }, () => {
    const wolf = loadPresets().find((p) => p.id === 'wolf')!.design
    for (const pr of EYE_SHAPE_PRESETS) {
      const params: HeadParams = { ...wolf.params, ...pr.shape }
      const m = new HeadModel(params)
      expect(buildEyeRing(m).length).toBeGreaterThan(40)
      for (const style of ['domed', 'followMe'] as const) {
        const e = buildEyeMesh(m, style)
        expect(Array.from(e.mesh.positions).every(Number.isFinite), `${pr.id} ${style}`).toBe(true)
      }
      const d: Design = structuredClone({ ...wolf, params, features: { ...wolf.features, eyeStyle: 'followMe' as const } })
      const pattern = buildPattern(d, { seamAllowance: 6.35, quality: 'draft' })
      expect(pattern.pieces.length, pr.id).toBeGreaterThan(5)
      expect(pattern.pieces.some((p) => p.name === 'Follow-me eye'), pr.id).toBe(true)
    }
    const angry = structuredClone({ ...wolf, params: { ...wolf.params, ...EYE_SHAPE_PRESETS.find((p) => p.id === 'angry')!.shape } })
    angry.features = { ...angry.features, eyeStyle: 'followMe', baseType: 'printed' }
    const print = buildPrint(angry, { wall: 2.4, bed: [220, 220, 250], split: false, resolution: 'draft', inset: 0, includeEars: false, includeEyes: true })
    for (const p of print.parts.filter((x) => x.kind === 'socket' || x.name.startsWith('Eye plate'))) expect(p.watertight, p.name).toBe(true)
  })
})
