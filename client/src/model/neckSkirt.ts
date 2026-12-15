/**
 * The fur neck: sewn to the head's neck opening, it runs taut down to the
 * shoulders and on down the chest and back.
 *
 * Built as one profile per angle around the neck, in the half-plane through
 * the neck's axis: the profile is the taut line (the outer hull) from the edge
 * of the neck opening around the wearer (the mannequin plus the ease). So it
 * goes straight from the opening to where it meets the shoulders and follows
 * them from there, which makes the triangle shape from the front. Where
 * nothing is in the way (e.g. down the back) it hangs straight down. Each
 * profile is cut to its length along the fur: the front, back and shoulder
 * lengths, blended around the neck.
 */
import type { Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'
import type { NeckSkirt } from './design'
import { TEMPLATE_FLOOR, mannequinSdf, wearerFrame } from './mannequin'
import type { MeshArrays } from '../render/headGeometry'

/** Profiles around the neck. */
const N_AROUND = 96
/** Samples down each profile. */
const N_DOWN = 48
/** Vertical step while building a profile (mm). */
const STEP = 5

export interface SkirtSurface {
  /** u: angle around the neck (0 = centre front, +π/2 = the +x side; periodic). v: 0 at the head, 1 at the hem. */
  eval(u: number, v: number): Vec3
  /** Lowest point of the hem (mm). */
  hemY: number
}

/** Length of the neck along the fur at angle u (0 = centre front, ±π/2 = the shoulders). */
export function skirtLength(skirt: NeckSkirt, u: number): number {
  const c = Math.cos(u)
  const f = Math.max(0, c) ** 2
  const b = Math.max(0, -c) ** 2
  return skirt.front * f + skirt.back * b + skirt.shoulder * (1 - f - b)
}

/** Side seams: a little behind the shoulders, so the front pieces are the wider ones (as is usual). */
export const SIDE_U = 0.55 * Math.PI
/** The throat panel's seams, either side of the centre front. */
export const THROAT_U = Math.PI / 4

export interface SkirtPanel {
  id: string
  name: string
  /** Outline in (u, v), counter-clockwise, closed. u may run past ±π (it wraps). */
  ring: [number, number][]
  /** 'L' pieces are cut as a mirror pair (the other one sits at -u). */
  side: 'C' | 'L'
  /** Which neck band it belongs to. */
  tier: 'upper' | 'lower' | 'full'
  /** Part of the throat panel (its own colour). */
  throat: boolean
}

/** Where the upper neck meets the lower neck at angle u (v). */
export function tierV(skirt: NeckSkirt, u: number): number {
  return Math.min(0.8, skirt.upper / skirtLength(skirt, u))
}

/**
 * The pieces in (u, v). Tiered (the usual fursuit neck): an upper neck band
 * and a lower neck, each cut at the centre front, the sides and the centre
 * back, every piece cut twice, mirrored. Simple: one front and one back piece.
 * A throat colour adds a seam down each side of the throat and chest.
 */
export function skirtPanels(skirt: NeckSkirt): SkirtPanel[] {
  const P = Math.PI
  const tiered = skirt.layout === 'tiered'
  const throat = skirt.throat !== null
  // Cuts around one half of the neck (0 = centre front .. π = centre back).
  const cuts = throat ? [0, THROAT_U, SIDE_U, P] : [0, SIDE_U, P]
  const bands: { tier: SkirtPanel['tier']; top: (u: number) => number; bottom: (u: number) => number }[] = tiered
    ? [
        { tier: 'upper', top: () => 0, bottom: (u) => tierV(skirt, u) },
        { tier: 'lower', top: (u) => tierV(skirt, u), bottom: () => 1 },
      ]
    : [{ tier: 'full', top: () => 0, bottom: () => 1 }]
  const out: SkirtPanel[] = []
  for (const band of bands)
    for (let c = 0; c + 1 < cuts.length; c++) {
      let u0 = cuts[c]
      let u1 = cuts[c + 1]
      const isThroat = throat && c === 0
      const where = isThroat ? 'throat' : c === cuts.length - 2 ? 'back' : throat ? 'side' : 'front'
      // Without centre seams the pieces on the centre line are cut whole.
      let side: SkirtPanel['side'] = 'L'
      if (!tiered && u0 === 0) {
        u0 = -u1
        side = 'C'
      } else if (!tiered && u1 === P) {
        u1 = 2 * P - u0
        side = 'C'
      }
      const label = band.tier === 'upper' ? 'Upper neck' : band.tier === 'lower' ? 'Lower neck' : 'Neck'
      const what = band.tier === 'lower' && where === 'throat' ? 'chest' : where
      out.push({
        id: `${band.tier}-${what}`,
        name: `${label} ${what}`,
        ring: cell(u0, u1, band.top, band.bottom),
        side,
        tier: band.tier,
        throat: isThroat,
      })
    }
  return out
}

/** Counter-clockwise outline of u0..u1 between two curves down the neck. */
function cell(u0: number, u1: number, top: (u: number) => number, bottom: (u: number) => number): [number, number][] {
  const n = Math.max(4, Math.ceil(((u1 - u0) / Math.PI) * 24))
  const ring: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n
    ring.push([u, top(u)])
  }
  for (let i = n; i >= 0; i--) {
    const u = u0 + ((u1 - u0) * i) / n
    ring.push([u, bottom(u)])
  }
  ring.push(ring[0])
  return ring
}

