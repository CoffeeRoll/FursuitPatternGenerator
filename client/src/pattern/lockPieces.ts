import type { Ring } from 'polygon-clipping'
import type { Vec3 } from '../geometry/vec'
import { earParamsFor, type Design } from '../model/design'
import { FORK_AT, earObstacles, lockThickness, lockWidth, solveHairLocks, type HairLocks, type LockBuild, type LockShape, type LockTip } from '../model/hairLocks'
import type { HeadModel } from '../model/headModel'
import type { ParamSurface } from './meshPiece'

/**
 * The cut list of hair built from locks: each lock's pieces by its build, sized to whole 5 mm so that locks of the
 * same size share one piece ("Hair lock B x4"), and the surfaces their pieces are flattened from.
 *
 * - Flat lock: one piece of long fur, sewn to the head fur by its root edge. Its backing is shorter than the lock: the
 *   pile hangs past the backing's end (PILE_OVERHANG of the pile), so the backing is the set length less that, at least
 *   MIN_BACKING; the tip is trimmed to length after sewing (messiness only ever shortens a lock).
 * - Two-sided lock: two such pieces, a mirror pair, sewn fur side in round the edge with the root left open, turned.
 * - Stuffed spike: its round surface cut in two halves along its top and bottom (a mirror pair), sewn together, turned,
 *   stuffed and closed with a teardrop base; an optional stiffener template (thin foam or plastic) for the middle.
 */

/** Lock pieces are cut to whole 5 mm. */
export const LOCK_ROUND = 5
/** No backing shorter than this (mm). */
export const MIN_BACKING = 15
/** Share of the pile that hangs past the end of a loose lock's backing. */
export const PILE_OVERHANG = 0.8
/** How far a stiffener stays inside the spike's edges and tip (mm). */
export const STIFFENER_INSET = 4

export const round5 = (x: number): number => Math.max(LOCK_ROUND, Math.round(x / LOCK_ROUND) * LOCK_ROUND)

/**
 * The length a lock's pieces are cut at (mm). Loose fur (flat and two-sided locks): the set length (the lock's length
 * times the hair's Length) less the pile that hangs past the backing's end, rounded to 5 mm and at least MIN_BACKING.
 * A stuffed spike cannot be trimmed: the length drawn (messiness or an ear may shorten it), rounded to 5 mm.
 */
export function lockCutLength(build: LockBuild, setLength: number, drawnLength: number, pile: number): number {
  if (build === 'stuffed') return round5(drawnLength)
  return Math.max(MIN_BACKING, round5(setLength - PILE_OVERHANG * pile))
}

export interface LockMember {
  shape: LockShape
  /** Its mark on the head fur ("B3"): the group's letter and its place in the group in sewing order. */
  label: string
}

/** Locks that share one piece: the same build, cut length, root width (to 5 mm), tip, taper (to 0.1), pile and colour. */
export interface LockGroup {
  letter: string
  build: LockBuild
  /** Cut length along the lock (mm). */
  length: number
  /** Root width (mm). */
  width: number
  tip: LockTip
  taper: number
  pile: number
  color: string
  members: LockMember[]
}

const BUILD_ORDER: Record<LockBuild, number> = { flat: 0, double: 1, stuffed: 2 }

/** Letters for the groups: A..Z, then AA, AB, ... */
export function groupLetter(i: number): string {
  return i < 26 ? String.fromCharCode(65 + i) : groupLetter(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26))
}

/**
 * The hair's locks grouped into pieces. `shapes` come from solveHairLocks (sewing order: layer by layer, a mirrored
 * twin right after its lock); a lock and its mirrored twin share a group (the pieces are symmetric about their middle).
 * Groups are lettered by build (flat, two-sided, stuffed), then largest first; members keep the sewing order.
 */
export function lockCutList(hair: HairLocks, shapes: LockShape[], baseColor: string): LockGroup[] {
  const byKey = new Map<string, Omit<LockGroup, 'letter'>>()
  for (const shape of shapes) {
    const lock = shape.lock
    const pile = lock.pile ?? hair.pile
    const length = lockCutLength(lock.build, lock.length * hair.length, shape.pose.length, pile)
    const width = round5(lock.rootWidth)
    const taper = Math.round(lock.taper * 10) / 10
    const color = lock.color ?? hair.color ?? baseColor
    const key = [lock.build, length, width, lock.tip, taper, pile, color].join('|')
    let g = byKey.get(key)
    if (!g) byKey.set(key, (g = { build: lock.build, length, width, tip: lock.tip, taper, pile, color, members: [] }))
    g.members.push({ shape, label: '' })
  }
  const groups = [...byKey.values()].sort(
    (a, b) => BUILD_ORDER[a.build] - BUILD_ORDER[b.build] || b.length * b.width - a.length * a.width || b.length - a.length,
  )
  return groups.map((g, i) => {
    const letter = groupLetter(i)
    return { ...g, letter, members: g.members.map((m, j) => ({ ...m, label: `${letter}${j + 1}` })) }
  })
}

