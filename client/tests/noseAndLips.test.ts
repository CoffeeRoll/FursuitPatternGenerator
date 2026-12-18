import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { pointInPoly } from '../src/model/paramPath'
import { buildHeadMesh } from '../src/render/headGeometry'
import { toonify } from '../src/model/baseStyle'
import type { Design } from '../src/model/design'
import type { HeadParams } from '../src/model/params'
import type { Vec3 } from '../src/geometry/vec'
import { loadStyledPresets } from './presetLoader'

type Style = 'toony' | 'realistic'
const presets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => presets[style].find((p) => p.id === id)!.design
const bases = (['toony', 'realistic'] as const).flatMap((style) => presets[style].map((p) => ({ key: `${style} ${p.id}`, id: p.id, design: p.design, params: p.design.params })))

// The 24 default heads, built the way the app builds them, are shared by the tests below.
const built = new Map<string, HeadModel>()
const defaultHead = (b: { key: string; design: Design }): HeadModel => {
  let m = built.get(b.key)
  if (!m) built.set(b.key, (m = designHead(b.design)))
  return m
}

/** Species whose nose really is rounder: wider at the top than at the bottom, but no clear triangle asked. */
const ROUNDER = ['bear', 'otter', 'deer', 'dragon']

const deg = (rad: number) => (rad * 180) / Math.PI

/** How far up the nose a point is, in the nose's own frame (mm from its middle). */
function upOf(m: HeadModel, p: Vec3): number {
  const { origin, up } = m.noseFrame
  return (p[0] - origin[0]) * up[0] + (p[1] - origin[1]) * up[1] + (p[2] - origin[2]) * up[2]
}

/** The nose outline (left half) as it looks along the nose's normal: [across, up] in mm. */
function seenOutline(m: HeadModel): [number, number][] {
  return m.noseOutline.map((q) => {
    const p = m.point(q.z, q.theta)
    return [p[0], upOf(m, p)]
  })
}

/** Full width of the outline at one height. */
function widthAt(o: [number, number][], b: number): number {
  let a = 0
  for (let i = 1; i < o.length; i++) {
    const [a0, b0] = o[i - 1]
    const [a1, b1] = o[i]
    if ((b0 - b) * (b1 - b) <= 0 && b0 !== b1) a = Math.max(a, a0 + ((a1 - a0) * (b - b0)) / (b1 - b0))
  }
  return 2 * a
}

/** 1 - (width a quarter of the way up) / (width three quarters of the way up): 0 for an ellipse, 2/3 for a sharp triangle. */
function triangularity(m: HeadModel): number {
  const o = seenOutline(m)
  const bs = o.map((q) => q[1])
  const lo = Math.min(...bs)
  const hi = Math.max(...bs)
  return 1 - widthAt(o, lo + 0.25 * (hi - lo)) / widthAt(o, lo + 0.75 * (hi - lo))
}

/** The sharpest turn between two neighbouring stretches of the outline, and the largest turn the wrong way (a dent), in degrees. */
function turns(m: HeadModel): { sharpest: number; dent: number } {
  const o = seenOutline(m)
  let sharpest = 0
  let dent = 0
  for (let i = 2; i < o.length; i++) {
    const d0 = [o[i - 1][0] - o[i - 2][0], o[i - 1][1] - o[i - 2][1]]
    const d1 = [o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]]
    const l = Math.hypot(d0[0], d0[1]) * Math.hypot(d1[0], d1[1])
    if (l < 1e-9) continue
    // From the top centre round the left side to the bottom the outline turns one way only.
    const a = deg(Math.atan2((d0[0] * d1[1] - d0[1] * d1[0]) / l, (d0[0] * d1[0] + d0[1] * d1[1]) / l))
    sharpest = Math.max(sharpest, Math.abs(a))
    dent = Math.max(dent, a)
  }
  return { sharpest, dent }
}

