import type { HandpawDesign, ToeId } from './design'
import { REGION, type PawMesh } from './mesh'
import { evalPaw, nearestPad, smoothstep, toeField, type PawShape, type V3 } from './shape'

/**
 * The finger escapes opened up, for the 3D view and the guide's pictures.
 *
 * Flip-top: the palm opens along the toe flap's faced edge (the toe patch's line on the palm, as the pattern cuts it),
 * and the toes, with the back above a line level with where that opening meets the paw's edge, fold back over the back
 * of the paw. Near its line the fold curls round, so the back stays in one piece; the palm and the sides come apart
 * along the opening, and the lining shows inside.
 *
 * Bean flaps: each flap bean lifts from its wrist end, sewn down at its end toward the toe tip. Under it are the
 * trimmed fur, the slit and the fingertip pushed out through it.
 */

/** How far an open flip-top's toes fold back (radians): nearly flat over the back of the paw. */
export const FLIP_FOLD = (172 * Math.PI) / 180
/** How far an open bean flap lifts (radians). */
export const FLAP_LIFT = (125 * Math.PI) / 180

export interface FlipHinge {
  /** The fold line across the back of the paw: its height along the hand and how far out of the back it lies. */
  y: number
  z: number
  /** Within this distance of the line the fold curls round instead of turning all the way (mm). */
  curl: number
}

/** An open bean flap: where it sits, turned up about its sewn end. */
export interface BeanFlap {
  toe: ToeId
  /** Its middle, and its axes: along the toe (toward the tip when shut), across it, and out of its top face. */
  centre: V3
  along: V3
  across: V3
  normal: V3
  /** Half-length, half-width and half-thickness. */
  size: V3
}

/** A fingertip out through a bean flap's slit: an oval dome out of the palm, with the same fields as a flap. */
export type Fingertip = Omit<BeanFlap, 'toe'> & { toe: ToeId }

export interface OpenPaw {
  /** The paw's surface, opened. */
  mesh: PawMesh
  /** The flip-top's fold (the claws turn with it), or null. */
  fold: FlipHinge | null
  /** How far open, 0 (shut) to 1. */
  amount: number
  flaps: BeanFlap[]
  tips: Fingertip[]
  /** The fingers are out of an open flip-top: draw the hand. */
  hand: boolean
}

/** Whether the design has a finger escape to open. */
export const hasEscapes = (d: HandpawDesign) => d.escapes.flip || d.escapes.beans.length > 0

/** The escapes that change the paw when opened, as a key for caching. */
export const escapesKey = (d: HandpawDesign) => JSON.stringify(d.escapes.flip ? 'flip' : d.escapes.beans)

const flatD = (p: PawShape, x: number, y: number, z: number) => evalPaw(p, x, y, z, true).d

function flatNormal(p: PawShape, x: number, y: number, z: number): V3 {
  const e = 0.4
  const g: V3 = [flatD(p, x + e, y, z) - flatD(p, x - e, y, z), flatD(p, x, y + e, z) - flatD(p, x, y - e, z), flatD(p, x, y, z + e) - flatD(p, x, y, z - e)]
  const l = Math.hypot(...g) || 1
  return [g[0] / l, g[1] / l, g[2] / l]
}

/** The palm's surface (without the pads) at (x, y), and its outward normal. */
export function palmPoint(p: PawShape, x: number, y: number): { at: V3; n: V3 } {
  let inside = 0
  let outside = p.lo[2]
  for (let z = 0; z > p.lo[2]; z -= 1)
    if (flatD(p, x, y, z) > 0) {
      outside = z
      break
    } else inside = z
  for (let it = 0; it < 14; it++) {
    const m = (inside + outside) / 2
    if (flatD(p, x, y, m) > 0) outside = m
    else inside = m
  }
  const z = (inside + outside) / 2
  return { at: [x, y, z], n: flatNormal(p, x, y, z) }
}

/**
 * The flip-top's fold line: level with where the opening reaches the paw's edge (the lower of the two sides), across
 * the back's surface. It lies a little out from the back, more for long fur, so the folded toes rest on the fur.
 */
export function flipHinge(p: PawShape, pile: number): FlipHinge {
  let y = Infinity
  const from = p.palmPad.y - p.palmPad.h / 2
  for (const side of [-1, 1])
    for (let yy = from; yy < p.bodyTop; yy += 1) {
      let edge = 0
      for (let x = 0; x < p.hi[0]; x += 0.5) {
        if (flatD(p, side * x, yy, 0) > 0) break
        edge = side * x
      }
      if (toeField(p, edge, yy, true) < 0) {
        y = Math.min(y, yy)
        break
      }
    }
  if (!Number.isFinite(y)) y = p.shoulderY
  let z = 0
  while (z < p.hi[2] && flatD(p, 0, y, z) < 0) z += 0.25
  return { y, z: z + 1 + 0.2 * pile, curl: 18 + 0.4 * pile }
}

/** A point of the folded part after the fold (y and z: the fold turns about a line across the paw), and its turn. */
export function foldYZ(h: FlipHinge, y: number, z: number, amount = 1): { y: number; z: number; turn: number } {
  const dy = y - h.y
  const dz = z - h.z
  const turn = FLIP_FOLD * amount * smoothstep(0, h.curl, Math.hypot(dy, dz))
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  return { y: h.y + dy * c - dz * s, z: h.z + dy * s + dz * c, turn }
}

/** Turn a direction about the x axis (the fold's), toes toward the back. */
export function turnYZ(v: V3, turn: number): V3 {
  const c = Math.cos(turn)
  const s = Math.sin(turn)
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]
}