/**
 * Edge of the neck opening (the same opening as `buildNeck` cuts), as points
 * around the neck axis: angle, distance from the axis, height.
 */
function openingEdge(model: HeadModel): { phi: number; r: number; y: number }[] {
  const p = model.p
  const wh = model.wearerHead()
  const aN = wh.radii[0] + p.neckOpeningExtra / 2
  const bN = wh.radii[2] + p.neckOpeningExtra / 2
  const zc = wh.center[2]
  const z0 = Math.max(zc - bN, model.zBack + 8)
  const z1 = Math.min(zc + bN, model.zFront - 8)
  const thAt = (z: number) => {
    const t = (z - zc) / bN
    const hw = aN * Math.sqrt(Math.max(0, 1 - t * t))
    return Math.max(model.bottomLocate(hw, z), Math.PI / 2 + 0.04)
  }
  const half: Vec3[] = []
  // Across the back (where the opening may be cut off by the back of the head)...
  const th0 = thAt(z0)
  for (let i = 0; i <= 8; i++) half.push(model.point(z0, Math.PI + (th0 - Math.PI) * (i / 8)))
  // ...along the side...
  const n = 60
  for (let i = 1; i < n; i++) {
    const z = z0 + ((z1 - z0) * i) / n
    half.push(model.point(z, thAt(z)))
  }
  // ...and across the front.
  const th1 = thAt(z1)
  for (let i = 0; i <= 8; i++) half.push(model.point(z1, th1 + (Math.PI - th1) * (i / 8)))
  const out: { phi: number; r: number; y: number }[] = []
  for (const q of half) {
    const x = Math.abs(q[0])
    const dz = q[2] - zc
    const r = Math.hypot(x, dz)
    out.push({ phi: Math.atan2(x, dz), r, y: q[1] })
    if (x > 1e-6) out.push({ phi: -Math.atan2(x, dz), r, y: q[1] })
  }
  out.sort((a, b) => a.phi - b.phi)
  return out
}

function edgeAt(edge: { phi: number; r: number; y: number }[], phi: number): { r: number; y: number } {
  const n = edge.length
  let i = 0
  while (i < n && edge[i].phi < phi) i++
  const a = i === 0 ? { ...edge[n - 1], phi: edge[n - 1].phi - 2 * Math.PI } : edge[i - 1]
  const b = i === n ? { ...edge[0], phi: edge[0].phi + 2 * Math.PI } : edge[i]
  const t = b.phi - a.phi > 1e-9 ? (phi - a.phi) / (b.phi - a.phi) : 0
  return { r: a.r + (b.r - a.r) * t, y: a.y + (b.y - a.y) * t }
}

