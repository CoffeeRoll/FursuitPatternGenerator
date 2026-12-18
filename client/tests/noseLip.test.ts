import { describe, expect, it } from 'vitest'
import type { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { sanitizeDesign, type Design } from '../src/model/design'
import type { HeadParams } from '../src/model/params'
import { buildHeadMesh, headRowV } from '../src/render/headGeometry'
import { buildPattern } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

// The nose is a rounded triangle that caps the top-front corner of the snout, its painted outline
// takes in the whole bulge and goes round the front pole, and the lips are two smooth lobes over
// one clean line. Measured the way the pictures are judged: the outline as seen along the way the
// nose faces, and the angles between neighbouring triangles of the viewport mesh.

type V3 = [number, number, number]
type Style = 'toony' | 'realistic'

const bases = (['toony', 'realistic'] as const).flatMap((style) => loadStyledPresets(style).map((p) => ({ style, id: p.id, design: p.design })))
const names = bases.map((b) => [`${b.style} ${b.id}`] as const)
/** Species whose nose really is rounder: wider at the top than at the bottom, but no sharp triangle. */
const ROUNDER = ['bear', 'deer', 'otter', 'dragon']

const designOf = (style: Style, id: string, overrides: Partial<HeadParams> = {}): Design => {
  const design = structuredClone(bases.find((b) => b.style === style && b.id === id)!.design)
  Object.assign(design.params, overrides)
  return design
}

interface Built {
  design: Design
  model: HeadModel
  regions: ReturnType<typeof buildRegions>
  /** The nose outline in 3D, once round the front pole. */
  outline: V3[]
}

function build(design: Design): Built {
  const model = designHead(design)
  const regions = buildRegions(model, design)
  // In (u, v) the ring closes through the front pole (v = 0): those points are not on the outline.
  const outline = regions.nose[0][0].filter(([, v]) => v > 1e-9).map(([u, v]) => model.evalUV(u, v) as V3)
  return { design, model, regions, outline }
}

const cache = new Map<string, Built>()
function base(name: string): Built {
  let b = cache.get(name)
  if (!b) {
    const [style, id] = name.split(' ')
    b = build(designOf(style as Style, id))
    cache.set(name, b)
  }
  return b
}

/**
 * The outline seen along the way the nose faces. The vector area of the loop is the area-weighted
 * mean normal of any surface that spans it, so it needs no mesh.
 */
function seen(pts: V3[]) {
  let ax = 0
  let ay = 0
  let az = 0
  const centre: V3 = [0, 0, 0]
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    ax += a[1] * b[2] - a[2] * b[1]
    ay += a[2] * b[0] - a[0] * b[2]
    az += a[0] * b[1] - a[1] * b[0]
    for (let k = 0; k < 3; k++) centre[k] += a[k] / pts.length
  }
  const sign = az < 0 ? -1 : 1
  const len = Math.hypot(ay, az)
  const ny = (sign * ay) / len
  const nz = (sign * az) / len
  // across the nose, and up its face
  const flat = pts.map((p) => [p[0], p[1] * nz - p[2] * ny] as [number, number])
  let lo = Infinity
  let hi = -Infinity
  let half = 0
  for (const q of flat) {
    lo = Math.min(lo, q[1])
    hi = Math.max(hi, q[1])
    half = Math.max(half, Math.abs(q[0]))
  }
  const widthAt = (y: number) => {
    let w = 0
    for (let i = 0; i < flat.length; i++) {
      const a = flat[i]
      const b = flat[(i + 1) % flat.length]
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
      w = Math.max(w, Math.abs(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])))
    }
    return 2 * w
  }
  return {
    tiltDeg: (Math.atan2(ny, nz) * 180) / Math.PI,
    skew: Math.abs(ax) / len,
    width: 2 * half,
    height: hi - lo,
    /** 0 for an ellipse, 0.67 for a sharp triangle standing on its point. */
    triangularity: 1 - widthAt(lo + 0.25 * (hi - lo)) / widthAt(lo + 0.75 * (hi - lo)),
    normal: [0, ny, nz] as V3,
    centre,
  }
}

