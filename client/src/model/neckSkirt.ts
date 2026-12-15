/**
 * The neck skirt: fur sewn to the head's neck opening that hangs down over the
 * wearer's neck and drapes onto the shoulders.
 *
 * Built as one profile per angle around the neck: from the edge of the neck
 * opening it falls straight down, and wherever the wearer (the mannequin plus
 * the ease) is in the way it is pushed out over them. Like cloth, it never
 * comes back in once pushed out. Each profile is then cut to the skirt length
 * along the fur, longer at the front for a bib.
 */
import type { Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'
import type { NeckSkirt } from './design'
import { mannequinSdf, wearerFrame } from './mannequin'
import type { MeshArrays } from '../render/headGeometry'

/** Profiles around the neck. */
const N_AROUND = 128
/** Samples down each profile. */
const N_DOWN = 48
/** Vertical step while building a profile (mm). */
const STEP = 3

export interface SkirtSurface {
  /** u: angle around the neck (0 = centre front, +π/2 = the +x side; periodic). v: 0 at the head, 1 at the hem. */
  eval(u: number, v: number): Vec3
  /** Lowest point of the hem (mm). */
  hemY: number
  /** Length along the fur at the back and at the centre front (mm). */
  lengths: { back: number; front: number }
}

/** Length of the skirt at angle u (0 = front): the bib adds length towards the front. */
export function skirtLength(skirt: NeckSkirt, u: number): number {
  const f = (1 + Math.cos(u)) / 2
  return skirt.length + skirt.bib * f * f
}

/** Seam angles (u) between the pieces, and each piece's span. */
export function skirtPanels(pieces: NeckSkirt['pieces']): { id: string; name: string; u0: number; u1: number; side: 'C' | 'L' }[] {
  const P = Math.PI
  if (pieces === 2)
    return [
      { id: 'front', name: 'Neck skirt front', u0: -P / 2, u1: P / 2, side: 'C' },
      { id: 'back', name: 'Neck skirt back', u0: P / 2, u1: (3 * P) / 2, side: 'C' },
    ]
  if (pieces === 4)
    return [
      { id: 'front', name: 'Neck skirt front', u0: -P / 4, u1: P / 4, side: 'C' },
      { id: 'side', name: 'Neck skirt side', u0: P / 4, u1: (3 * P) / 4, side: 'L' },
      { id: 'back', name: 'Neck skirt back', u0: (3 * P) / 4, u1: (5 * P) / 4, side: 'C' },
    ]
  return [
    { id: 'front', name: 'Neck skirt front', u0: -P / 6, u1: P / 6, side: 'C' },
    { id: 'frontSide', name: 'Neck skirt front side', u0: P / 6, u1: P / 2, side: 'L' },
    { id: 'backSide', name: 'Neck skirt back side', u0: P / 2, u1: (5 * P) / 6, side: 'L' },
    { id: 'back', name: 'Neck skirt back', u0: (5 * P) / 6, u1: (7 * P) / 6, side: 'C' },
  ]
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

  const cols = N_AROUND
  const grid = new Float64Array(cols * (N_DOWN + 1) * 3)
  let hemY = Infinity
  for (let i = 0; i < cols; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / cols
    const sx = Math.sin(phi)
    const cz = Math.cos(phi)
    const free = (r: number, y: number) => room(r * sx, y, zc + r * cz)
    const pushOut = (r: number, y: number) => {
      for (let it = 0; it < 200; it++) {
        const d = free(r, y)
        if (d >= 0) break
        r += Math.max(0.5, -d + 0.5)
      }
      return r
    }
    const length = skirtLength(skirt, phi)
    const top = edgeAt(edge, phi)
    let r = pushOut(top.r, top.y)
    let y = top.y
    const pr: number[] = [top.r]
    const py: number[] = [top.y]
    if (r > top.r + 0.5) {
      pr.push(r)
      py.push(y)
    }
    let s = 0
    for (let it = 0; it < 1000 && s < length + 4 * STEP; it++) {
      const yn = y - STEP
      const rn = pushOut(r, yn)
      s += Math.hypot(rn - r, STEP)
      r = rn
      y = yn
      pr.push(r)
      py.push(y)
    }
    // Let the fabric round over the shoulders instead of folding sharply.
    for (let it = 0; it < 12; it++) {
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
  return { eval: evalUV, hemY, lengths: { back: skirtLength(skirt, Math.PI), front: skirtLength(skirt, 0) } }
}

/** Render mesh of the skirt (outward normals; uv = (around, down)). */
export function buildSkirtMesh(surface: SkirtSurface, nu = 160, nv = 40): MeshArrays {
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const normals = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const at = (i: number, j: number) => surface.eval(-Math.PI + (2 * Math.PI * i) / nu, j / nv)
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
