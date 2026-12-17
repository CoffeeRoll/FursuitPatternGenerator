import type { HeadModel } from '../model/headModel'
import type { Design } from '../model/design'
import {
  type MouthGeometry,
  indexAtArc,
  lerpLip,
  palatePoint,
  tongueHalfWidth,
  tongueSize,
  toothPositions,
  troughPoint,
} from '../model/mouth'
import { type Vec3, add, cross, normalize, scale, sub } from '../geometry/vec'
import type { MeshArrays } from './headGeometry'

export interface MouthPart {
  mesh: MeshArrays
  color: string
  /** true when the part moves with the lower jaw */
  jaw: boolean
}

/** Grid mesh from a point function over (i in [0, nu], j in [0, nv]). */
export function gridMesh(nu: number, nv: number, f: (i: number, j: number) => Vec3, flip = false): MeshArrays {
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      positions.set(f(i, j), (j * cols + i) * 3)
      uvs[(j * cols + i) * 2] = i / nu
      uvs[(j * cols + i) * 2 + 1] = j / nv
    }
  const indices = new Uint32Array(nu * nv * 6)
  let k = 0
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.set(flip ? [a, d, b, a, c, d] : [a, b, d, a, d, c], k)
      k += 6
    }
  return withNormals({ positions, normals: new Float32Array(0), uvs, indices })
}

/** Area-weighted vertex normals; vertices at the same position share a normal. */
export function withNormals(m: MeshArrays): MeshArrays {
  const n = m.positions.length / 3
  const keyOf = (i: number) =>
    `${Math.round(m.positions[3 * i] * 100)},${Math.round(m.positions[3 * i + 1] * 100)},${Math.round(m.positions[3 * i + 2] * 100)}`
  const canon = new Int32Array(n)
  const seen = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const k = keyOf(i)
    const e = seen.get(k)
    if (e === undefined) {
      seen.set(k, i)
      canon[i] = i
    } else canon[i] = e
  }
  const acc = new Float64Array(n * 3)
  const P = m.positions
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = m.indices[t] * 3
    const b = m.indices[t + 1] * 3
    const c = m.indices[t + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const idx of [m.indices[t], m.indices[t + 1], m.indices[t + 2]]) {
      const q = canon[idx] * 3
      acc[q] += nx
      acc[q + 1] += ny
      acc[q + 2] += nz
    }
  }
  const normals = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const q = canon[i] * 3
    const l = Math.hypot(acc[q], acc[q + 1], acc[q + 2]) || 1
    normals[3 * i] = acc[q] / l
    normals[3 * i + 1] = acc[q + 1] / l
    normals[3 * i + 2] = acc[q + 2] / l
  }
  return { ...m, normals }
}

export function mergeMeshes(list: MeshArrays[]): MeshArrays {
  let nv = 0
  let ni = 0
  for (const m of list) {
    nv += m.positions.length / 3
    ni += m.indices.length
  }
  const positions = new Float32Array(nv * 3)
  const normals = new Float32Array(nv * 3)
  const uvs = new Float32Array(nv * 2)
  const indices = new Uint32Array(ni)
  let vo = 0
  let io = 0
  for (const m of list) {
    positions.set(m.positions, vo * 3)
    if (m.normals.length) normals.set(m.normals, vo * 3)
    if (m.uvs.length) uvs.set(m.uvs, vo * 2)
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + vo
    vo += m.positions.length / 3
    io += m.indices.length
  }
  return { positions, normals, uvs, indices }
}

/** A slightly curved cone (tooth) with an elliptical base. */
function tooth(base: Vec3, dir: Vec3, along: Vec3, width: number, depth: number, height: number, curve: Vec3): MeshArrays {
  const d = normalize(dir)
  const a = normalize(along)
  const b = normalize(cross(d, a))
  const seg = 10
  const rings = 6
  return gridMesh(seg, rings, (i, j) => {
    const t = j / rings
    const phi = (2 * Math.PI * i) / seg
    const r = Math.pow(1 - t, 0.85)
    const c = add(add(base, scale(d, height * t)), scale(curve, height * 0.18 * t * t))
    return add(add(c, scale(a, Math.cos(phi) * r * width * 0.5)), scale(b, Math.sin(phi) * r * depth * 0.5))
  })
}

/**
 * Meshes for the inside of the mouth, the tongue and the teeth in rest pose
 * (jaw closed). Parts with `jaw: true` are rotated with the lower jaw.
 */