/** How far the front pole is from the bottom and from the top of the outline, seen along the nose's normal (mm). */
function poleRoom(m: HeadModel): { below: number; above: number } {
  const bs = seenOutline(m).map((q) => q[1])
  const b = upOf(m, m.point(m.zFront, 0))
  return { below: b - Math.min(...bs), above: Math.max(...bs) - b }
}

/** Times the outline crosses itself in the (theta, v) chart the regions are built in. */
function chartCrossings(m: HeadModel): number {
  const c = m.noseOutline.map((q) => [q.theta, m.vOfZ(q.z)])
  const side = (a: number[], b: number[], p: number[]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
  let n = 0
  for (let i = 1; i < c.length; i++)
    for (let j = i + 2; j < c.length; j++)
      if (side(c[i - 1], c[i], c[j - 1]) * side(c[i - 1], c[i], c[j]) < 0 && side(c[j - 1], c[j], c[i - 1]) * side(c[j - 1], c[j], c[i]) < 0) n++
  return n
}

/** Angle of a direction above straight ahead, in the head's middle plane (degrees). */
const elevation = (n: Vec3) => deg(Math.atan2(n[1], n[2]))

function expectValidOutline(m: HeadModel, label: string, room: number) {
  const o = m.noseOutline
  expect(o.length, label).toBeGreaterThan(20)
  expect(o.every((q) => Number.isFinite(q.z) && Number.isFinite(q.theta) && q.theta >= 0 && q.theta <= Math.PI + 1e-9), label).toBe(true)
  expect(o[0].theta, label).toBeCloseTo(0, 6)
  expect(o[o.length - 1].theta, label).toBeCloseTo(Math.PI, 6)
  // The front pole is inside, clear of the edge: the fur never reaches the pole.
  expect(Math.min(...o.map((q) => m.vOfZ(q.z))), label).toBeGreaterThan(0.003)
  const r = poleRoom(m)
  expect(r.below, `${label}: pole above the bottom of the nose`).toBeGreaterThan(room)
  expect(r.above, `${label}: pole below the top of the nose`).toBeGreaterThan(room)
  expect(chartCrossings(m), label).toBe(0)
  // (On the smallest nose the outline's steps are 0.7 mm long: a hundredth of a millimetre of
  // rounding in the surface turns one of them the wrong way by a degree. A dent would be many.)
  expect(turns(m).dent, `${label}: no dent or cusp`).toBeLessThan(2)
}

describe('nose: a rounded triangle on the top-front edge of the snout', () => {
  it('is a rounded triangle on every base', { timeout: 60_000 }, () => {
    for (const b of bases) {
      const m = defaultHead(b)
      const tri = triangularity(m)
      if (ROUNDER.includes(b.id)) expect(tri, b.key).toBeGreaterThan(0.2)
      else expect(tri, b.key).toBeGreaterThanOrEqual(0.4)
      // Rounded corners: no stretch of the outline (57 points on the half) turns sharply.
      expect(turns(m).sharpest, b.key).toBeLessThan(35)
      const o = seenOutline(m)
      expect(Math.abs(o[0][0]), b.key).toBeLessThan(0.05)
      expect(Math.abs(o[o.length - 1][0]), b.key).toBeLessThan(0.05)
      expect(Math.min(...o.map((q) => q[0])), b.key).toBeGreaterThan(-0.05)
      expectValidOutline(m, b.key, 3.5)
    }
  })

  it('the shape slider runs from a round button to a clear triangle', () => {
    for (const [style, id] of [['toony', 'wolf'], ['realistic', 'ferret']] as const) {
      const p = find(style, id).params
      expect(Math.abs(triangularity(new HeadModel({ ...p, noseShape: 0 }))), id).toBeLessThanOrEqual(0.1)
      expect(triangularity(new HeadModel({ ...p, noseShape: 1 })), id).toBeGreaterThanOrEqual(0.55)
    }
  })

  it('straddles the corner where the bridge turns down into the front, and shows from above', () => {
    for (const b of bases) {
      const m = defaultHead(b)
      const tilt = elevation(m.noseFrame.normal)
      expect(m.noseFrame.normal[0], b.key).toBe(0)
      expect(tilt, b.key).toBeGreaterThanOrEqual(30)
      expect(tilt, b.key).toBeLessThanOrEqual(50)
      // Its top edge lies on the bridge, where the snout faces more upward than the nose does;
      // its bottom point on the front, which faces more forward.
      const top = m.noseOutline[0]
      const low = m.noseOutline[m.noseOutline.length - 1]
      expect(elevation(m.normal(top.z, top.theta)), `${b.key} top`).toBeGreaterThan(tilt + 5)
      expect(elevation(m.normal(low.z, low.theta)), `${b.key} bottom`).toBeLessThan(tilt - 5)
      // From above, at least a third of its height shows.
      const zs = m.noseOutline.map((q) => q.z)
      const bs = seenOutline(m).map((q) => q[1])
      expect(Math.max(...zs) - Math.min(...zs), b.key).toBeGreaterThan((Math.max(...bs) - Math.min(...bs)) / 3)
    }
  })

  it('the tilt slider turns it from facing straight ahead to lying back on the bridge', () => {
    const p = find('toony', 'wolf').params
    const depth = (m: HeadModel) => {
      const zs = m.noseOutline.map((q) => q.z)
      return Math.max(...zs) - Math.min(...zs)
    }
    const ahead = new HeadModel({ ...p, noseTilt: 0 })
    const back = new HeadModel({ ...p, noseTilt: 60 })
    expect(elevation(ahead.noseFrame.normal)).toBeCloseTo(0, 1)
    expect(elevation(back.noseFrame.normal)).toBeCloseTo(60, 1)
    const usual = depth(defaultHead({ key: 'toony wolf', design: find('toony', 'wolf') }))
    expect(depth(ahead)).toBeLessThan(usual)
    expect(depth(back)).toBeGreaterThan(usual)
  })

  it('stays one valid outline around the front pole at every slider extreme', { timeout: 60_000 }, () => {
    const extremes: Partial<HeadParams>[] = [
      { noseShape: 0 },
      { noseShape: 1 },
      { noseWidth: 20 },
      { noseWidth: 120 },
      { noseHeight: 15 },
      { noseHeight: 90 },
      { noseProtrusion: 0 },
      { noseProtrusion: 35 },
      { noseTilt: 0 },
      { noseTilt: 60 },
      { noseWidth: 120, noseHeight: 90 },
    ]
    // A tight corner (wolf, dragon), big domes on short snouts (rabbit, cat), a small mustelid.
    for (const [style, id] of [['toony', 'wolf'], ['toony', 'rabbit'], ['toony', 'cat'], ['realistic', 'dragon'], ['realistic', 'ferret']] as const)
      for (const over of extremes) expectValidOutline(new HeadModel({ ...find(style, id).params, ...over }), `${style} ${id} ${JSON.stringify(over)}`, 1.5)
  })

  it('makes a nose too big for its snout smaller until it fits', () => {
    const p = find('realistic', 'ferret').params
    const usual = new HeadModel(p)
    const huge = new HeadModel({ ...p, noseWidth: 120 })
    expect(huge.noseFrame.halfWidth).toBeGreaterThan(usual.noseFrame.halfWidth)
    expect(huge.noseFrame.halfWidth).toBeLessThan(30) // 60 was asked for
    expectValidOutline(huge, 'huge', 1.5)
  })

  it('the outline is the edge of the pad', () => {
    for (const [style, id] of [['toony', 'wolf'], ['realistic', 'ferret'], ['toony', 'cat']] as const) {
      // Without lip pads, a head with and without nose protrusion differs by the nose pad alone.
      const p = { ...find(style, id).params, lipPuff: 0 }
      const m = new HeadModel(p)
      const flat = new HeadModel({ ...p, noseProtrusion: 0 })
      const lift = (z: number, theta: number) => {
        const a = m.point(z, theta)
        const b = flat.point(z, theta)
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      }
      expect(m.noseOutline.length, id).toBe(flat.noseOutline.length)
      let widest = flat.point(flat.noseOutline[0].z, flat.noseOutline[0].theta)
      m.noseOutline.forEach((q, i) => {
        expect(q.z, id).toBeCloseTo(flat.noseOutline[i].z, 6)
        expect(q.theta, id).toBeCloseTo(flat.noseOutline[i].theta, 6)
        expect(lift(q.z, q.theta), `${id}: level on the outline`).toBeLessThan(0.05)
        const at = flat.point(q.z, q.theta)
        if (at[0] > widest[0]) widest = at
      })
      const inside = flat.frontLocate(0.7 * widest[0], widest[1])
      const outside = flat.frontLocate(1.1 * widest[0] + 1, widest[1])
      expect(lift(inside.z, inside.theta), `${id}: raised inside`).toBeGreaterThan(0.25)
      expect(lift(outside.z, outside.theta), `${id}: level outside`).toBeLessThan(0.02)
      expect(lift(m.zFront - 0.5, 0), `${id}: raised at the front pole`).toBeGreaterThan(1)
    }
  })

  it('builds the regions with a very tall nose', { timeout: 60_000 }, () => {
    const d = structuredClone(find('realistic', 'wolf'))
    d.params.noseHeight = 90
    const regions = buildRegions(designHead(d), d)
    expect(regions.nose.length).toBe(1)
  })
})

function segmentsCross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const side = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9
}

