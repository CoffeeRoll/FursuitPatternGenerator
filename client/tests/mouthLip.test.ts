import { describe, expect, it } from 'vitest'
import { HeadModel, THETA_MOUTH } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { buildRegions, evaluateFurSeams } from '../src/model/regions'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'

const presets = [...loadStyledPresets('toony'), ...loadStyledPresets('realistic')]
const find = (style: 'toony' | 'realistic', id: string): Design =>
  structuredClone((style === 'toony' ? loadStyledPresets('toony') : loadStyledPresets('realistic')).find((p) => p.id === id)!.design)

describe('mouth lip line (the :3)', () => {
  it.each(presets.map((p) => [`${p.design.name}`, p.design] as const))('%s: separate from the nose, with two curves below a philtrum', (_name, design) => {
    const model = designHead(design)
    const { params, frontStart, lobe } = model.lip
    expect(params.length).toBeGreaterThan(20)
    // From the mouth corner ...
    expect(params[0].theta).toBeCloseTo(THETA_MOUTH, 3)
    expect(params[0].z).toBeCloseTo(model.zMouthCorner, 3)
    // ... to the centre line, where the philtrum meets the lip split.
    const last = params[params.length - 1]
    expect(last.theta).toBe(Math.PI)
    expect(frontStart).toBeGreaterThan(0)
    expect(lobe).toBeGreaterThan(frontStart)
    expect(lobe).toBeLessThan(params.length - 1)

    const y = (i: number) => model.point(params[i].z, params[i].theta)[1]
    const noseBottom = model.noseY - design.params.noseHeight / 2
    // The split sits below the nose: the mouth no longer runs into it.
    expect(y(params.length - 1)).toBeLessThan(noseBottom - 1)
    // The upper lip dips on each side of the split (the ω) unless asked to be flat.
    if (design.params.lipCurve >= 5) expect(y(lobe)).toBeLessThan(y(params.length - 1) - 1)
    // No loops: the line never steps back toward the corner in 3D arc length.
    for (let i = 1; i < params.length; i++) {
      const a = model.point(params[i - 1].z, params[i - 1].theta)
      const b = model.point(params[i].z, params[i].theta)
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(25)
    }
  })

  it('a longer philtrum and deeper curve move the lip down', () => {
    const d = find('toony', 'ferret')
    const a = new HeadModel({ ...d.params, philtrumLength: 3, lipCurve: 4 })
    const b = new HeadModel({ ...d.params, philtrumLength: 10, lipCurve: 10 })
    const ySplit = (m: HeadModel) => {
      const q = m.lip.params[m.lip.params.length - 1]
      return m.point(q.z, q.theta)[1]
    }
    const yLobe = (m: HeadModel) => m.point(m.lip.params[m.lip.lobe].z, m.lip.params[m.lip.lobe].theta)[1]
    expect(ySplit(b)).toBeLessThan(ySplit(a) - 3)
    expect(yLobe(b)).toBeLessThan(yLobe(a) - 5)
  })

  it('lip puff raises the upper lip pads over the line and 0 leaves the hull as it was', () => {
    const d = find('realistic', 'wolf')
    const flat = new HeadModel({ ...d.params, lipPuff: 0 })
    const puffy = new HeadModel({ ...d.params, lipPuff: 1 })
    const q = flat.lip.params[flat.lip.lobe]
    const r = (m: HeadModel, z: number, t: number) => {
      const p = m.point(z, t)
      return Math.hypot(p[0], p[1], p[2])
    }
    // Above the lobe (toward the nose, smaller θ) the pad stands out. It is a broad dome: level
    // with the lower lip in the crease, at its full height well above the line.
    let lift = 0
    let atCrease = 0
    for (let k = 1; k <= 36; k++) {
      const t = q.theta - 0.02 * k
      const up = r(puffy, q.z, t) - r(flat, q.z, t)
      lift = Math.max(lift, up)
      if (k <= 4) atCrease = Math.max(atCrease, up)
    }
    // (The pads are low: 5 mm at Lip puff 1 on a full-size lip, a little less on this one.)
    expect(lift).toBeGreaterThan(3)
    expect(atCrease).toBeLessThan(1)
    // far from the mouth nothing moves
    expect(r(puffy, flat.zMouthCorner - 80, 0.3)).toBeCloseTo(r(flat, flat.zMouthCorner - 80, 0.3), 6)
  })

  it('a stubby snout still fits the lip by shrinking the philtrum and curve', () => {
    const d = find('toony', 'cat')
    const m = new HeadModel({ ...d.params, philtrumLength: 40, lipCurve: 30, muzzleLength: 10 })
    expect(m.lip.params.every((q) => Number.isFinite(q.z) && Number.isFinite(q.theta))).toBe(true)
    expect(m.lip.params[m.lip.params.length - 1].theta).toBe(Math.PI)
  })

  it('the fur seams and panels follow the lip line', () => {
    const d = find('toony', 'ferret')
    const model = designHead(d)
    const regions = buildRegions(model, d)
    expect(regions.lip.length).toBe(model.lip.params.length)
    const end = regions.lip[regions.lip.length - 1]
    expect(end[0]).toBe(Math.PI)
    expect(end[1]).toBeCloseTo(model.vOfZ(model.lip.params[model.lip.params.length - 1].z), 6)

    const layout = evaluateFurSeams(model, d)
    const mouth = layout.byId.get('mouth')
    expect(mouth).toBeDefined()
    // It ends on the centre line at the split, not at the nose.
    const tail = mouth!.pts[mouth!.pts.length - 1]
    expect(tail[0]).toBeCloseTo(Math.PI, 3)
    expect(tail[1]).toBeGreaterThan(model.vOfZ(model.lip.params[model.lip.params.length - 1].z) - 1e-6 - 2)

    // With a moving jaw the same line is the fixed 'lip' seam.
    const dj = { ...d, features: { ...d.features, movingJaw: true } }
    const mj = designHead(dj)
    const lj = evaluateFurSeams(mj, dj)
    expect(lj.byId.get('lip')).toBeDefined()
    expect(lj.byId.get('mouth')).toBeUndefined()
  })
})
