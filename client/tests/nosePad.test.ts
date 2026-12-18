import { describe, expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'
import { nosePlan, triangularity } from '../src/model/noseShape'
import { buildNose } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'

type Style = 'toony' | 'realistic'
type Vec = [number, number, number]
const DEG = Math.PI / 180

const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const all = (['toony', 'realistic'] as const).flatMap((style) => sets[style].map((p) => [`${style} ${p.id}`, style, p.id] as const))
const withParams = (style: Style, id: string, params: Partial<Design['params']>): HeadModel => {
  const design = find(style, id)
  Object.assign(design.params, params)
  return designHead(design)
}
// Each base at its default settings is built once for the whole file.
const built = new Map<string, HeadModel>()
const base = (style: Style, id: string): HeadModel => {
  const key = `${style} ${id}`
  if (!built.has(key)) built.set(key, designHead(find(style, id)))
  return built.get(key)!
}

const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The nose as the viewport mesh shows it: which way it faces, how much of it shows from above, how far it leads. */
function noseStats(model: HeadModel): { tilt: number; topShare: number; lead: number } {
  const { positions, normals, indices } = buildHeadMesh(model)
  const count = positions.length / 3
  const gauge = new Float32Array(count).fill(9)
  let front = -Infinity
  let other = -Infinity
  for (let i = 0; i < count; i++) {
    const q: Vec = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]
    if (q[2] < model.zNose - 100) continue
    gauge[i] = model.noseGauge(q)
    if (gauge[i] < 1) front = Math.max(front, q[2])
    else other = Math.max(other, q[2])
  }
  let sy = 0
  let sz = 0
  let area = 0
  let top = 0
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]]
    if (gauge[a] >= 1 || gauge[b] >= 1 || gauge[c] >= 1) continue
    const n = faceNormal(positions, a, b, c)
    const size = Math.hypot(n[0], n[1], n[2])
    if (size < 1e-9) continue
    // The mesh's own normals say which way is out.
    const out = n[0] * normals[3 * a] + n[1] * normals[3 * a + 1] + n[2] * normals[3 * a + 2] < 0 ? -1 : 1
    sy += out * n[1]
    sz += out * n[2]
    area += size
    if ((out * n[1]) / size > 0.5) top += size
  }
  return { tilt: Math.atan2(sy, sz) / DEG, topShare: top / area, lead: front - other }
}

/** Twice the triangle's area, along its normal. */
function faceNormal(positions: ArrayLike<number>, a: number, b: number, c: number): Vec {
  const ux = positions[3 * b] - positions[3 * a]
  const uy = positions[3 * b + 1] - positions[3 * a + 1]
  const uz = positions[3 * b + 2] - positions[3 * a + 2]
  const vx = positions[3 * c] - positions[3 * a]
  const vy = positions[3 * c + 1] - positions[3 * a + 1]
  const vz = positions[3 * c + 2] - positions[3 * a + 2]
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
}

/**
 * Folds in the viewport mesh around the mouth: the angles (degrees) between neighbouring triangles
 * within 24 mm of the lip line, leaving out the nose and the crease along the line itself (3.5 mm).
 */