/**
 * The lip line is one clean line from the mouth corner to the centre under the nose: no turn
 * between two of its points sharper than `turn` degrees, no step back or above the nose's
 * bottom point by more than `slack` mm, no crossing.
 */
function expectCleanLipLine(m: HeadModel, label: string, turn: number, slack: number) {
  const { params, frontStart } = m.lip
  const pts = params.map((q) => m.point(q.z, q.theta))
  for (const p of pts) expect(p.every((c) => Number.isFinite(c)), label).toBe(true)
  let sharpest = 0
  for (let i = 2; i < pts.length; i++) {
    const d0 = [pts[i - 1][0] - pts[i - 2][0], pts[i - 1][1] - pts[i - 2][1], pts[i - 1][2] - pts[i - 2][2]]
    const d1 = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]]
    const l = Math.hypot(d0[0], d0[1], d0[2]) * Math.hypot(d1[0], d1[1], d1[2])
    if (l > 1e-9) sharpest = Math.max(sharpest, deg(Math.acos(Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / l)))))
  }
  expect(sharpest, label).toBeLessThan(turn)
  // Along the side it only goes forward; across the front only toward the middle.
  for (let i = 1; i <= frontStart; i++) expect(pts[i][2], label).toBeGreaterThan(pts[i - 1][2] - slack)
  for (let i = frontStart + 1; i < pts.length; i++) expect(pts[i][0], label).toBeLessThan(pts[i - 1][0] + 0.05)
  // It does not cross itself: the side part seen from the side, the front part from the front.
  const flat = pts.map((p, i) => (i >= frontStart ? [p[0], p[1]] : [p[2], p[1]]))
  for (let i = 0; i + 1 < flat.length; i++)
    for (let j = i + 2; j + 1 < flat.length; j++)
      if (i < frontStart === j < frontStart && i + 1 < frontStart === j + 1 < frontStart) expect(segmentsCross(flat[i], flat[i + 1], flat[j], flat[j + 1]), `${label}: segments ${i} and ${j}`).toBe(false)
  const end = pts[pts.length - 1]
  expect(Math.abs(end[0]), label).toBeLessThan(0.01)
  expect(params[params.length - 1].theta, label).toBe(Math.PI)
  // It ends below the bottom point of the nose: the philtrum lies between them.
  const low = m.noseOutline[m.noseOutline.length - 1]
  expect(end[1], label).toBeLessThan(m.point(low.z, low.theta)[1] + (slack > 0.05 ? slack : 0))
}