export function buildSkirt(model: HeadModel, skirt: NeckSkirt): SkirtSurface | null {
  const edge = openingEdge(model)
  if (edge.length < 8) return null
  const zc = model.wearerHead().center[2]
  const { center, scale: k } = wearerFrame(model)
  // Distance outside the wearer plus the ease (negative = in the way).
  const room = (x: number, y: number, z: number) =>
    mannequinSdf((x - center[0]) / k, (y - center[1]) / k, (z - center[2]) / k) * k - skirt.ease

  const floorY = center[1] + (TEMPLATE_FLOOR + 5) * k
  const cols = N_AROUND
  const grid = new Float64Array(cols * (N_DOWN + 1) * 3)
  let hemY = Infinity
  for (let i = 0; i < cols; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / cols
    const sx = Math.sin(phi)
    const cz = Math.cos(phi)
    const free = (r: number, y: number) => room(r * sx, y, zc + r * cz)
    const length = skirtLength(skirt, phi)
    let top = edgeAt(edge, phi)
    // Start outside the wearer even if the face reaches past the opening.
    for (let it = 0; it < 200 && free(top.r, top.y) < 0; it++) top = { r: top.r + Math.max(0.5, -free(top.r, top.y) + 0.5), y: top.y }
    // The wearer's outline below the opening in this half-plane: outermost radius per height.
    const yEnd = Math.max(top.y - length - 40, floorY)
    const sy: number[] = []
    const sr: number[] = []
    let guess = top.r
    for (let y = top.y - STEP; y >= yEnd; y -= STEP) {
      const R = outerRadius(free, y, guess)
      sy.push(y)
      sr.push(R)
      if (R >= 0) guess = R
    }
    // Taut line around it (gift wrapping the outer hull from the top).
    const pr: number[] = [top.r]
    const py: number[] = [top.y]
    let cr = top.r
    let cy = top.y
    let from = 0
    for (;;) {
      let best = 0
      let at = -1
      for (let j = from; j < sy.length; j++) {
        if (sr[j] < 0) continue
        const slope = (sr[j] - cr) / (cy - sy[j])
        if (slope >= best) {
          best = slope
          at = j
        }
      }
      if (at < 0 || best <= 1e-6) {
        // Nothing further out below: hang straight down.
        pr.push(cr)
        py.push(Math.min(cy - STEP, top.y - length - 40))
        break
      }
      cr = sr[at]
      cy = sy[at]
      pr.push(cr)
      py.push(cy)
      from = at + 1
      if (from >= sy.length) {
        pr.push(cr)
        py.push(top.y - length - 40)
        break
      }
    }
    // Round the corners a little, like cloth.
    for (let it = 0; it < 3; it++) {
      for (let j = 1; j < pr.length - 1; j++) {
        pr[j] = 0.25 * pr[j - 1] + 0.5 * pr[j] + 0.25 * pr[j + 1]
        py[j] = 0.25 * py[j - 1] + 0.5 * py[j] + 0.25 * py[j + 1]
      }
    }
    // Resample by length along the fur.
    const acc = [0]
    for (let j = 1; j < pr.length; j++) acc.push(acc[j - 1] + Math.hypot(pr[j] - pr[j - 1], py[j] - py[j - 1]))
    let seg = 1
    for (let j = 0; j <= N_DOWN; j++) {
      const target = (length * j) / N_DOWN
      while (seg < acc.length - 1 && acc[seg] < target) seg++
      const t = Math.min(1, Math.max(0, (target - acc[seg - 1]) / Math.max(1e-9, acc[seg] - acc[seg - 1])))
      const rr = pr[seg - 1] + (pr[seg] - pr[seg - 1]) * t
      const yy = py[seg - 1] + (py[seg] - py[seg - 1]) * t
      const o = (i * (N_DOWN + 1) + j) * 3
      grid[o] = rr * sx
      grid[o + 1] = yy
      grid[o + 2] = zc + rr * cz
      if (j === N_DOWN) hemY = Math.min(hemY, yy)
    }
  }

  const evalUV = (u: number, v: number): Vec3 => {
    let f = ((u + Math.PI) / (2 * Math.PI)) * cols
    f = ((f % cols) + cols) % cols
    const i0 = Math.floor(f)
    const i1 = (i0 + 1) % cols
    const a = f - i0
    const g = Math.min(N_DOWN, Math.max(0, v * N_DOWN))
    const j0 = Math.min(N_DOWN - 1, Math.floor(g))
    const b = g - j0
    const out: Vec3 = [0, 0, 0]
    for (let c = 0; c < 3; c++) {
      const p00 = grid[(i0 * (N_DOWN + 1) + j0) * 3 + c]
      const p01 = grid[(i0 * (N_DOWN + 1) + j0 + 1) * 3 + c]
      const p10 = grid[(i1 * (N_DOWN + 1) + j0) * 3 + c]
      const p11 = grid[(i1 * (N_DOWN + 1) + j0 + 1) * 3 + c]
      out[c] = (1 - a) * ((1 - b) * p00 + b * p01) + a * ((1 - b) * p10 + b * p11)
    }
    return out
  }
  return { eval: evalUV, hemY }
}