export function buildMouthParts(model: HeadModel, mouth: MouthGeometry, design: Design): MouthPart[] {
  const f = design.features
  const p = model.p
  const parts: MouthPart[] = []
  const last = mouth.lip.length - 1
  const nAcross = 16

  if (f.movingJaw) {
    // Palate: flat ruled surface between the left and right lip lines, nudged up a little.
    parts.push({
      mesh: gridMesh(nAcross, last, (i, j) => add(palatePoint(mouth, j, -1 + (2 * i) / nAcross), [0, 1.2, 0])),
      color: design.colors.mouth,
      jaw: false,
    })
    // Lower lining (trough) and its back wall.
    parts.push({
      mesh: gridMesh(nAcross, last, (i, j) => troughPoint(mouth, j, -1 + (2 * i) / nAcross), true),
      color: design.colors.mouth,
      jaw: true,
    })
    parts.push({
      mesh: gridMesh(nAcross, 6, (i, j) => {
        const s = -1 + (2 * i) / nAcross
        const top = palatePoint(mouth, 0, s)
        const bottom = troughPoint(mouth, 0, s)
        const t = j / 6
        return [top[0], top[1] + (bottom[1] - top[1]) * t, top[2]]
      }),
      color: design.colors.mouth,
      jaw: true,
    })
    if (f.tongue) parts.push({ mesh: tongueMesh(mouth, p.tongueLength, p.tongueWidth), color: design.colors.tongue, jaw: true })
  }

  if (f.teeth !== 'none' && (f.movingJaw || f.teeth === 'fangs')) {
    const upper: MeshArrays[] = []
    const lower: MeshArrays[] = []
    const positions = toothPositions(mouth, f.teeth, p.toothSize)
    for (const side of [1, -1]) {
      for (const tp of positions) {
        const i = indexAtArc(mouth, tp.s)
        const at = lerpLip(mouth, i)
        const ahead = lerpLip(mouth, Math.min(last, i + 0.5))
        const behind = lerpLip(mouth, Math.max(0, i - 0.5))
        let along = sub(ahead, behind)
        if (Math.hypot(...along) < 1e-6) along = [0, 0, 1]
        const mir = (v: Vec3): Vec3 => [v[0] * side, v[1], v[2]]
        const size = tp.canine ? p.fangSize : p.toothSize
        const width = tp.canine ? p.fangSize * 0.42 : p.toothSize * 0.8
        // Without a moving jaw the fangs hang just outside the closed lip.
        const inset = f.movingJaw ? 0.85 : 1.02
        const base: Vec3 = mir([at[0] * inset, at[1] + (f.movingJaw ? 1.5 : 0.5), at[2]])
        const inward: Vec3 = mir([-Math.sign(at[0] || 1), 0, 0])
        upper.push(tooth(base, [0, -1, 0], mir(along), width, width * 0.75, size, inward))
        if (f.movingJaw) {
          const lsize = tp.canine ? p.fangSize * 0.7 : p.toothSize * 0.85
          const lbase: Vec3 = mir([at[0] * inset, at[1] - 1.5, at[2] - (tp.canine ? p.toothSize * 0.6 : 0)])
          lower.push(tooth(lbase, [0, 1, 0], mir(along), width * 0.9, width * 0.7, lsize, inward))
        }
      }
    }
    if (upper.length) parts.push({ mesh: mergeMeshes(upper), color: design.colors.teeth, jaw: false })
    if (lower.length) parts.push({ mesh: mergeMeshes(lower), color: design.colors.teeth, jaw: true })
  }
  return parts
}

/** Tongue resting on the floor of the lower lining. */
export function tongueMesh(mouth: MouthGeometry, lengthFrac: number, widthFrac: number): MeshArrays {
  const last = mouth.lip.length - 1
  const { L, W, T, z0 } = tongueSize(mouth, lengthFrac, widthFrac)
  // lip sample index at a given z (lip z increases toward the front)
  const iAtZ = (z: number) => {
    for (let i = 1; i <= last; i++) if (mouth.lip[i][2] >= z) return i - 1 + (z - mouth.lip[i - 1][2]) / Math.max(1e-9, mouth.lip[i][2] - mouth.lip[i - 1][2])
    return last
  }
  const nu = 24
  const nv = 24
  return gridMesh(nu, nv, (i, j) => {
    const xi = -1 + (2 * j) / nv
    const z = z0 + ((xi + 1) / 2) * L
    const idx = iAtZ(z)
    const floor = troughPoint(mouth, idx, 0)
    const local = lerpLip(mouth, idx)
    const hw = Math.min(tongueHalfWidth(W, xi), local[0] * 0.92)
    const phi = (2 * Math.PI * i) / nu
    const up = Math.sin(phi)
    const h = hw / Math.max(1e-6, W)
    return [hw * Math.cos(phi), floor[1] + T * 0.35 + (up > 0 ? T * 0.6 : T * 0.3) * up * h, z]
  }, true)
}
