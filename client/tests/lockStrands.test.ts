import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor, type Design } from '../src/model/design'
import { FORK_AT, SPINE_STEPS, earObstacles, hairLocksPreset, scalpLayout, solveHairLocks, type HairLocks } from '../src/model/hairLocks'
import {
  COVER_R,
  COVER_W,
  FRAME_TEXELS,
  LOCK_STRAND_BUDGET,
  MIN_LOCK_STRANDS,
  coverTexel,
  lockCover,
  lockFrames,
  lockStrandKey,
  placeLockStrands,
  strandReach,
} from '../src/render/lockStrands'
import { loadStyledPresets } from './presetLoader'

const design = loadStyledPresets('toony').find((p) => p.id.includes('fox'))!.design as Design
const model = new HeadModel(design.params)
const opts = { ears: earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right')), furPile: design.fur.pile }
const solve = (h: HairLocks) => solveHairLocks(model, h, opts)

describe("the hair's own Realistic strands", () => {
  it('keep to the quality budget for a typical hair, with enough strands in every lock', () => {
    for (const preset of ['messy', 'bangs', 'tuft'] as const) {
      const shapes = solve(hairLocksPreset(preset, 1, scalpLayout(model)))
      for (const q of ['draft', 'standard', 'high'] as const) {
        const set = placeLockStrands(shapes, LOCK_STRAND_BUDGET[q])
        const per = new Array(shapes.length).fill(0)
        for (let i = 0; i < set.count; i++) per[set.lock[i]]++
        expect(Math.min(...per)).toBeGreaterThanOrEqual(MIN_LOCK_STRANDS)
        expect(set.count).toBeLessThanOrEqual(2 * LOCK_STRAND_BUDGET[q])
        if (preset === 'messy') expect(set.count).toBeGreaterThan(0.6 * LOCK_STRAND_BUDGET[q])
      }
    }
  })

  it('are the same for the same locks, and an edit to one lock leaves the others alone', () => {
    const hair = hairLocksPreset('messy', 1, scalpLayout(model))
    const shapes = solve(hair)
    expect(placeLockStrands(shapes, 12000)).toEqual(placeLockStrands(shapes, 12000))
    const edited = solve({ ...hair, locks: hair.locks.map((l, i) => (i === 0 ? { ...l, length: l.length * 0.7 } : l)) })
    const of = (set: ReturnType<typeof placeLockStrands>, li: number) => {
      const out: number[] = []
      for (let i = 0; i < set.count; i++) if (set.lock[i] === li) out.push(set.place[i * 4], set.place[i * 4 + 1], set.place[i * 4 + 2])
      return out.sort((a, b) => a - b)
    }
    const a = placeLockStrands(shapes, 12000)
    const b = placeLockStrands(edited, 12000)
    const other = shapes.findIndex((s) => s.id !== hair.locks[0].id)
    expect(edited[other].id).toBe(shapes[other].id)
    expect(of(b, other)).toEqual(of(a, other))
  })

  it("stay where they are through a drag of the hair's Length, Lift or Messiness (only the frames are sent again)", () => {
    const hair = hairLocksPreset('messy', 1, scalpLayout(model))
    const shapes = solve(hair)
    const colors = shapes.map(() => '#c8641e')
    const key = lockStrandKey(shapes, colors, 24000, hair.seed)
    const placed = placeLockStrands(shapes, 24000, hair.seed)
    for (const edit of [{ length: 0.8 }, { length: 1.35 }, { lift: 0.3 }, { messiness: 0.9 }]) {
      const moved = solve({ ...hair, ...edit })
      // (the edit does change the locks as drawn)
      expect(moved.some((s, i) => Math.abs(s.pose.length - shapes[i].pose.length) > 1 || s.pose.lift !== shapes[i].pose.lift)).toBe(true)
      expect(lockStrandKey(moved, colors, 24000, hair.seed)).toBe(key)
      expect(placeLockStrands(moved, 24000, hair.seed)).toEqual(placed)
    }
    // a lock's own size, or the hair's seed, places them again
    const longer = solve({ ...hair, locks: hair.locks.map((l, i) => (i === 0 ? { ...l, length: l.length + 20 } : l)) })
    expect(lockStrandKey(longer, colors, 24000, hair.seed)).not.toBe(key)
    expect(lockStrandKey(shapes, colors, 24000, hair.seed + 1)).not.toBe(key)
  })

  it('end as the tip is shaped: shorter at the edges of a point, level when blunt, split at a fork', () => {
    expect(strandReach('point', 0.95, 0.5)).toBeLessThan(strandReach('point', 0.05, 0.5) - 0.2)
    for (const u of [-1, -0.5, 0, 0.5, 1]) expect(strandReach('blunt', u, 1)).toBeGreaterThanOrEqual(0.97)
    expect(strandReach('fork', 0, 0)).toBeCloseTo(FORK_AT, 5)
    expect(strandReach('fork', 0.8, 0)).toBe(1)
    expect(strandReach('round', 1, 0)).toBeGreaterThan(0.85)
  })

  it('are darker in lower layers and inside a lock', () => {
    const shapes = solve(hairLocksPreset('messy', 1, scalpLayout(model)))
    const set = placeLockStrands(shapes, 12000)
    const top = Math.max(...shapes.map((s) => s.layer))
    const mean = (f: (i: number) => boolean) => {
      let s = 0
      let n = 0
      for (let i = 0; i < set.count; i++) {
        if (!f(i)) continue
        s += set.shade[i]
        n++
      }
      return s / n
    }
    // clearly: rows of locks in the head's own colour must still part
    expect(mean((i) => shapes[set.lock[i]].layer === 0)).toBeLessThan(0.9 * mean((i) => shapes[set.lock[i]].layer === top))
    expect(mean((i) => set.place[i * 4 + 1] < 0.2)).toBeLessThan(mean((i) => set.place[i * 4 + 1] > 0.8) - 0.1)
  })

  it('read each lock spine and frames from one row of texels', () => {
    const shapes = solve(hairLocksPreset('spiky', 1, scalpLayout(model)))
    const f = lockFrames(shapes)
    expect(f.width).toBe((SPINE_STEPS + 1) * FRAME_TEXELS)
    expect(f.height).toBe(shapes.length)
    const s = shapes[2]
    const o = (2 * f.width + 5 * FRAME_TEXELS) * 4
    expect(f.data[o]).toBeCloseTo(s.points[5][0], 3)
    expect(f.data[o + 3]).toBeCloseTo(s.widths[5], 3)
    expect(f.data[o + 7]).toBeCloseTo(s.thicks[5], 3)
    expect(f.data[o + 10]).toBeCloseTo(s.ups[5][2], 5)
  })

  it('map where the locks lie on the head, so the head fur under them lies down', () => {
    for (const style of ['messy', 'spiky'] as const) {
      const shapes = solve(hairLocksPreset(style, 1, scalpLayout(model)))
      const c = lockCover(shapes)
      const at = (q: readonly number[]) => {
        const [ix, iy] = coverTexel(c.centre, q as [number, number, number])
        const k = (iy * COVER_W + ix) * 4
        return { cover: c.data[k] / 255, far: (c.data[k + 1] / Math.max(1, c.data[k])) * COVER_R }
      }
      // at every root, and a third of the way along each lock that lies along the head
      for (const s of shapes) {
        const root = at(s.points[0])
        expect(root.cover).toBe(1)
        // the fur at the root is pressed (rooted no further out than the lock)
        const rootDist = Math.hypot(...s.points[0].map((x, r) => x - c.centre[r]))
        expect(root.far).toBeGreaterThan(rootDist - 3)
        if (s.lock.build !== 'stuffed') expect(at(s.points[4]).cover).toBeGreaterThan(0.5)
      }
      // the face (in front of and below the centre) is clear
      expect(at([c.centre[0], c.centre[1] - 60, c.centre[2] + 150]).cover).toBe(0)
    }
  })
})
