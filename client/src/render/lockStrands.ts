import type { LockShape } from '../model/hairLocks'
import { FORK_AT, SPINE_STEPS } from '../model/hairLocks'
import type { RealisticQuality } from '../state/store'
import { lockShade } from './lockGeometry'
import { rng } from './strands'
import type { Vec3 } from '../geometry/vec'

/**
 * The hair's own Realistic strands, apart from the head's: each strand belongs to one lock and is placed in that lock's
 * frame (across its root, through its thickness, how far toward its tip it runs). The path itself comes from the lock's
 * solved spine and frames (`lockFrames`), so a hair edit that only moves locks re-sends the frames and keeps the strands,
 * and the head's strands are never regrown for the hair.
 */

/** Hair strands per quality for a typical head of hair (Messy's size; a bigger or smaller hair scales with it). */
export const LOCK_STRAND_BUDGET: Record<RealisticQuality, number> = { draft: 6000, standard: 12000, high: 24000 }
/** Fewest strands in one lock, so the smallest still reads as a lock of fur. */
export const MIN_LOCK_STRANDS = 120
/** Root width times length of a typical head of hair, summed over its locks (mm², about Messy's on a toony head). */
const TYPICAL_AREA = 80_000
/** Most strands in the hair, against the quality's budget (a very large hair thins out instead). */
const MAX_OVER_BUDGET = 2

/** Strands per lock shape (in the shapes' order): by its root width times its own set length (not as posed: the hair's
 * Length and messiness lengthen or trim a lock without placing its strands again), so a lock's count depends on its own
 * size alone (an edit to one lock leaves the others' strands where they are), at least MIN_LOCK_STRANDS. */
export function lockStrandCounts(shapes: readonly LockShape[], budget: number): number[] {
  const area = (s: LockShape) => s.lock.rootWidth * Math.max(s.lock.length, 1)
  let n = shapes.map((s) => Math.max(MIN_LOCK_STRANDS, Math.round((budget * area(s)) / TYPICAL_AREA)))
  const total = n.reduce((a, b) => a + b, 0)
  const cap = Math.max(MAX_OVER_BUDGET * budget, MIN_LOCK_STRANDS * shapes.length)
  if (total > cap) n = n.map((k) => Math.max(MIN_LOCK_STRANDS, Math.floor((k * cap) / total)))
  return n
}

/**
 * What the hair's strands are placed from: which locks, their own sizes, tips, builds, layers and colours, the budget and
 * the seed. An edit that only moves, bends, lengthens or trims locks (the hair's Length, Lift and Messiness, a root or tip
 * drag) keeps it: the strands stay and only the locks' frames are sent again.
 */
export function lockStrandKey(shapes: readonly LockShape[], colors: readonly string[], budget: number, seed: number): string {
  return JSON.stringify([budget, seed, shapes.map((s, i) => [s.id, s.mirrored, s.lock.rootWidth, s.lock.length, s.lock.tip, s.lock.build, s.layer, colors[i]])])
}

/** Strands of the hair, in random order (any prefix is an even subset, for the preview while the view moves). */
export interface LockStrandSet {
  count: number
  /** The strand's lock: its index in the shapes given. */
  lock: Uint16Array
  /** Per strand: across the lock (-1..1 of its half width at the root), through it (0 on the side toward the head, 1 on
   * top), the share of the lock's length it runs (its tip shape: shorter at the edges of a point, the middle of a fork
   * stops at the split), and a random number 0..1. */
  place: Float32Array
  /** Brightness per strand, times the lock's colour: lower layers and the inside of a lock darker, so the locks read
   * apart and as solid bundles of fur. */
  shade: Float32Array
}

/** How far toward its lock's tip a strand runs (share of the length), from its place across the lock and its tip. */
export function strandReach(tip: LockShape['lock']['tip'], u: number, r: number): number {
  const a = Math.abs(u)
  switch (tip) {
    case 'point':
      return 1 - 0.3 * Math.pow(a, 1.6) - 0.05 * r
    case 'round':
      return 1 - 0.12 * a * a - 0.05 * r
    case 'blunt':
      return 1 - 0.03 * r
    case 'fork': {
      // each prong's strands come from its half of the root and run to its own tip; the middle ones stop at the split
      const mid = Math.max(0, 1 - a / 0.3)
      return 1 - (1 - FORK_AT) * mid * mid - 0.05 * r
    }
  }
}