/**
 * How smooth the lips are on the mesh the viewport shows: the angles (degrees) between
 * triangles that share an edge, over the cells whose corners are all within 24 mm of the lip
 * line and off the painted nose. The cells within 3.5 mm of the line are left out: the crease
 * itself is meant to turn. `p99` is the angle 99 in 100 of those edges stay under, `sharpest`
 * the largest, `noseLead` how far the nose is ahead of everything else on the head (mm).
 */
function lipZone(model: HeadModel, design: Design): { edges: number; p99: number; sharpest: number; noseLead: number } {
  const mesh = buildHeadMesh(model)
  const pos = mesh.positions
  const tri = mesh.indices
  const n = pos.length / 3
  // The size of the grid: every vertex of the first row has the same v.
  let cols = 0
  while (cols < n && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
  const nu = cols - 1
  const nv = n / cols - 1
  const nose = buildRegions(model, design).nose
  const lip = model.lip.params.map((q) => model.point(q.z, q.theta))
  const near = new Uint8Array(n)
  const onLine = new Uint8Array(n)
  let zNose = -Infinity
  let zOther = -Infinity
  for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1]
    const z = pos[i * 3 + 2]
    const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, (2 * mesh.uvs[i * 2] - 1) * Math.PI))
    const v = Math.max(mesh.uvs[i * 2 + 1], 1e-5)
    const isNose = v <= 0.5 && nose.some((poly) => pointInPoly(u, v, poly))
    if (isNose) zNose = Math.max(zNose, z)
    else zOther = Math.max(zOther, z)
    // The line is given on the left half of the head; the right half mirrors it.
    const x = Math.abs(pos[i * 3])
    let d2 = Infinity
    for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
    if (d2 < 24 * 24 && !isNose) near[i] = 1
    if (d2 < 3.5 * 3.5) onLine[i] = 1
  }
  // Unit normals of the triangles.
  const fn = new Float64Array(tri.length)
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3
    const b = tri[t + 1] * 3
    const c = tri[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz)
    fn[t] = nx / l
    fn[t + 1] = ny / l
    fn[t + 2] = nz / l
  }
  const between = (t0: number, t1: number) => deg(Math.acos(Math.max(-1, Math.min(1, fn[t0] * fn[t1] + fn[t0 + 1] * fn[t1 + 1] + fn[t0 + 2] * fn[t1 + 2]))))
  const angles: number[] = []
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i
      const corners = [a, a + 1, a + cols, a + cols + 1]
      if (!corners.every((k) => near[k]) || corners.some((k) => onLine[k])) continue
      // A cell is two triangles, cut along one diagonal (a, b, c) (b, d, c) or the other (a, b, d) (a, d, c).
      const t = (j * nu + i) * 6
      const i1 = (i + 1) % nu
      const next = (j * nu + i1) * 6
      const found = [
        // across the cell's own diagonal
        between(t, t + 3),
        // across the edge shared with the next cell of the row (the last cell of a row meets the first)
        between(tri[t + 2] === a + cols ? t + 3 : t, tri[next + 2] === j * cols + i1 + cols ? next : next + 3),
        // across the edge shared with the cell of the next row
        j + 1 < nv ? between(t + 3, t + nu * 6) : NaN,
      ]
      for (const x of found) if (Number.isFinite(x)) angles.push(x)
    }
  angles.sort((x, y) => x - y)
  return { edges: angles.length, p99: angles[Math.min(angles.length - 1, Math.floor(0.99 * angles.length))] ?? 0, sharpest: angles[angles.length - 1] ?? 0, noseLead: zNose - zOther }
}

