import type { LockShape } from '../model/hairLocks'
import { FORK_AT, SPINE_STEPS } from '../model/hairLocks'
import type { RealisticQuality } from '../state/store'
import { lockShade } from './lockGeometry'
import { rng } from './strands'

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

/** Strands per lock shape (in the shapes' order): by its root width times its set length, so a lock's count depends on
 * its own size alone (an edit to one lock leaves the others' strands where they are), at least MIN_LOCK_STRANDS. */
export function lockStrandCounts(shapes: readonly LockShape[], budget: number): number[] {
  const area = (s: LockShape) => s.lock.rootWidth * Math.max(s.pose.length, 1)
  let n = shapes.map((s) => Math.max(MIN_LOCK_STRANDS, Math.round((budget * area(s)) / TYPICAL_AREA)))
  const total = n.reduce((a, b) => a + b, 0)
  const cap = Math.max(MAX_OVER_BUDGET * budget, MIN_LOCK_STRANDS * shapes.length)
  if (total > cap) n = n.map((k) => Math.max(MIN_LOCK_STRANDS, Math.floor((k * cap) / total)))
  return n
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
    const base = lockShade(s.layer, topLayer, s.id)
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
      shade[o] = base * (0.8 + 0.2 * v) * (0.94 + 0.06 * random())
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
