import { isBackPaw, type FingerName, type HandpawDesign, type ToeId } from './design'
import { REGION, type PawMesh } from './mesh'
import { buttonholes, keepsToeBorder, openingField, openingFor, palmToeField, type FlipOpening } from './opening'
import type { WearerHand } from './hand'
import { evalPaw, smoothstep, type PawShape, type V3 } from './shape'

/**
 * The finger escapes opened up, for the 3D view and the guide's pictures.
 *
 * Flip-top: the palm opens along the arched opening across it, and the toes, with the back above a line level with the
 * opening's ends, fold back over the back of the paw. Near the line the fold curls round, so the back stays in one
 * piece; the palm and the sides come apart along the opening, and the lining shows inside.
 *
 * Buttonholes: a slit for each chosen finger across its toe just below the bean, a dark line when shut; open, it gapes
 * round the fingertip pushed out through it.
 *
 * Shut, the paw is drawn with the escapes' colours: with a flip-top whose toe fur starts at the opening, the palm above it
 * is toe fur; with toe fur round the buttonholes, the toe patch reaches round each one.
 */

/** How far an open flip-top's toes fold back (radians): nearly flat over the back of the paw. */
export const FLIP_FOLD = (172 * Math.PI) / 180

export interface FlipHinge {
  /** The fold line across the back of the paw: its height along the hand and how far out of the back it lies. */
  y: number
  z: number
  /** Within this distance of the line the fold curls round instead of turning all the way (mm). */
  curl: number
}

/** A fingertip out through a buttonhole: an oval dome out of the palm. */
export interface Fingertip {
  finger: FingerName
  toe: ToeId
  /** Its middle, and its axes: along the toe, across it, and out of the palm. */
  centre: V3
  along: V3
  across: V3
  normal: V3
  /** Half-sizes along those axes. */
  size: V3
}

export interface OpenPaw {
  /** The paw's surface, opened. */
  mesh: PawMesh
  /** The flip-top's fold (the claws turn with it), or null. */
  fold: FlipHinge | null
  /** How far open, 0 (shut) to 1. */
  amount: number
  tips: Fingertip[]
  /** The fingers are out of an open flip-top: draw the hand. */
  hand: boolean
}

/** Whether the design has a finger escape to open (a paw on the back of the hand has no need of one). */
export const hasEscapes = (d: HandpawDesign) => !isBackPaw(d) && (d.escapes.flip || d.escapes.holes.length > 0)

/** What changes the paw's opened surface and colours, as a key for caching. */
export const escapesKey = (d: HandpawDesign) => JSON.stringify(d.escapes.flip ? ['flip', keepsToeBorder(d), d.toeFur] : [d.escapes.holes, d.toeFur])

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
 * The flip-top's fold line: level with the opening's ends at the paw's edges, across the back's surface. It lies a
 * little out from the back, more for long fur, so the folded toes rest on the fur.
 */