/**
 * Outermost distance from the neck axis at which the wearer (plus ease) is in
 * the way at height y, or -1 when nothing is. `free` is the room left at a
 * radius (negative inside). Starts from a nearby guess.
 */
function outerRadius(free: (r: number, y: number) => number, y: number, guess: number): number {
  const R_MAX = 600
  let inside: number
  let outside: number
  let r = Math.max(1, guess + 40)
  if (free(r, y) < 0) {
    // Already inside: step out until clear.
    inside = r
    while (r < R_MAX && free(r, y) < 0) {
      inside = r
      r += Math.max(1, -free(r, y))
    }
    if (r >= R_MAX) return R_MAX
    outside = r
  } else {
    // Outside: walk in (the room is about the distance to the wearer) until something is hit.
    outside = r
    for (;;) {
      const d = free(r, y)
      if (d < 0) break
      outside = r
      r -= Math.max(1, d)
      if (r <= 0) return -1
    }
    inside = r
  }
  for (let i = 0; i < 8; i++) {
    const m = (inside + outside) / 2
    if (free(m, y) < 0) inside = m
    else outside = m
  }
  return outside
}

/** Render mesh of the skirt from u0 to u1 around the neck (outward normals; uv = (around, down)). */
export function buildSkirtMesh(surface: SkirtSurface, u0 = -Math.PI, u1 = Math.PI, nv = 40): MeshArrays {
  const nu = Math.max(8, Math.round(((u1 - u0) / (2 * Math.PI)) * 160))
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const normals = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const at = (i: number, j: number) => surface.eval(u0 + ((u1 - u0) * i) / nu, j / nv)
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const o = j * cols + i
      const p = at(i, j)
      positions.set(p, o * 3)
      // Outward normal: down the fur × around the neck.
      const du = sub3(at(i + 1, j), at(i - 1, j))
      const dv = sub3(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1)))
      const nx = dv[1] * du[2] - dv[2] * du[1]
      const ny = dv[2] * du[0] - dv[0] * du[2]
      const nz = dv[0] * du[1] - dv[1] * du[0]
      const l = Math.hypot(nx, ny, nz) || 1
      normals.set([nx / l, ny / l, nz / l], o * 3)
      uvs.set([i / nu, j / nv], o * 2)
    }
  const indices = new Uint32Array(nu * nv * 6)
  let k = 0
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.set([a, c, b, b, c, d], k)
      k += 6
    }
  return { positions, normals, uvs, indices }
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