/** Whether a point of the surface folds back with the toes: on the back above the fold line, on the palm the toe flap. */
function folds(p: PawShape, h: FlipHinge, x: number, y: number, z: number, region: number): boolean {
  if (z >= 0) return y > h.y
  if (region === REGION.toes) return true
  return region === REGION.pad && nearestPad(p, x, y).i > 0
}

/** Rodrigues: v turned by `a` about the unit axis k. */
function rotate(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const kv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2]
  const x: V3 = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]]
  return [0, 1, 2].map((i) => v[i] * c + x[i] * s + k[i] * kv * (1 - c)) as V3
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** The design's escapes opened (`amount` 1) or shut (0: the bean flaps drawn as flaps of their own, in place). */
export function openPaw(mesh: PawMesh, p: PawShape, design: HandpawDesign, amount = 1): OpenPaw {
  const n = mesh.region.length
  const positions = new Float32Array(mesh.positions)
  const normals = new Float32Array(mesh.normals)
  const region = new Uint8Array(mesh.region)
  let indices = mesh.indices
  let flow: Float32Array | undefined
  let fold: FlipHinge | null = null
  const flaps: BeanFlap[] = []
  const tips: Fingertip[] = []

  if (design.escapes.flip) {
    const h = flipHinge(p, design.pile)
    fold = h
    flow = new Float32Array(n * 3)
    const moved = new Uint8Array(n)
    for (let v = 0; v < n; v++) {
      const x = positions[v * 3]
      const y = positions[v * 3 + 1]
      const z = positions[v * 3 + 2]
      flow[v * 3 + 1] = 1
      if (!folds(p, h, x, y, z, region[v])) continue
      moved[v] = 1
      const f = foldYZ(h, y, z, amount)
      positions[v * 3 + 1] = f.y
      positions[v * 3 + 2] = f.z
      const nn = turnYZ([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]], f.turn)
      normals.set(nn, v * 3)
      flow[v * 3 + 1] = Math.cos(f.turn)
      flow[v * 3 + 2] = Math.sin(f.turn)
    }
    // the triangles across the opening tear apart; those across the curl at the fold line only stretch a little
    const src = mesh.positions
    const len = (P: ArrayLike<number>, a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])
    const kept: number[] = []
    const I = mesh.indices
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t]
      const b = I[t + 1]
      const c = I[t + 2]
      if (moved[a] !== moved[b] || moved[b] !== moved[c]) {
        const torn = [
          [a, b],
          [b, c],
          [c, a],
        ].some(([i, j]) => len(positions, i, j) > Math.max(4, 3 * len(src, i, j)))
        if (torn) continue
      }
      kept.push(a, b, c)
    }
    indices = new Uint32Array(kept)
  }

  const beans = design.escapes.flip ? [] : design.escapes.beans
  if (beans.length) {
    const flapPad = (i: number) => i > 0 && beans.includes(p.pads[i].toe!)
    // the flap beans come off the palm: the surface under them is the flat palm, the fur trimmed and the slit cut
    for (let v = 0; v < n; v++) {
      const x = positions[v * 3]
      const y = positions[v * 3 + 1]
      const z = positions[v * 3 + 2]
      if (z >= 0) continue
      const near = nearestPad(p, x, y)
      if (!flapPad(near.i) || near.d > 2.5) continue
      const d = flatD(p, x, y, z)
      const g = flatNormal(p, x, y, z)
      positions.set([x - g[0] * d, y - g[1] * d, z - g[2] * d], v * 3)
      normals.set(g, v * 3)
      if (near.d < 0) region[v] = REGION.slit
    }
    for (const id of beans) {
      const pad = p.pads.find((q) => q.toe === id)
      const toe = p.toes.find((t) => t.id === id)
      if (!pad?.oval || !toe) continue
      const { u, ru, rv } = pad.oval
      const under = palmPoint(p, pad.cx, pad.cy)
      const nrm = under.n
      // along the toe, in the palm's surface; across it, so along × across points out of the palm
      const along0: V3 = [u[0], u[1], 0]
      const k = along0[0] * nrm[0] + along0[1] * nrm[1] + along0[2] * nrm[2]
      const along = unit(add(along0, nrm, -k))
      const across = cross(nrm, along)
      // two layers of minky, turned through: thin
      const rh = 2.2 + 0.08 * p.beanRaise
      // sewn down at its end toward the toe tip: it turns up about that end
      const hinge = palmPoint(p, pad.cx + u[0] * ru * 0.8, pad.cy + u[1] * ru * 0.8).at
      const shut = add(under.at, nrm, rh * 0.8)
      const a = FLAP_LIFT * amount
      flaps.push({
        toe: id,
        centre: add(hinge, rotate(add(shut, hinge, -1), across, a)),
        along: rotate(along, across, a),
        across,
        normal: rotate(nrm, across, a),
        size: [ru, rv, rh],
      })
      if (amount <= 0) continue
      // the fingertip, out through the slit across the toe's middle
      const sx = toe.x - toe.dir[0] * toe.r * 0.05
      const sy = toe.y - toe.dir[1] * toe.r * 0.05
      const slit = palmPoint(p, sx, sy)
      tips.push({
        toe: id,
        centre: add(slit.at, slit.n, -1.5),
        along,
        across,
        normal: slit.n,
        size: [toe.r * 0.48, toe.r * 0.36, 8 * amount],
      })
    }
  }

  return {
    mesh: { positions, normals, indices, region, ...(flow ? { flow } : {}) },
    fold,
    amount,
    flaps,
    tips,
    hand: !!fold && amount > 0.5,
  }
}
