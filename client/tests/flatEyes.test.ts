import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { eyeOutlineXY, eyeSurfaceHeight } from '../src/model/followMe'
import { buildEyeMesh } from '../src/render/featureGeometry'
import { buildRegions } from '../src/model/regions'
import { applyPick, describePick, eyePartAt, PUPIL_SHARE, type PickTarget } from '../src/model/picking'
import { dot, sub } from '../src/geometry/vec'
import { loadStyledPresets } from './presetLoader'

/** Where the line through (x, y) of `frame`'s eye frame, along its normal, meets the head `mm`. */
function heightAlong(mm: HeadModel, frame: HeadModel, x: number, y: number): number {
  const e = frame.eye
  const at = (t: number) => [0, 1, 2].map((k) => e.center[k] + e.e1[k] * x + e.e2[k] * y + e.normal[k] * t) as [number, number, number]
  let t0 = -40
  let f0 = mm.radialOffset(at(t0))
  let t1 = t0
  while (t1 < 60) {
    t1 = t0 + 0.5
    const f1 = mm.radialOffset(at(t1))
    if (f0 < 0 && f1 >= 0) break
    t0 = t1
    f0 = f1
  }
  for (let it = 0; it < 24; it++) {
    const tm = (t0 + t1) / 2
    if (mm.radialOffset(at(tm)) < 0) t0 = tm
    else t1 = tm
  }
  return (t0 + t1) / 2
}

const withStyle = (d: Design, eyeStyle: Design['features']['eyeStyle']): Design => ({ ...d, features: { ...d.features, eyeStyle } })

describe('flat eyes', () => {
  it('are the default eye style; saved designs keep theirs', () => {
    expect(defaultDesign().features.eyeStyle).toBe('flat')
    const saved = sanitizeDesign({ ...defaultDesign(), features: { ...defaultDesign().features, eyeStyle: 'domed' } })
    expect(saved.features.eyeStyle).toBe('domed')
  })

  it('flatten the head across the eye opening for every preset', () => {
    for (const style of ['toony', 'realistic'] as const) {
      for (const { id, design } of loadStyledPresets(style)) {
        const m = designHead(withStyle(design, 'flat'))
        for (let i = 0; i < 24; i++) {
          for (const rho of [-0.6 * Math.min(m.eye.a, m.eye.b), 0, 2]) {
            const [x, y] = eyeOutlineXY(m, (2 * Math.PI * i) / 24, rho)
            expect(Math.abs(eyeSurfaceHeight(m, x, y).h), `${style} ${id}`).toBeLessThan(0.05)
          }
        }
      }
    }
  }, 30000)

  it('give a flat eye in the plane of the bed', () => {
    const d = defaultDesign()
    const m = designHead(d)
    const eye = buildEyeMesh(m, 'flat')
    const P = eye.mesh.positions
    for (let i = 0; i < P.length; i += 3) {
      const h = dot(sub([P[i], P[i + 1], P[i + 2]], m.eye.center), m.eye.normal)
      expect(h).toBeCloseTo(-1.2, 4)
    }
  })

  it('blend back into the head smoothly and leave the rest of it alone', () => {
    const d = defaultDesign()
    const m0 = new HeadModel(d.params)
    const m = designHead(d)
    // Walking out from the opening, the surface bends about as gently as the head itself does
    // there: no crease where the bed meets the head.
    const bend = (mm: HeadModel) => {
      let worst = 0
      for (let i = 0; i < 32; i++) {
        const T: number[] = []
        for (let rho = -4; rho <= 50; rho += 1) {
          const [x, y] = eyeOutlineXY(m, (2 * Math.PI * i) / 32, rho)
          T.push(heightAlong(mm, m, x, y))
        }
        for (let k = 2; k < T.length; k++) {
          // Past the side of the head the line misses it.
          if (Math.abs(T[k] - T[k - 1]) > 4 || Math.abs(T[k - 1] - T[k - 2]) > 4) break
          worst = Math.max(worst, Math.abs(Math.atan(T[k] - T[k - 1]) - Math.atan(T[k - 1] - T[k - 2])))
        }
      }
      return worst
    }
    expect(bend(m)).toBeLessThan(1.5 * bend(m0))
    // Far from the eyes nothing moves.
    let far = 0
    for (let k = 0; k < 400; k++) {
      const z = m.zBack + ((m.zFront - m.zBack) * ((k * 37) % 400)) / 400
      const th = -Math.PI + (2 * Math.PI * ((k * 61) % 400)) / 400
      const p = m.point(z, th)
      const dEye = Math.min(...[1, -1].map((s) => Math.hypot(p[0] - s * m.eye.center[0], p[1] - m.eye.center[1], p[2] - m.eye.center[2])))
      if (dEye < 2.5 * m.eye.reach + 60) continue
      far++
      const q = m0.point(z, th)
      expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeLessThan(1e-9)
    }
    expect(far).toBeGreaterThan(100)
  })

  it('keep inside and outside of the head straight around the bed', () => {
    const m = designHead(defaultDesign())
    const n = m.eye.normal
    for (let i = 0; i < 16; i++) {
      for (const rho of [0, 6, 14, 24]) {
        const [x, y] = eyeOutlineXY(m, (2 * Math.PI * i) / 16, rho)
        const h = eyeSurfaceHeight(m, x, y).h
        const at = (t: number) => {
          const e = m.eye
          return [0, 1, 2].map((k) => e.center[k] + e.e1[k] * x + e.e2[k] * y + n[k] * t) as [number, number, number]
        }
        expect(m.radialOffset(at(h + 1))).toBeGreaterThan(0)
        expect(m.radialOffset(at(h - 1))).toBeLessThan(0)
      }
    }
  })

  it('leave domed and follow-me heads as they were', () => {
    const d = defaultDesign()
    const m0 = new HeadModel(d.params)
    for (const s of ['domed', 'followMe'] as const) {
      const m = designHead(withStyle(d, s))
      expect(m.eye.center).toEqual(m0.eye.center)
      expect(m.point(m0.eye.param.z, m0.eye.param.theta)).toEqual(m0.point(m0.eye.param.z, m0.eye.param.theta))
    }
  })
})