/** How many pieces a group cuts: one per flat lock, a mirror pair per two-sided lock or stuffed spike. */
export const groupQuantity = (g: LockGroup): number => g.members.length * (g.build === 'flat' ? 1 : 2)

/** The lock a group's pieces are drawn from (its sizes as cut). */
const cutLock = (g: LockGroup) => ({ rootWidth: g.width, tip: g.tip, taper: g.taper, build: g.build })

const close = (pts: [number, number][]): Ring => {
  const out: [number, number][] = []
  for (const p of pts) {
    const q = out[out.length - 1]
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p)
  }
  if (Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.05) out.pop()
  return [...out, out[0]]
}

/**
 * A loose lock's piece in (across, along) mm, counter-clockwise: the root edge on v = 0, the sides by the lock's width
 * profile, the tip by its shape (a point closes on the middle, a blunt or round tip crosses, a fork is notched back to
 * where the lock splits).
 */
export function lockOutline(g: LockGroup, n = 24): Ring {
  const L = g.length
  const lk = cutLock(g)
  const right: [number, number][] = []
  for (let i = 0; i <= n; i++) right.push([lockWidth(lk, i / n) / 2, (i / n) * L])
  if (g.tip === 'fork') right[n] = [Math.max(right[n][0], 3), L]
  const left = right.map(([u, v]) => [-u, v] as [number, number]).reverse()
  const notch: [number, number][] = g.tip === 'fork' ? [[0, FORK_AT * L]] : []
  return close([...right, ...notch, ...left])
}

/** Half the perimeter of an ellipse with these half axes (Ramanujan). */
export const halfPerimeter = (a: number, b: number): number => (Math.PI / 2) * (3 * (a + b) - Math.sqrt(Math.max(0, (3 * a + b) * (a + 3 * b))))

/** Width of a stuffed spike's half at a fraction t of its length: half the round of its section there (mm). */
export function spikeHalfWidth(g: LockGroup, t: number): number {
  const lk = cutLock(g)
  return halfPerimeter(lockWidth(lk, t) / 2, lockThickness(lk, t) / 2)
}

/** A stuffed spike's half in (across, along) mm: as wide as half the round of the spike, from its root to its tip. */
export function spikeHalfOutline(g: LockGroup, n = 24): Ring {
  const right: [number, number][] = []
  for (let i = 0; i <= n; i++) right.push([spikeHalfWidth(g, i / n) / 2, (i / n) * g.length])
  if (g.tip !== 'point') right[n] = [Math.max(right[n][0], 2), g.length]
  const left = right.map(([u, v]) => [-u, v] as [number, number]).reverse()
  return close([...right, ...left])
}

/** The teardrop that closes a stuffed spike's root: as long round as the spike's root opening, pointed toward its tip. */
export function teardropOutline(g: LockGroup, n = 40): Ring {
  const shape = (a: number): [number, number] => {
    const c = Math.cos(a)
    return [Math.sin(a) * (c > 0 ? 1 - 0.35 * c * c : 1), c * (c > 0 ? 1.45 : 1)]
  }
  let per = 0
  for (let i = 0; i < n; i++) {
    const p = shape((2 * Math.PI * i) / n)
    const q = shape((2 * Math.PI * (i + 1)) / n)
    per += Math.hypot(q[0] - p[0], q[1] - p[1])
  }
  const k = (2 * spikeHalfWidth(g, 0)) / per
  const pts: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const [x, y] = shape((-2 * Math.PI * i) / n)
    pts.push([x * k, y * k])
  }
  return close(pts.reverse())
}

/** The optional stiffener for a stuffed spike: its middle plane, STIFFENER_INSET inside its edges and tip. */
export function stiffenerOutline(g: LockGroup, n = 20): Ring | null {
  const lk = cutLock(g)
  const L = g.length - STIFFENER_INSET * 2
  if (L < 15) return null
  const right: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    right.push([Math.max(0, lockWidth(lk, (t * L) / g.length) / 2 - STIFFENER_INSET), t * L])
  }
  if (right[0][0] < 4) return null
  const left = right.map(([u, v]) => [-u, v] as [number, number]).reverse()
  return close([...right, ...left])
}