export function flipHinge(p: PawShape, design: HandpawDesign): FlipHinge {
  const y = openingFor(p, design).h
  let z = 0
  while (z < p.hi[2] && flatD(p, 0, y, z) < 0) z += 0.25
  return { y, z: z + 1 + 0.2 * design.pile, curl: 18 + 0.4 * design.pile }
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

/** Whether a point of the surface folds back with the toes: on the back above the fold line, on the palm above the opening. */
function folds(o: FlipOpening, h: FlipHinge, x: number, y: number, z: number): boolean {
  if (z >= 0) return y > h.y
  return openingField(o, x, y) < 0
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** Half the width of a shut buttonhole's dark line in the 3D view (mm). */
const SLIT_SHUT = 1.6

/** The design's escapes opened (`amount` 1) or shut (0), on the paw's surface. */
export function openPaw(mesh: PawMesh, p: PawShape, design: HandpawDesign, amount = 1): OpenPaw {
  const n = mesh.region.length
  const positions = new Float32Array(mesh.positions)
  const normals = new Float32Array(mesh.normals)
  const region = new Uint8Array(mesh.region)
  let indices = mesh.indices
  let flow: Float32Array | undefined
  let fold: FlipHinge | null = null
  const tips: Fingertip[] = []
  const palmSide = (v: number) => positions[v * 3 + 2] < 0 && normals[v * 3 + 2] < 0.3

  if (design.escapes.flip) {
    const o = openingFor(p, design)
    // the toe fur starts at the opening: the palm above it is toe fur, the palm below it body fur
    if (design.toeFur && !keepsToeBorder(design))
      for (let v = 0; v < n; v++) {
        if (positions[v * 3 + 2] >= 0 || (region[v] !== REGION.fur && region[v] !== REGION.toes)) continue
        region[v] = openingField(o, positions[v * 3], positions[v * 3 + 1]) < 0 ? REGION.toes : REGION.fur
      }
    const h = flipHinge(p, design)
    fold = h
    flow = new Float32Array(n * 3)
    const moved = new Uint8Array(n)
    for (let v = 0; v < n; v++) {
      const y = positions[v * 3 + 1]
      const z = positions[v * 3 + 2]
      flow[v * 3 + 1] = 1
      if (!folds(o, h, positions[v * 3], y, z)) continue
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

  const holes = buttonholes(p, design)
  if (holes.length) {
    for (let v = 0; v < n; v++) {
      if (!palmSide(v) || region[v] === REGION.pad || region[v] === REGION.band) continue
      const x = positions[v * 3]
      const y = positions[v * 3 + 1]
      // toe fur round the boxes
      if (design.toeFur && region[v] === REGION.fur && palmToeField(p, holes, x, y) < 0) region[v] = REGION.toes
      // the slits: a dark line, gaping round the fingertip when open
      for (const b of holes) {
        const dx = x - b.c[0]
        const dy = y - b.c[1]
        const a = (dx * b.u[0] + dy * b.u[1]) / (SLIT_SHUT + amount * b.r * 0.75)
        const c = (dx * b.across[0] + dy * b.across[1]) / b.half
        if (a * a + c * c < 1) region[v] = REGION.slit
      }
    }
    if (amount > 0)
      for (const b of holes) {
        const at = palmPoint(p, b.c[0], b.c[1])
        const nrm = at.n
        // along the toe, in the palm's surface; across it, so along × across points out of the palm
        const along0: V3 = [b.u[0], b.u[1], 0]
        const k = along0[0] * nrm[0] + along0[1] * nrm[1] + along0[2] * nrm[2]
        const along = unit(add(along0, nrm, -k))
        const across = cross(nrm, along)
        tips.push({
          finger: b.finger,
          toe: b.toe,
          centre: add(at.at, nrm, -2),
          along,
          across,
          normal: nrm,
          size: [b.r * 0.8, b.r * 0.95, 11 * amount],
        })
      }
  }

  return {
    mesh: { positions, normals, indices, region, ...(flow ? { flow } : {}) },
    fold,
    amount,
    tips,
    hand: !!fold && amount > 0.5,
  }
}

/**
 * The wearer's hand with each finger that is out through a buttonhole curled to it: straight from the knuckle to just
 * short of the hole, then down through the palm to the fingertip out of it.
 */
export function handThroughHoles(hand: WearerHand, tips: Fingertip[]): WearerHand {
  if (!tips.length) return hand
  return {
    ...hand,
    fingers: hand.fingers.map((f) => {
      const t = tips.find((q) => q.finger === f.name)
      if (!t) return f
      const last = f.bones[f.bones.length - 1]
      const r = last.r
      // the fingertip's end, inside the dome out of the palm
      const end = add(t.centre, t.normal, Math.max(0, t.size[2] - r * 0.8))
      // the bend: on the finger, level with the hole along the toe, set back by the finger's radius
      const d: V3 = [last.b[0] - last.a[0], last.b[1] - last.a[1], last.b[2] - last.a[2]]
      const len = Math.hypot(...d) || 1
      const dir: V3 = [d[0] / len, d[1] / len, d[2] / len]
      const s = (t.centre[0] - last.a[0]) * dir[0] + (t.centre[1] - last.a[1]) * dir[1] + (t.centre[2] - last.a[2]) * dir[2]
      const joint = add(last.a, dir, Math.max(len * 0.25, Math.min(len, s - r)))
      return { ...f, bones: [...f.bones.slice(0, -1), { a: last.a, b: joint, r }, { a: joint, b: end, r: r * 0.95 }] }
    }),
  }
}