/** Places the hair's strands in its lock shapes (sewing order, as `solveHairLocks` gives them). The same shapes and seed
 * always give the same strands; a lock's strands depend on its id, size and tip only. */
export function placeLockStrands(shapes: readonly LockShape[], budget: number, seed = 1): LockStrandSet {
  const counts = lockStrandCounts(shapes, budget)
  const count = counts.reduce((a, b) => a + b, 0)
  const lock = new Uint16Array(count)
  const place = new Float32Array(count * 4)
  const shade = new Float32Array(count)
  const topLayer = shapes.reduce((m, s) => Math.max(m, s.layer), 0)
  let o = 0
  shapes.forEach((s, li) => {
    const n = counts[li]
    const random = rng(seed * 7919 + hashId(s.id + (s.mirrored ? "'" : '')))
    // the layer shading taken twice over (lower rows clearly darker, so rows of locks in the head's own colour still
    // part from each other and from the head's fur), darker again toward the underside
    const base = lockShade(s.layer, topLayer, s.id) ** 2
    for (let k = 0; k < n; k++, o++) {
      // stratified across the root so it fills evenly, jittered within each stripe
      const u = -1 + (2 * (k + random())) / n
      const v = random()
      const r = random()
      lock[o] = li
      place[o * 4] = u
      place[o * 4 + 1] = v
      place[o * 4 + 2] = strandReach(s.lock.tip, u, r)
      place[o * 4 + 3] = r
      // (each strand a shade of its own, lighter or darker, so even a dark lock shows its strands)
      shade[o] = base * (0.7 + 0.3 * v) * (0.72 + 0.4 * random())
    }
  })
  // shuffle (with its own stream, so a lock's strands above do not depend on the order of the shuffle)
  const random = rng(seed * 104729 + count)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const tl = lock[i]
    lock[i] = lock[j]
    lock[j] = tl
    const ts = shade[i]
    shade[i] = shade[j]
    shade[j] = ts
    for (let c = 0; c < 4; c++) {
      const tp = place[i * 4 + c]
      place[i * 4 + c] = place[j * 4 + c]
      place[j * 4 + c] = tp
    }
  }
  return { count, lock, place, shade }
}

/** Texels per spine point in `lockFrames`. */
export const FRAME_TEXELS = 3

/**
 * Every lock's spine and frames for the strand shader, one row of RGBA texels per lock shape: per spine point (SPINE_STEPS
 * + 1 of them) its point and full width, its unit width axis and thickness, its unit thickness axis (away from the head)
 * and the share of the way along the lock.
 */
export function lockFrames(shapes: readonly LockShape[]): { data: Float32Array; width: number; height: number } {
  const width = (SPINE_STEPS + 1) * FRAME_TEXELS
  const height = Math.max(1, shapes.length)
  const data = new Float32Array(width * height * 4)
  shapes.forEach((s, row) => {
    for (let i = 0; i <= SPINE_STEPS; i++) {
      const o = (row * width + i * FRAME_TEXELS) * 4
      const p = s.points[i]
      const side = s.sides[i]
      const up = s.ups[i]
      data.set([p[0], p[1], p[2], s.widths[i], side[0], side[1], side[2], s.thicks[i], up[0], up[1], up[2], i / SPINE_STEPS], o)
    }
  })
  return { data, width, height }
}

function hashId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h >>> 0) % 1_000_003
}

/** Size of the cover map (`lockCover`): texels round the head's side-to-side axis, and across it. */
export const COVER_W = 128
export const COVER_H = 64
/** Distance from the centre (mm) the cover map's distances are stored against (a byte each). */
export const COVER_R = 400

/** The cover map's texel (column, row) for a point seen from the map's centre: round the side-to-side (x) axis from the
 * front (0) over the top (a quarter), and across it from one side (0) to the other. */
export function coverTexel(centre: Vec3, q: Vec3): [number, number] {
  const dx = q[0] - centre[0]
  const dy = q[1] - centre[1]
  const dz = q[2] - centre[2]
  const u = Math.atan2(dy, dz) / (2 * Math.PI)
  const v = Math.atan2(dx, Math.hypot(dy, dz)) / Math.PI + 0.5
  const ix = (((Math.floor(u * COVER_W) % COVER_W) + COVER_W) % COVER_W)
  return [ix, Math.min(COVER_H - 1, Math.max(0, Math.floor(v * COVER_H)))]
}