describe('click to edit: eyes', () => {
  const setup = (d: Design) => {
    const model = designHead(d)
    return { d, regions: buildRegions(model, d) }
  }

  it('finds the part of the eye that was clicked', () => {
    expect(eyePartAt(10, 0)).toBe('pupil')
    expect(eyePartAt(10, 10 * PUPIL_SHARE + 0.1)).toBe('iris')
    expect(eyePartAt(10, 10.1)).toBe('sclera')
  })

  it('sets the white, iris and pupil of both eyes', () => {
    const { d, regions } = setup(defaultDesign())
    for (const [part, key] of [
      ['sclera', 'sclera'],
      ['iris', 'iris'],
      ['pupil', 'pupil'],
    ] as const) {
      const t: PickTarget = { kind: 'eye', side: 'right', part }
      const info = describePick(d, regions, t)!
      expect(info.color).toBe(d.colors[key])
      expect(info.pile).toBeNull()
      expect(info.parts!.map((p) => p.value)).toEqual(['sclera', 'iris', 'pupil'])
      const next = applyPick(d, regions, t, null, { color: '#123456' })
      expect(next.colors[key]).toBe('#123456')
    }
  })

  it('sets the right iris on its own with heterochromia', () => {
    const base = defaultDesign()
    const d = { ...base, features: { ...base.features, heterochromia: true } }
    const { regions } = setup(d)
    const right: PickTarget = { kind: 'eye', side: 'right', part: 'iris' }
    expect(describePick(d, regions, right)!.color).toBe(d.colors.irisRight)
    expect(describePick(d, regions, right)!.title).toBe('Right eye')
    const next = applyPick(d, regions, right, null, { color: '#abcdef' })
    expect(next.colors.irisRight).toBe('#abcdef')
    expect(next.colors.iris).toBe(d.colors.iris)
    expect(applyPick(d, regions, { ...right, side: 'left' }, null, { color: '#abcdef' }).colors.iris).toBe('#abcdef')
  })

  it('turns a different colour per eye on and off from the eye', () => {
    const d = defaultDesign()
    const { regions } = setup(d)
    const left: PickTarget = { kind: 'eye', side: 'left', part: 'iris' }
    expect(describePick(d, regions, left)!.perEye).toBe(false)
    // On: both eyes keep the iris they show, then the clicked one changes on its own.
    const on = applyPick(d, regions, left, null, { perEye: true })
    expect(on.features.heterochromia).toBe(true)
    expect(on.colors.irisRight).toBe(d.colors.iris)
    const one = applyPick(on, regions, { ...left, side: 'right' }, null, { color: '#aa3300' })
    expect(one.colors.irisRight).toBe('#aa3300')
    expect(one.colors.iris).toBe(d.colors.iris)
    // Off from the right eye: both take the right eye's colour.
    const off = applyPick(one, regions, { ...left, side: 'right' }, null, { perEye: false })
    expect(off.features.heterochromia).toBe(false)
    expect(off.colors.iris).toBe('#aa3300')
  })

  it('offers the socket wall on follow-me eyes only', () => {
    const followMe = withStyle(defaultDesign(), 'followMe')
    const { regions } = setup(followMe)
    const socket: PickTarget = { kind: 'eye', side: 'left', part: 'socket' }
    const info = describePick(followMe, regions, socket)!
    expect(info.parts!.map((p) => p.value)).toContain('socket')
    expect(info.color).toBe(followMe.colors.eyeSocket)
    expect(applyPick(followMe, regions, socket, null, { color: '#222222' }).colors.eyeSocket).toBe('#222222')
    const flat = defaultDesign()
    expect(describePick(flat, regions, socket)!.parts!.map((p) => p.value)).not.toContain('socket')
  })
})