function inRing(u: number, v: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i]
    const [uj, vj] = ring[j]
    if (vi > v !== vj > v && u < ui + ((v - vi) / (vj - vi)) * (uj - ui)) inside = !inside
  }
  return inside
}

/** True when the angle round the head only ever runs one way along the outline: one loop round the pole. */
function oneWayRound(ring: [number, number][]): boolean {
  if (ring.length < 3) return false
  const dir = Math.sign(ring[ring.length - 1][0] - ring[0][0])
  for (let i = 1; i < ring.length; i++) if ((ring[i][0] - ring[i - 1][0]) * dir < 0) return false
  return dir !== 0
}

/** The viewport mesh with its vertices marked nose / not nose, as the app paints them. */
function viewportMesh(b: Built) {
  const mesh = buildHeadMesh(b.model)
  const count = mesh.positions.length / 3
  const isNose = new Uint8Array(count)
  const ring = b.regions.nose[0][0] as [number, number][]
  for (let i = 0; i < count; i++) {
    const v = Math.max(mesh.uvs[i * 2 + 1], 1e-5)
    if (v > 0.5) continue
    const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * mesh.uvs[i * 2]))
    if (inRing(u, v, ring)) isNose[i] = 1
  }
  return { mesh, isNose }
}

/** How far the nose's frontmost point is ahead of everything that is not nose (mm). */
function noseLead(b: Built): number {
  const { mesh, isNose } = viewportMesh(b)
  let zNose = -Infinity
  let zOther = -Infinity
  for (let i = 0; i < isNose.length; i++) {
    const z = mesh.positions[i * 3 + 2]
    if (isNose[i]) zNose = Math.max(zNose, z)
    else zOther = Math.max(zOther, z)
  }
  return zNose - zOther
}

/**
 * Angles (degrees) between neighbouring triangles of the viewport mesh within 24 mm of the lip
 * line, leaving out the nose and the quads within 3.5 mm of the line itself (the one crease that
 * is meant to be there).
 */
function lipAngles(b: Built): { p99: number; max: number } {
  const { mesh, isNose } = viewportMesh(b)
  const pos = mesh.positions
  const idx = mesh.indices
  const count = pos.length / 3
  let cols = 0
  while (cols < count && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
  const left = b.model.lip.params.map((q) => b.model.point(q.z, q.theta))
  const lip = [...left, ...left.map((p) => [-p[0], p[1], p[2]])]
  const faceN = new Float32Array(idx.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3
    const c = idx[t + 1] * 3
    const d = idx[t + 2] * 3
    const ux = pos[c] - pos[a]
    const uy = pos[c + 1] - pos[a + 1]
    const uz = pos[c + 2] - pos[a + 2]
    const vx = pos[d] - pos[a]
    const vy = pos[d + 1] - pos[a + 1]
    const vz = pos[d + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    faceN[t] = nx / l
    faceN[t + 1] = ny / l
    faceN[t + 2] = nz / l
  }
  const near = new Uint8Array(count)
  const onLine = new Uint8Array(count)
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  let z0 = Infinity
  for (const p of lip) {
    x0 = Math.min(x0, p[0])
    x1 = Math.max(x1, p[0])
    y0 = Math.min(y0, p[1])
    y1 = Math.max(y1, p[1])
    z0 = Math.min(z0, p[2])
  }
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3]
    const y = pos[i * 3 + 1]
    const z = pos[i * 3 + 2]
    if (x < x0 - 26 || x > x1 + 26 || y < y0 - 26 || y > y1 + 26 || z < z0 - 26) continue
    let d2 = Infinity
    for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
    if (d2 < 24 * 24 && !isNose[i]) near[i] = 1
    if (d2 < 3.5 * 3.5) onLine[i] = 1
  }
  const angle = (t0: number, t1: number) => {
    const d = Math.max(-1, Math.min(1, faceN[t0] * faceN[t1] + faceN[t0 + 1] * faceN[t1 + 1] + faceN[t0 + 2] * faceN[t1 + 2]))
    return (Math.acos(d) * 180) / Math.PI
  }
  const off: number[] = []
  const quads = idx.length / 6
  const qcols = cols - 1
  for (let q = 0; q < quads; q++) {
    const t = q * 6
    const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
    if (!vs.every((v) => near[v]) || vs.some((v) => onLine[v])) continue
    off.push(angle(t, t + 3))
    if ((q + 1) % qcols !== 0) off.push(angle(t, t + 6 + 3))
    if (q + qcols < quads) off.push(angle(t + 3, t + qcols * 6))
  }
  off.sort((a, c) => a - c)
  return { p99: off[Math.min(off.length - 1, Math.floor(0.99 * off.length))], max: off[off.length - 1] }
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const side = (p: [number, number], q: [number, number], r: [number, number]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** The lip line's front part in the front view and its side part in the side view: no crossing. */
function lipCrossesItself(model: HeadModel): boolean {
  const pts = model.lip.params.map((q) => model.point(q.z, q.theta))
  const fs = model.lip.frontStart
  const flat = pts.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]) as [number, number])
  for (let i = 0; i + 1 < flat.length; i++) {
    for (let j = i + 2; j + 1 < flat.length; j++) {
      if (i < fs !== j < fs || i + 1 < fs !== j + 1 < fs) continue
      if (segmentsCross(flat[i], flat[i + 1], flat[j], flat[j + 1])) return true
    }
  }
  return false
}