function lipCreases(model: HeadModel): { p99: number; max: number } {
  const { positions, indices } = buildHeadMesh(model)
  const count = positions.length / 3
  const line = model.lip.params.map((q) => model.point(q.z, q.theta))
  const box = { y0: Infinity, y1: -Infinity, z0: Infinity }
  for (const q of line) {
    box.y0 = Math.min(box.y0, q[1] - 24)
    box.y1 = Math.max(box.y1, q[1] + 24)
    box.z0 = Math.min(box.z0, q[2] - 24)
  }
  const toLine = (x: number, y: number, z: number): number => {
    let best = Infinity
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]
      const b = line[i + 1]
      const u: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const t = Math.min(1, Math.max(0, ((x - a[0]) * u[0] + (y - a[1]) * u[1] + (z - a[2]) * u[2]) / (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1)))
      best = Math.min(best, Math.hypot(x - a[0] - t * u[0], y - a[1] - t * u[1], z - a[2] - t * u[2]))
    }
    return best
  }
  const normalOf = new Map<number, Vec>()
  const byEdge = new Map<number, number[]>()
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]]
    const x = Math.abs(positions[3 * a] + positions[3 * b] + positions[3 * c]) / 3
    const y = (positions[3 * a + 1] + positions[3 * b + 1] + positions[3 * c + 1]) / 3
    const z = (positions[3 * a + 2] + positions[3 * b + 2] + positions[3 * c + 2]) / 3
    if (z < box.z0 || y < box.y0 || y > box.y1) continue
    const d = toLine(x, y, z)
    if (d > 24 || d <= 3.5 || model.noseGauge([x, y, z]) < 1) continue
    const n = faceNormal(positions, a, b, c)
    const size = Math.hypot(n[0], n[1], n[2])
    if (size < 1e-9) continue
    normalOf.set(t, [n[0] / size, n[1] / size, n[2] / size])
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(p, q) * count + Math.max(p, q)
      const list = byEdge.get(key)
      if (list) list.push(t)
      else byEdge.set(key, [t])
    }
  }
  const angles: number[] = []
  for (const list of byEdge.values()) {
    if (list.length !== 2) continue
    const m = normalOf.get(list[0])!
    const n = normalOf.get(list[1])!
    angles.push(Math.acos(Math.min(1, Math.max(-1, m[0] * n[0] + m[1] * n[1] + m[2] * n[2]))) / DEG)
  }
  angles.sort((p, q) => p - q)
  return { p99: angles[Math.floor(0.99 * (angles.length - 1))], max: angles[angles.length - 1] }
}

/** The nose's edge on each meridian, and how the surface stands above the snout the foam is cut to. */
function rimStats(model: HeadModel): { pole: number; thick: number; bare: number; inside: number; outside: number } {
  const rim = model.noseRim
  const n = rim.length - 1
  const front = model.point(model.zFront, 0)
  const out = { pole: Infinity, thick: 0, bare: 0, inside: -Infinity, outside: Infinity }
  for (let i = 0; i <= n; i++) {
    const theta = (Math.PI * i) / n
    out.pole = Math.min(out.pole, dist(model.point(rim[i], theta), front))
    for (const t of [0.25, 0.5, 0.75]) {
      const z = rim[i] + t * (model.zFront - rim[i])
      out.inside = Math.max(out.inside, model.noseGauge(model.point(z, theta)))
      out.thick = Math.max(out.thick, dist(model.point(z, theta), model.foamPoint(z, theta)))
    }
    out.outside = Math.min(out.outside, model.noseGauge(model.point(rim[i] - 2, theta)))
    // Over the top and the sides of the snout nothing but the nose stands off the foam.
    if (theta < 80 * DEG) out.bare = Math.max(out.bare, dist(model.point(rim[i] - 3, theta), model.foamPoint(rim[i] - 3, theta)))
  }
  return out
}

describe('nose outline', () => {
  it('goes from a round button to a rounded triangle with the shape slider', () => {
    const tri = [0, 0.3, 0.6, 0.85, 1].map((shape) => triangularity(nosePlan(shape).outline))
    expect(tri[0]).toBeLessThan(0.1)
    expect(tri[2]).toBeGreaterThanOrEqual(0.4)
    expect(tri[4]).toBeGreaterThanOrEqual(0.55)
    for (let i = 1; i < tri.length; i++) expect(tri[i]).toBeGreaterThan(tri[i - 1])
  })

  it('is widest above the middle, narrows to a rounded tip at the bottom and has no sharp corner', () => {
    for (const shape of [0.3, 0.6, 1]) {
      const outline = nosePlan(shape).outline
      const last = outline.length - 1
      expect(outline[0][0]).toBeCloseTo(0, 6)
      expect(outline[0][1]).toBeCloseTo(-1, 6)
      expect(outline[last][0]).toBeCloseTo(0, 6)
      expect(outline[last][1]).toBeCloseTo(1, 6)
      let widest = outline[0]
      for (const q of outline) if (q[0] > widest[0]) widest = q
      expect(widest[1]).toBeGreaterThan(0.1)
      // The outline's direction, from pointing right at the tip to pointing left at the top, turns a little at a time.
      let turn = 0
      let before = 0
      for (let i = 0; i < last; i++) {
        const heading = Math.atan2(outline[i + 1][1] - outline[i][1], outline[i + 1][0] - outline[i][0])
        turn = Math.max(turn, Math.abs(heading - before))
        before = heading
      }
      turn = Math.max(turn, Math.abs(Math.PI - before))
      expect(turn).toBeLessThan(20 * DEG)
    }
  })
})