// ---- surfaces (3D), so the pieces are flattened from the lock as it lies and their stretch is measured

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const crossV = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dotV = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** The lock's spine at an arc length along it (mm): point, unit tangent, side and up (straight on past its end). */
export function spineAt(shape: LockShape, s: number): { p: Vec3; t: Vec3; side: Vec3; up: Vec3 } {
  const P = shape.points
  let acc = 0
  for (let i = 0; i < P.length - 1; i++) {
    const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], P[i + 1][2] - P[i][2])
    if (s <= acc + d || i === P.length - 2) {
      const f = d > 1e-9 ? (s - acc) / d : 0
      const g = Math.min(1, Math.max(0, f))
      const t = unit(add(shape.tangents[i], add(shape.tangents[i + 1], shape.tangents[i], -1), g))
      return {
        p: add(P[i], add(P[i + 1], P[i], -1), f),
        t,
        side: unit(add(shape.sides[i], add(shape.sides[i + 1], shape.sides[i], -1), g)),
        up: unit(add(shape.ups[i], add(shape.ups[i + 1], shape.ups[i], -1), g)),
      }
    }
    acc += d
  }
  return { p: P[0], t: shape.tangents[0], side: shape.sides[0], up: shape.ups[0] }
}

/** Which way a (u, v) surface faces: +1 when its counter-clockwise triangles face `outward` there. */
function facing(evalAt: (u: number, v: number) => Vec3, u: number, v: number, outward: Vec3): 1 | -1 {
  const h = 0.5
  const du = add(evalAt(u + h, v), evalAt(u - h, v), -1)
  const dv = add(evalAt(u, v + h), evalAt(u, v - h), -1)
  return dotV(crossV(du, dv), outward) >= 0 ? 1 : -1
}

/** A loose lock as it lies: (across mm, along mm) on the ribbon through its spine, its fur side up. */
export function ribbonSurface(shape: LockShape): ParamSurface {
  const evalAt = (u: number, v: number): Vec3 => {
    const f = spineAt(shape, v)
    return add(f.p, f.side, u)
  }
  const mid = spineAt(shape, 5)
  return { eval: evalAt, orientation: facing(evalAt, 0, 5, mid.up) }
}

/** One half of a stuffed spike as it stands: (across mm round its section, along mm), from its top ridge to its bottom. */
export function spikeHalfSurface(shape: LockShape, g: LockGroup): ParamSurface {
  const lk = cutLock(g)
  const evalAt = (u: number, v: number): Vec3 => {
    const t = Math.min(1, Math.max(0, v / g.length))
    const f = spineAt(shape, v)
    const h = Math.max(0.5, spikeHalfWidth(g, t))
    const phi = Math.PI / 2 + (Math.PI * u) / h
    const a = lockWidth(lk, t) / 2
    const b = lockThickness(lk, t) / 2
    return add(add(f.p, f.side, a * Math.sin(phi)), f.up, b * Math.cos(phi))
  }
  const mid = spineAt(shape, g.length / 4)
  return { eval: evalAt, orientation: facing(evalAt, 0, g.length / 4, mid.side) }
}

/** A flat piece in the plane at a lock's root (its base or its stiffener): across along the side, along the lock. */
export function rootPlaneSurface(shape: LockShape): ParamSurface {
  const f = spineAt(shape, 0)
  const fwd = unit(add(f.t, f.up, -dotV(f.t, f.up)))
  const evalAt = (u: number, v: number): Vec3 => add(add(f.p, f.side, u), fwd, v)
  return { eval: evalAt, orientation: facing(evalAt, 0, 0, f.up) }
}

/** The lock's direction (root to tip) at a point near it: the nap of its pieces. */
export function lockNap(shape: LockShape): (p: Vec3) => Vec3 {
  return (p) => {
    let best = 0
    let bd = Infinity
    shape.points.forEach((q, i) => {
      const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return shape.tangents[best]
  }
}

/** The locks as the pattern cuts them: solved on the head with the ears in the way and over the head's fur. */
export function patternLockShapes(model: HeadModel, design: Design, hair: HairLocks): LockShape[] {
  return solveHairLocks(model, hair, {
    ears: earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right')),
    furPile: design.fur.pile,
  })
}

/** One lock as the pattern and the guide name it: its label, piece letter, layer and where its tip points. */
export interface LockPlace {
  label: string
  letter: string
  build: LockBuild
  /** The lock's layer (sewing order: lower layers first). */
  layer: number
  /** Direction on the head (degrees: 0 back, 90 left, 180 forward, -90 right), mirrored for a mirrored twin. */
  direction: number
  /** The ids of its group's pattern pieces. */
  pieces: string[]
}