describe('nose: a rounded triangle on the top-front edge of the snout', () => {
  it.each(names)('%s: leans back over the corner, wider at the top than at the bottom', (name) => {
    const b = base(name)
    const m = seen(b.outline)
    // Faces forward and up (the starting point was a button facing straight ahead: -4.5 to 9 degrees).
    expect(m.tiltDeg).toBeGreaterThan(28)
    expect(m.tiltDeg).toBeLessThan(50)
    expect(m.skew).toBeLessThan(0.02)
    // A triangle with a wide top and a narrower bottom (an ellipse is 0; the old noses 0.04 to 0.29).
    expect(m.triangularity).toBeGreaterThan(ROUNDER.some((id) => name.endsWith(id)) ? 0.28 : 0.38)
    expect(m.triangularity).toBeLessThan(0.62)
    // About the size the sliders ask for.
    expect(Math.abs(m.width - b.design.params.noseWidth)).toBeLessThan(0.2 * b.design.params.noseWidth + 3)
    expect(Math.abs(m.height - b.design.params.noseHeight)).toBeLessThan(0.2 * b.design.params.noseHeight + 3)
    // From above a band of the nose shows: its top end lies well back on the bridge.
    const zs = b.outline.map((p) => p[2])
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(m.height / 3)
  }, 30000)

  it.each(names)('%s: the outline goes round the front pole and the nose is the frontmost thing', (name) => {
    const b = base(name)
    expect(b.regions.nose.length).toBe(1)
    expect(b.regions.nose[0].length).toBe(1)
    const ring = b.regions.nose[0][0].filter(([, v]) => v > 1e-9)
    expect(ring.length).toBeGreaterThan(40)
    // one loop round the pole, keeping clear of it
    expect(oneWayRound(ring as [number, number][])).toBe(true)
    const pole = b.model.evalUV(0, 0)
    expect(b.outline.every((p) => p.every((c) => Number.isFinite(c)))).toBe(true)
    expect(Math.min(...b.outline.map((p) => Math.hypot(p[0] - pole[0], p[1] - pole[1], p[2] - pole[2])))).toBeGreaterThan(1)
    // the lip pads never stick out past the nose
    expect(noseLead(b)).toBeGreaterThan(2)
  }, 30000)

  it.each(names)('%s: nothing of the nose lies outside its painted outline', (name) => {
    const b = base(name)
    const [style, id] = name.split(' ')
    const flatter = designHead(designOf(style as Style, id, { noseProtrusion: 0 }))
    const m = seen(b.outline)
    const n = m.normal
    // how deep the surface lies under a point, looking against the way the nose faces
    const depth = (model: HeadModel, p: V3) => model.entryDistance([p[0], p[1] + 40 * n[1], p[2] + 40 * n[2]], [0, -n[1], -n[2]])
    // In the middle the nose stands further out than with Protrusion at 0 ...
    expect(depth(flatter, m.centre) - depth(b.model, m.centre)).toBeGreaterThan(0.5)
    // ... and a quarter of the way further out than the outline the snout is the same either way:
    // the outline takes in the whole bulge, so the fur round it lies on plain snout.
    for (const p of b.outline) {
      const q: V3 = [m.centre[0] + 1.25 * (p[0] - m.centre[0]), m.centre[1] + 1.25 * (p[1] - m.centre[1]), m.centre[2] + 1.25 * (p[2] - m.centre[2])]
      const d0 = depth(b.model, q)
      const d1 = depth(flatter, q)
      if (!Number.isFinite(d0) || !Number.isFinite(d1)) continue
      expect(Math.abs(d0 - d1), `near x ${p[0].toFixed(0)} y ${p[1].toFixed(0)}`).toBeLessThan(0.6)
    }
  }, 30000)

  it.each([['toony wolf'], ['realistic cat']] as const)('%s: Round ↔ triangle goes from a round button to a sharp triangle', (name) => {
    const [style, id] = name.split(' ')
    const tri = [0, 0.25, 0.5, 0.75, 1].map((noseShape) => seen(build(designOf(style as Style, id, { noseShape })).outline).triangularity)
    expect(tri[0]).toBeLessThan(0.15)
    expect(tri[4]).toBeGreaterThan(0.5)
    for (let i = 1; i < tri.length; i++) expect(tri[i], `step ${i}`).toBeGreaterThan(tri[i - 1])
  }, 60000)

  it.each([['toony ferret'], ['realistic wolf'], ['toony rabbit']] as const)('%s: every extreme of the nose sliders leaves one valid outline round the pole', (name) => {
    const [style, id] = name.split(' ')
    const extremes: Partial<HeadParams>[] = [
      { noseWidth: 20 },
      { noseWidth: 120 },
      { noseHeight: 15 },
      { noseHeight: 90 },
      { noseProtrusion: 0 },
      { noseProtrusion: 35 },
      { noseTilt: 0 },
      { noseTilt: 60 },
      { noseShape: 0 },
      { noseShape: 1 },
    ]
    const problems: string[] = []
    for (const over of extremes) {
      const label = JSON.stringify(over)
      const b = build(designOf(style as Style, id, over))
      if (b.regions.nose.length !== 1 || b.regions.nose[0].length !== 1) problems.push(`${label}: not one outline`)
      const ring = b.regions.nose[0][0].filter(([, v]) => v > 1e-9) as [number, number][]
      if (!oneWayRound(ring)) problems.push(`${label}: the outline doubles back`)
      const pole = b.model.evalUV(0, 0)
      const clear = Math.min(...b.outline.map((p) => Math.hypot(p[0] - pole[0], p[1] - pole[1], p[2] - pole[2])))
      if (!(clear > 0.8)) problems.push(`${label}: the outline comes within ${clear.toFixed(2)} mm of the pole`)
      const m = seen(b.outline)
      if (!(m.width > 8 && m.height > 8)) problems.push(`${label}: outline only ${m.width.toFixed(1)} x ${m.height.toFixed(1)} mm`)
      if (!(m.skew < 0.02)) problems.push(`${label}: lopsided`)
    }
    expect(problems).toEqual([])
  }, 120000)

  it('width, height and protrusion respond all the way round the default: no dead stretch, no jump', () => {
    const d0 = designOf('toony', 'wolf').params
    const steps = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]
    const widths = steps.map((k) => seen(build(designOf('toony', 'wolf', { noseWidth: d0.noseWidth + k })).outline).width)
    const heights = steps.map((k) => seen(build(designOf('toony', 'wolf', { noseHeight: d0.noseHeight + k })).outline).height)
    const fronts = steps.map((k) => designHead(designOf('toony', 'wolf', { noseProtrusion: d0.noseProtrusion + k })).zFront)
    for (const [what, s, least, most] of [['width', widths, 0.2, 2.2], ['height', heights, 0.2, 2.2], ['protrusion', fronts, 0.05, 1.2]] as const) {
      for (let i = 1; i < s.length; i++) {
        expect(s[i] - s[i - 1], `${what} step ${i}`).toBeGreaterThan(least)
        expect(s[i] - s[i - 1], `${what} step ${i}`).toBeLessThan(most)
      }
    }
    expect(widths[12] - widths[0]).toBeGreaterThan(8)
    expect(heights[12] - heights[0]).toBeGreaterThan(8)
    expect(fronts[12] - fronts[0]).toBeGreaterThan(3)
  }, 120000)

  it('a design saved before the Tilt slider existed loads with the default tilt and is otherwise unchanged', () => {
    const saved = designOf('realistic', 'wolf')
    const before = { ...saved.params }
    const params: Partial<HeadParams> = saved.params
    delete params.noseTilt
    const loaded = sanitizeDesign(JSON.parse(JSON.stringify(saved)))
    expect(loaded.params.noseTilt).toBe(32)
    expect({ ...loaded.params, noseTilt: before.noseTilt }).toEqual(before)
  })
})