describe('nose on the top front edge of the snout', () => {
  it.each(all)('%s: faces forward and up, shows from above and is the frontmost thing on the head', (_name, style, id) => {
    const s = noseStats(base(style, id))
    expect(s.tilt).toBeGreaterThan(30)
    expect(s.tilt).toBeLessThan(50)
    expect(s.topShare).toBeGreaterThan(1 / 3)
    expect(s.lead).toBeGreaterThan(2)
  })

  it.each(all)('%s: the painted outline is the rim of the bulge and goes round the front pole', (_name, style, id) => {
    const model = base(style, id)
    const s = rimStats(model)
    // Paint on the bulge, none beside it: on the nose inside the outline, off it just outside.
    expect(s.inside).toBeLessThan(1)
    expect(s.outside).toBeGreaterThan(1)
    expect(s.thick).toBeGreaterThan(3)
    expect(s.bare).toBeLessThan(0.15)
    // The fur's hole covers the pole of the surface with room to spare.
    expect(s.pole).toBeGreaterThan(5)
    // One ring: along the pole's edge of the map, then once round the nose's edge, which is never at the pole.
    const [[ring]] = buildNose(model)
    expect(ring.length).toBe(2 * model.noseRim.length + 2)
    for (let i = 2; i < ring.length - 1; i++) {
      expect(ring[i][0]).toBeLessThanOrEqual(ring[i - 1][0])
      expect(ring[i][1]).toBeGreaterThan(0)
    }
  })

  it('Front ↔ top turns the nose from the front of the snout over the edge onto its top', () => {
    for (const [style, id] of [['toony', 'wolf'], ['toony', 'ferret'], ['realistic', 'cat']] as const) {
      const tilt = [0, 0.5, 1].map((nosePosition) => noseStats(withParams(style, id, { nosePosition })).tilt)
      expect(Math.abs(tilt[0])).toBeLessThan(8)
      expect(tilt[1]).toBeGreaterThan(tilt[0] + 15)
      expect(tilt[2]).toBeGreaterThan(tilt[1] + 10)
    }
  })

  it('Nose height: the built nose grows with the slider, then stays at the tallest that fits', { timeout: 60000 }, () => {
    for (const [style, id] of [['toony', 'cat'], ['realistic', 'wolf'], ['toony', 'rabbit']] as const) {
      const built: number[] = []
      for (let h = 15; h <= 90; h += 3) built.push(withParams(style, id, { noseHeight: h }).noseFrame.halfHeight)
      // Never shorter for a higher setting (it used to step down by an eighth at a time above the fit).
      for (let i = 1; i < built.length; i++) expect(built[i]).toBeGreaterThan(built[i - 1] - 0.05)
      expect(built[built.length - 1]).toBeGreaterThan(built[0] + 5)
    }
  })

  it('the stop behind the snout stays where it is when the nose is pushed out or moved on top', { timeout: 60000 }, () => {
    // (The stop is looked for on the carved snout: with the nose pad on the top line it used to jump 30-40 mm forward onto the pad's back edge.)
    const stops = (style: Style, id: string, key: 'noseProtrusion' | 'nosePosition', values: number[]) => values.map((v) => withParams(style, id, { [key]: v }).zStop)
    for (const s of [stops('toony', 'bear', 'noseProtrusion', [12, 18, 19, 22, 35]), stops('toony', 'base', 'nosePosition', [0.5, 0.75, 0.8, 1])]) {
      expect(Math.max(...s) - Math.min(...s)).toBeLessThan(5)
    }
  })

  it('stays one outline round the front pole at every extreme of the nose sliders', () => {
    const extremes: Partial<Design['params']>[] = [
      { noseWidth: 20 }, { noseWidth: 120 }, { noseHeight: 15 }, { noseHeight: 90 }, { noseProtrusion: 0 }, { noseProtrusion: 35 },
      { noseShape: 0 }, { noseShape: 1 }, { nosePosition: 0 }, { nosePosition: 1 },
    ]
    for (const [style, id] of [['toony', 'ferret'], ['realistic', 'wolf'], ['toony', 'rabbit'], ['realistic', 'dragon']] as const) {
      for (const params of extremes) {
        const model = withParams(style, id, params)
        const s = rimStats(model)
        expect(model.noseRim.every((z) => Number.isFinite(z))).toBe(true)
        expect(s.pole).toBeGreaterThan(4)
        expect(s.inside).toBeLessThan(1)
        expect(s.outside).toBeGreaterThan(1)
        const lip = model.lip.params
        expect(lip.every((q) => Number.isFinite(q.z) && Number.isFinite(q.theta))).toBe(true)
        expect(lip[lip.length - 1].theta).toBe(Math.PI)
      }
    }
  }, 60000)
})