describe('lips: one clean line under two smooth lobes', () => {
  it('the lip line runs from the mouth corner to the centre under the nose without a kink', () => {
    // Between two of its 72 points the line turns by 10 to 26 degrees, and by up to 34 at the
    // bottom of the curve where a round snout tip is already turning under (the ferrets, the
    // toony deer): seen from below the line swings there from running across the snout to
    // running forward to the philtrum. A kink would be a turn of 60 or more. Under the toony
    // ferret's round tip the line also runs along one slice of the snout for a few points, and
    // the lip's own relief moves them a tenth of a millimetre back and forth: hence the slack.
    for (const b of bases) expectCleanLipLine(defaultHead(b), b.key, 40, 0.3)
  })

  it('the lips are smooth on the mesh the viewport shows', () => {
    for (const b of bases) {
      const zone = lipZone(defaultHead(b), b.design)
      expect(zone.edges, b.key).toBeGreaterThan(5000)
      // 99 in 100 edges turn by less than 7 to 15 degrees, the sharpest by 12 to 25. Two bases
      // keep a fold that is not the lips' and is in the zone only because it is near the line:
      // the toony cat where its very short snout meets the cheek (31 degrees), the toony
      // ferret in the valley between the whisker pad and the face (33; both older than the lips).
      const fold = b.key === 'toony cat' || b.key === 'toony ferret'
      expect(zone.p99, b.key).toBeLessThan(fold ? 20 : 16)
      expect(zone.sharpest, b.key).toBeLessThan(fold ? 40 : 28)
      // The pads stay behind the tip of the nose (by 2 to 9 mm).
      expect(zone.noseLead, b.key).toBeGreaterThan(1.5)
    }
  }, 120_000)

  it('the puffiest lips stay behind the nose and do not fold over', () => {
    for (const b of bases) {
      const d = structuredClone(b.design)
      d.params.lipPuff = 1
      const zone = lipZone(designHead(d), d)
      // Full pads are 10 mm high where the snout has the room: 99 in 100 edges stay under 7 to
      // 20 degrees, single edges where a pad meets the cheek reach 20 to 53.
      expect(zone.p99, b.key).toBeLessThan(24)
      expect(zone.sharpest, b.key).toBeLessThan(65)
      expect(zone.noseLead, b.key).toBeGreaterThan(1.5)
    }
  }, 120_000)

  it('stays one clean line under smooth lobes at every extreme of the mouth sliders', () => {
    const extremes: Partial<HeadParams>[] = [
      { lipPuff: 0 },
      { philtrumLength: 0 },
      { philtrumLength: 40 },
      { lipCurve: 0 },
      { lipCurve: 30 },
      { lipWidth: 0.5 },
      { lipWidth: 1.6 },
      { mouthCornerOffset: -60 },
      { mouthCornerOffset: 40 },
    ]
    for (const [style, id] of [['toony', 'wolf'], ['toony', 'rabbit'], ['toony', 'ferret'], ['realistic', 'ferret'], ['realistic', 'dragon']] as const)
      for (const over of extremes) {
        const d = structuredClone(find(style, id))
        Object.assign(d.params, over)
        const label = `${style} ${id} ${JSON.stringify(over)}`
        const m = designHead(d)
        // The deepest curves turn by up to 36 degrees between two points of the line; with no
        // philtrum the line ends on the bottom point of the nose.
        expectCleanLipLine(m, label, 45, 0.5)
        const zone = lipZone(m, d)
        expect(zone.p99, label).toBeLessThan(24)
        expect(zone.sharpest, label).toBeLessThan(65)
        expect(zone.noseLead, label).toBeGreaterThan(1.5)
      }
  }, 120_000)

  it('toony lip curves are as deep for their width under a wide nose as under a small one', () => {
    for (const { id, design } of presets.realistic) {
      const t = toonify(design.params)
      expect(t.lipCurve, id).toBeCloseTo(design.params.lipCurve * Math.max(1, t.noseWidth / 40), 6)
    }
    expect(toonify(find('realistic', 'wolf').params).lipCurve).toBeGreaterThan(12)
    expect(toonify(find('realistic', 'cat').params).lipCurve).toBe(find('realistic', 'cat').params.lipCurve)
  })
})