describe('lips: two smooth lobes over one clean line', () => {
  it.each(names)('%s: one line that does not cross itself and runs level into the mouth corner', (name) => {
    const { model } = base(name)
    expect(lipCrossesItself(model)).toBe(false)
    // The mouth does not hook down at its ends (a frown): where the front curve ends the line is
    // at most a few millimetres above the mouth corner.
    const { params, frontStart } = model.lip
    const y = (i: number) => model.point(params[i].z, params[i].theta)[1]
    expect(y(frontStart) - y(0)).toBeLessThan(5.5)
  }, 30000)

  // A narrow nose on a wide snout ends the two curves in the middle of the snout's front, with the
  // bottoms of the lobes further back than the ends of the curves; a very wide lip on a short snout
  // would carry the curves past the mouth corner. Both used to tangle the line.
  it.each([['realistic wolf'], ['toony bear'], ['realistic rabbit']] as const)('%s: the line stays clean at the extremes of the nose and mouth sliders', (name) => {
    const [style, id] = name.split(' ')
    const extremes: Partial<HeadParams>[] = [
      { noseWidth: 20 },
      { noseWidth: 120 },
      { noseHeight: 15 },
      { noseHeight: 90 },
      { philtrumLength: 0 },
      { philtrumLength: 40 },
      { lipCurve: 0 },
      { lipCurve: 30 },
      { lipWidth: 0.5 },
      { lipWidth: 1.6 },
    ]
    for (const overrides of extremes) {
      const model = designHead(designOf(style as Style, id, overrides))
      expect(lipCrossesItself(model), JSON.stringify(overrides)).toBe(false)
    }
  }, 120000)

  it.each(names)('%s: smooth off the line on the viewport mesh', (name) => {
    const a = lipAngles(base(name))
    // The starting point had ridges and folds here: 99th percentile 10 to 40 degrees, worst 17 to 177.
    expect(a.p99).toBeLessThan(16.5)
    // The toony cat keeps an older crease where its short muzzle meets the face, 13 mm above the line.
    expect(a.max).toBeLessThan(name === 'toony cat' ? 45 : 28)
  }, 30000)

  it.each([['toony rabbit'], ['toony cat'], ['toony wolf']] as const)('%s: Lip puff plumps the lobes all the way from 0 to 1 and the nose stays in front', (name) => {
    const [style, id] = name.split(' ')
    const puffs = [0, 0.25, 0.5, 0.75, 1]
    const built = puffs.map((lipPuff) => build(designOf(style as Style, id, { lipPuff })))
    // probes on the upper lip, 7 mm above the front of the line
    const full = built[4].model
    const probes = full.lip.params.slice(full.lip.frontStart).map((q) => full.point(q.z, q.theta))
    const zAt = (model: HeadModel) =>
      probes.map((p) => {
        const at = model.frontLocate(p[0], p[1] + 7)
        return model.point(at.z, at.theta)[2]
      })
    const flatZ = zAt(built[0].model)
    const growth = built.map((b) => Math.max(...zAt(b.model).map((z, i) => z - flatZ[i])))
    for (let i = 1; i < growth.length; i++) expect(growth[i] - growth[i - 1], `lipPuff ${puffs[i]}`).toBeGreaterThan(0.1)
    // (on the rabbit's short snout the pads are held back where they would pass the nose: about 1 mm here)
    expect(growth[4]).toBeGreaterThan(0.9)
    expect(noseLead(built[4])).toBeGreaterThan(2)
    expect(lipAngles(built[4]).p99).toBeLessThan(22)
  }, 120000)
})