describe('smooth lips', () => {
  // Where a short toony snout meets the cheek there is a crease at the far end of the lip line
  // (it is older than the pads and not part of them): those three bases get more room.
  const shortSnout = ['toony cat', 'toony ferret', 'toony rabbit']
  it.each(all)('%s: two smooth pads, no folds or ridges beside the lip line', (name, style, id) => {
    const s = lipCreases(base(style, id))
    expect(s.p99).toBeLessThan(16)
    expect(s.max).toBeLessThan(shortSnout.includes(name) ? 36 : 25)
  })

  // (At full puff the pads are twice as high as at the default on the same width, so they are
  // more tightly curved: the limits are wider than at the default, in proportion.)
  it('stay smooth with the lip puff all the way up', () => {
    for (const [style, id] of [['toony', 'ferret'], ['toony', 'wolf'], ['realistic', 'cat'], ['realistic', 'fox']] as const) {
      const s = lipCreases(withParams(style, id, { lipPuff: 1 }))
      expect(s.p99).toBeLessThan(24)
      expect(s.max).toBeLessThan(shortSnout.includes(`${style} ${id}`) ? 40 : 32)
    }
  })
})

describe('lip puff', () => {
  // The highest the upper lip's pads stand off the carved snout, below and beside the nose.
  const padHeight = (model: HeadModel): number => {
    let most = 0
    for (let deg = 100; deg <= 170; deg += 5) {
      for (let z = model.zFront - 25; z < model.zFront - 1; z += 1.5) {
        const q = model.point(z, deg * DEG)
        if (model.noseGauge(q) > 1.05) most = Math.max(most, dist(q, model.foamPoint(z, deg * DEG)))
      }
    }
    return most
  }
  // Up to the default the pads grow in every direction; beyond it there is no more room between
  // the lip line and the nose, so they keep their width and get higher. (They used to shrink
  // to stay in proportion, and ended up lower at 1 than at 0.5.)
  it.each(all)('%s: the pads get plumper all the way up the slider', (_name, style, id) => {
    const quarter = padHeight(withParams(style, id, { lipPuff: 0.25 }))
    const half = padHeight(withParams(style, id, { lipPuff: 0.5 }))
    const three = padHeight(withParams(style, id, { lipPuff: 0.75 }))
    const full = padHeight(withParams(style, id, { lipPuff: 1 }))
    expect(half).toBeGreaterThan(0.5)
    expect(half).toBeGreaterThan(1.2 * quarter)
    expect(three).toBeGreaterThan(1.2 * half)
    expect(full).toBeGreaterThan(1.5 * half)
  })
})

describe('foam under the nose and the lips', () => {
  it('is cut to the snout: the nose and the lip pads are separate pieces on top of it', () => {
    const offFoam = (model: HeadModel): number => {
      // The front of the snout below the nose, where the upper lip's pads are.
      let most = 0
      for (let deg = 100; deg <= 170; deg += 5) {
        for (let z = model.zFront - 25; z < model.zFront - 1; z += 1.5) {
          const q = model.point(z, deg * DEG)
          if (model.noseGauge(q) > 1.05) most = Math.max(most, dist(q, model.foamPoint(z, deg * DEG)))
        }
      }
      return most
    }
    const puffed = withParams('toony', 'ferret', { lipPuff: 1 })
    const flat = withParams('toony', 'ferret', { lipPuff: 0 })
    expect(offFoam(puffed)).toBeGreaterThan(1)
    expect(offFoam(flat)).toBeLessThan(0.05)
    expect(rimStats(puffed).thick).toBeGreaterThan(3)
    // Away from the snout the foam is the head itself.
    const z = puffed.zBack + 0.25 * (puffed.zFront - puffed.zBack)
    expect(dist(puffed.point(z, 1), puffed.foamPoint(z, 1))).toBeLessThan(1e-9)
  })
})