/**
 * Where the locks lie on the head, so the head's Realistic strands lie down under them (sewn locks press the fur under
 * them; otherwise the head's longer strands stand up through the locks). A map seen from a centre inside the scalp (the
 * point nearest every root's normal line, see `coverTexel`): red is the share covered, green that share x the lock's
 * distance from the centre / COVER_R, so a strand rooted further out than the lock (on an ear standing over it) is left
 * alone. Only where a lock lies along the head (its thickness axis away from the centre) and at every root: a spike that
 * stands out presses only its base. The head's strands are never regrown for it: their shader reads the map.
 */
const NEAR: readonly [number, number, number][] = [[0, 0, 1], [1, 0, 0.5], [-1, 0, 0.5], [0, 1, 0.5], [0, -1, 0.5]]

export function lockCover(shapes: readonly LockShape[]): { data: Uint8Array; width: number; height: number; centre: Vec3 } {
  // the centre: least squares nearest the lines through every root along its normal, pulled a little toward a point
  // 80 mm under the mean root so that a few roots close together still give one
  const A = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  const b = [0, 0, 0]
  const mp = [0, 0, 0]
  const mn = [0, 0, 0]
  for (const s of shapes) {
    const p = s.points[0]
    const n = s.ups[0]
    for (let r = 0; r < 3; r++) {
      mp[r] += p[r] / shapes.length
      mn[r] += n[r]
      for (let c = 0; c < 3; c++) {
        const m = (r === c ? 1 : 0) - n[r] * n[c]
        A[r * 3 + c] += m
        b[r] += m * p[c]
      }
    }
  }
  const nl = Math.hypot(mn[0], mn[1], mn[2]) || 1
  const lam = 0.05 * Math.max(1, shapes.length)
  for (let r = 0; r < 3; r++) {
    A[r * 3 + r] += lam
    b[r] += lam * (mp[r] - (80 * mn[r]) / nl)
  }
  const det = (m: number[]) =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6])
  const D = det(A)
  const centre: Vec3 = [0, 1, 2].map((k) => {
    const m = A.slice()
    for (let r = 0; r < 3; r++) m[r * 3 + k] = b[r]
    return det(m) / D
  }) as unknown as Vec3

  const cover = new Float32Array(COVER_W * COVER_H)
  const far = new Float32Array(COVER_W * COVER_H)
  const mark = (q: Vec3, w: number) => {
    const [ix, iy] = coverTexel(centre, q)
    const r = Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2])
    // the texel under the lock, and half as much on the four beside it: only the fur really under a lock is pressed
    for (const [i, j, f] of NEAR) {
      const y = iy + j
      if (y < 0 || y >= COVER_H) continue
      const k = y * COVER_W + ((ix + i + COVER_W) % COVER_W)
      cover[k] = Math.max(cover[k], w * f)
      far[k] = Math.max(far[k], r)
    }
  }
  const SUB = 6
  const ACROSS = 9
  for (const s of shapes) {
    for (let i = 0; i < SPINE_STEPS; i++) {
      for (let f = 0; f < SUB; f++) {
        const t = f / SUB
        const lerp = (a: Vec3, c: Vec3) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t] as Vec3
        const p = lerp(s.points[i], s.points[i + 1])
        const side = lerp(s.sides[i], s.sides[i + 1])
        const up = lerp(s.ups[i], s.ups[i + 1])
        const half = 0.5 * (s.widths[i] + (s.widths[i + 1] - s.widths[i]) * t)
        const rd = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]
        const rl = Math.hypot(rd[0], rd[1], rd[2]) || 1
        const ul = Math.hypot(up[0], up[1], up[2]) || 1
        const lying = (up[0] * rd[0] + up[1] * rd[1] + up[2] * rd[2]) / (rl * ul)
        const w = i === 0 && f === 0 ? 1 : Math.min(1, Math.max(0, (lying - 0.35) / 0.35))
        if (w <= 0) continue
        for (let a = 0; a < ACROSS; a++) {
          const u = (2 * a) / (ACROSS - 1) - 1
          mark([p[0] + side[0] * u * half, p[1] + side[1] * u * half, p[2] + side[2] * u * half], w)
        }
      }
    }
  }
  const data = new Uint8Array(COVER_W * COVER_H * 4)
  for (let k = 0; k < cover.length; k++) {
    data[k * 4] = Math.round(cover[k] * 255)
    data[k * 4 + 1] = Math.round(cover[k] * Math.min(1, far[k] / COVER_R) * 255)
    data[k * 4 + 3] = 255
  }
  return { data, width: COVER_W, height: COVER_H, centre }
}