describe('what carries the new nose and lips', () => {
  it('the viewport mesh has its finest rows at the front, where the nose and the lips are', () => {
    const nv = 170
    expect(headRowV(0, nv)).toBe(0)
    expect(headRowV(nv, nv)).toBe(1)
    for (let j = 1; j <= nv; j++) expect(headRowV(j, nv)).toBeGreaterThan(headRowV(j - 1, nv))
    expect(headRowV(1, nv)).toBeLessThan(0.5 / nv)
    expect(headRowV(nv, nv) - headRowV(nv - 1, nv)).toBeGreaterThan(1.2 / nv)
  })

  it('toony bear: a marking that covers a panel but for a sliver is still cut as one mirrored pair', () => {
    const result = buildPattern(designOf('toony', 'bear'), { seamAllowance: 6.35, quality: 'draft' })
    const sides = result.pieces.filter((p) => p.group === 'fur' && p.name.startsWith('Muzzle side'))
    expect(sides.map((p) => p.name)).toEqual(['Muzzle side · Tan muzzle'])
  }, 60000)

  // The foam base is the snout alone: the nose is made separately and glued on. With the pad in
  // them the foam pieces over the top-front corner needed 36 to 41% of stretch on the short snouts.
  it('the snout under the nose: found under the pad, the plain snout beside it, nothing away from it', () => {
    const { model } = base('toony wolf')
    const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    const z = model.zFront - 0.5
    const onNose = model.underNose(z, 0.4)!
    expect(onNose).not.toBeNull()
    // the foam's outside lies under the pad there, well clear of the finished surface
    expect(far(onNose.point, model.point(z, 0.4))).toBeGreaterThan(1.5)
    // the snout's normal there is a unit vector and faces forward like the snout does
    expect(Math.hypot(...onNose.normal)).toBeCloseTo(1, 6)
    expect(onNose.normal[2]).toBeGreaterThan(0.3)
    // beside the nose, on plain snout, the foam's outside is the finished surface itself
    const side = Math.PI / 2
    const zBeside = model.noseEdgeZ(side) - 5
    const beside = model.underNose(zBeside, side)!
    expect(beside).not.toBeNull()
    expect(far(beside.point, model.point(zBeside, side))).toBeLessThan(0.3)
    const nm = model.normal(zBeside, side)
    expect(beside.normal[0] * nm[0] + beside.normal[1] * nm[1] + beside.normal[2] * nm[2]).toBeGreaterThan(0.98)
    expect(model.underNose(model.zFront - 90, 0.4)).toBeNull()
    expect(model.underNose(model.zFront - 75, side)).toBeNull()
  }, 30000)

  // In the pattern's standard quality, with no automatic splitting to hide behind: 'Muzzle top' needed 41% (cat) and 36% (rabbit) with the pad in it.
  it.each([['realistic cat'], ['realistic rabbit']] as const)('%s: the foam pieces are cut for the snout under the nose and lie flat', (name) => {
    const [style, id] = name.split(' ')
    const result = buildPattern(designOf(style as Style, id), { seamAllowance: 6.35, quality: 'normal', autoSplit: 0 })
    const muzzle = result.pieces.filter((p) => p.group === 'foam' && p.name.startsWith('Muzzle'))
    expect(muzzle.length).toBeGreaterThan(1)
    for (const p of muzzle) expect(p.stats.maxStretch, p.name).toBeLessThan(0.13)
    expect(result.warnings.filter((w) => w.includes('(foam)'))).toEqual([])
  }, 120000)
})
