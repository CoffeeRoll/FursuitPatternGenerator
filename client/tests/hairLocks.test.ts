import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor, sanitizeDesign, type Design } from '../src/model/design'
import { defaultHair, sanitizeHair } from '../src/model/hair'
import {
  LENGTH_STEP,
  LOCK_LIMITS,
  LOCK_PRESETS,
  MAX_LOCKS,
  FUR_UNDER_LOCK,
  ROOT_RISE,
  SPINE_STEPS,
  baseOutline,
  defaultLock,
  earObstacles,
  generateLocks,
  hairLocksPreset,
  insideEar,
  lockPose,
  lockWidth,
  sanitizeHairLocks,
  scalpLayout,
  solveHairLocks,
  solveLock,
  type HairLocks,
  type LockShape,
} from '../src/model/hairLocks'
import type { Vec3 } from '../src/geometry/vec'
import { loadStyledPresets } from './presetLoader'

const toony = loadStyledPresets('toony')
const realistic = loadStyledPresets('realistic')
const heads: [string, Design][] = [
  ['toony fox', toony.find((p) => p.id === 'fox')!.design],
  ['toony husky', toony.find((p) => p.id === 'husky')!.design],
  [`realistic ${realistic[0].id}`, realistic[0].design],
]
const fox = heads[0][1]

function setup(design: Design) {
  const model = new HeadModel(design.params)
  const ears = earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right'))
  return { model, ears, layout: scalpLayout(model), opts: { ears, furPile: design.fur.pile } }
}

/** Height of a point over the head's surface along the surface normal (mm; negative inside). */
function heightOver(model: HeadModel, q: Vec3): number {
  const prm = model.paramOf(q)
  const p = model.point(prm.z, prm.theta)
  const n = model.normal(prm.z, prm.theta)
  return (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q[2] - p[2]) * n[2]
}

const flat = (shapes: LockShape[]) => shapes.map((s) => s.points.flat().map((x) => Math.round(x * 1000) / 1000))

describe('hair locks: settings', () => {
  it('a saved hair without a kind still loads as the same puff, with no kind added', () => {
    const h = sanitizeHair({ enabled: true, style: 'mohawk', size: 1.2 })
    expect(h.kind).toBeUndefined()
    expect('kind' in h).toBe(false)
    expect(sanitizeDesign({ name: 'Old' }).hair).toEqual(defaultHair())
  })

  it('are cleaned when loaded: limits, kinds, unique stable ids, at most MAX_LOCKS', () => {
    const h = sanitizeHair({
      kind: 'locks',
      enabled: true,
      preset: 'beehive',
      messiness: 4,
      seed: -3,
      pile: 999,
      locks: [
        { id: 'a1', rootWidth: 2, length: 5000, tip: 'star', build: 'stuffed', direction: 270, root: [999, -999], color: '#ABCDEF' },
        { id: 'a1', lift: 'up' },
        { id: 'bad id!' },
        'junk',
      ],
    }) as HairLocks
    expect(h.kind).toBe('locks')
    expect(h.preset).toBe('custom')
    expect(h.messiness).toBe(1)
    expect(h.seed).toBe(0)
    expect(h.pile).toBe(150)
    const ids = h.locks.map((l) => l.id)
    expect(ids[0]).toBe('a1')
    expect(new Set(ids).size).toBe(ids.length)
    const [a] = h.locks
    expect(a.rootWidth).toBe(LOCK_LIMITS.rootWidth.min)
    expect(a.length).toBe(LOCK_LIMITS.length.max)
    expect(a.tip).toBe('point')
    expect(a.build).toBe('stuffed')
    expect(a.direction).toBe(-90)
    expect(a.root).toEqual([LOCK_LIMITS.s.max, LOCK_LIMITS.w.min])
    expect(a.color).toBe('#abcdef')
    expect(sanitizeHairLocks(h)).toEqual(h)
    const many = sanitizeHairLocks({ kind: 'locks', locks: Array.from({ length: 200 }, (_, i) => ({ id: `x${i}` })) })
    expect(many.locks.length).toBe(MAX_LOCKS)
  })

  it('every preset is clean as generated, buildable, uses at most three lock sizes and is layered back to front', () => {
    for (const [, design] of heads) {
      const { layout } = setup(design)
      for (const preset of LOCK_PRESETS) {
        const hair = hairLocksPreset(preset, 1, layout)
        expect(sanitizeHairLocks(hair), preset).toEqual(hair)
        expect(hair.locks.length, preset).toBeGreaterThanOrEqual(5)
        for (const l of hair.locks) {
          expect(l.rootWidth, preset).toBeGreaterThanOrEqual(15)
          expect(l.length, preset).toBeGreaterThanOrEqual(30)
        }
        const sizes = new Set(hair.locks.map((l) => `${l.rootWidth}x${l.length}`))
        expect(sizes.size, preset).toBeLessThanOrEqual(3)
        // later layers sit further forward (smaller s): the back is sewn first
        const layers = [...new Set(hair.locks.map((l) => l.layer))].sort((a, b) => a - b)
        const meanS = layers.map((k) => {
          const ls = hair.locks.filter((l) => l.layer === k)
          return ls.reduce((t, l) => t + l.root[0], 0) / ls.length
        })
        for (let i = 1; i < meanS.length; i++) expect(meanS[i], preset).toBeLessThan(meanS[i - 1])
      }
    }
  })
})

describe('hair locks: messiness', () => {
  it('the same seed gives the same hair, another seed another one', () => {
    const { model, layout, opts } = setup(fox)
    const hair = hairLocksPreset('messy', 7, layout)
    const a = flat(solveHairLocks(model, hair, opts))
    expect(flat(solveHairLocks(model, structuredClone(hair), opts))).toEqual(a)
    expect(flat(solveHairLocks(model, { ...hair, seed: 8 }, opts))).not.toEqual(a)
  })

  it('editing, adding or removing one lock leaves every other lock as it was', () => {
    const { model, layout, opts } = setup(fox)
    const hair = hairLocksPreset('messy', 3, layout)
    const before = new Map(solveHairLocks(model, hair, opts).map((s) => [s.id, s.points]))
    const edited = structuredClone(hair)
    edited.locks[2] = { ...edited.locks[2], length: edited.locks[2].length + 30, direction: 120 }
    edited.locks.splice(5, 1)
    edited.locks.push({ ...defaultLock('k1'), root: [40, 10] })
    const removed = hair.locks[5].id
    for (const s of solveHairLocks(model, edited, opts)) {
      if (s.id === hair.locks[2].id || s.id === 'k1') continue
      expect(s.points, s.id).toEqual(before.get(s.id))
    }
    expect(solveHairLocks(model, edited, opts).some((s) => s.id === removed)).toBe(false)
  })

  it('no messiness keeps each lock as set; messiness changes a length by at most one step', () => {
    const hair = hairLocksPreset('spiky', 5)
    for (const l of hair.locks) {
      const p0 = lockPose({ ...hair, messiness: 0 }, l)
      expect(p0).toEqual({ direction: l.direction, length: l.length, lift: l.lift, curl: l.curl, twist: l.twist })
      const p1 = lockPose({ ...hair, messiness: 1 }, l)
      expect([l.length - LENGTH_STEP, l.length, l.length + LENGTH_STEP]).toContain(p1.length)
    }
  })
})

describe('hair locks on the head', () => {
  it('every preset, at low and high messiness, stays outside the head and the ears and lies on the head fur, on three heads', () => {
    for (const [name, design] of heads) {
      const { model, ears, layout, opts } = setup(design)
      for (const preset of LOCK_PRESETS)
        for (const messiness of [0.2, 0.8]) {
          const hair = { ...hairLocksPreset(preset, 11, layout), messiness }
          for (const s of solveHairLocks(model, hair, opts))
            s.points.forEach((q, i) => {
              const where = `${name} ${preset} ${messiness} ${s.id}${s.mirrored ? "'" : ''} point ${i}`
              expect(heightOver(model, q), where).toBeGreaterThan(0.5)
              // past its root a lock lies on the head fur, not inside it
              if ((i * s.pose.length) / SPINE_STEPS >= ROOT_RISE) expect(heightOver(model, q), where).toBeGreaterThan(0.9 * FUR_UNDER_LOCK * opts.furPile)
              if (i > 0) for (const e of ears) expect(insideEar(q, e), where).toBe(false)
            })
        }
    }
  })

  it('reaches out to about its length, and points the way it is set', () => {
    const { model, opts } = setup(fox)
    const hair = { ...hairLocksPreset('messy', 1), messiness: 0, locks: [] }
    const back = solveLock(model, hair, { ...defaultLock('a'), root: [60, 0], direction: 0, length: 100, lift: 0.2 }, false, opts)
    const fwd = solveLock(model, hair, { ...defaultLock('b'), root: [20, 0], direction: 180, length: 100, lift: 0.2 }, false, opts)
    const reach = (s: LockShape) => Math.hypot(...([0, 1, 2].map((k) => s.points[12][k] - s.points[0][k]) as [number, number, number]))
    expect(reach(back)).toBeGreaterThan(55)
    expect(reach(back)).toBeLessThanOrEqual(101)
    expect(back.points[12][2]).toBeLessThan(back.points[0][2] - 30) // +Z is forward: a lock set back goes back
    expect(fwd.points[12][2]).toBeGreaterThan(fwd.points[0][2] + 20)
  })

  it('a mirrored lock is the mirror image of its lock', () => {
    const { model, opts } = setup(fox)
    const hair = { ...hairLocksPreset('messy', 9), messiness: 0.7 }
    const lock = { ...defaultLock('m'), root: [50, 30] as [number, number], direction: 60, rootTurn: 20, twist: 0.4, curl: 0.3, mirror: true }
    const [a, b] = solveHairLocks(model, { ...hair, locks: [lock] }, opts)
    expect(b.mirrored).toBe(true)
    a.points.forEach((p, i) => {
      const q = b.points[i]
      expect(Math.hypot(p[0] + q[0], p[1] - q[1], p[2] - q[2]), `point ${i}`).toBeLessThan(2)
    })
    expect(b.rootSW[0][1]).toBeCloseTo(-a.rootSW[0][1], 6)
  })

  it('narrows to its tip by tip shape; the base patch covers every root', () => {
    const l = defaultLock('t')
    expect(lockWidth({ ...l, tip: 'point' }, 1)).toBe(0)
    expect(lockWidth({ ...l, tip: 'round' }, 1)).toBe(0)
    expect(lockWidth({ ...l, tip: 'blunt' }, 1)).toBeGreaterThan(10)
    expect(lockWidth({ ...l, tip: 'fork' }, 1)).toBeGreaterThan(10)
    // flat and two-sided locks stay full and come to their point late (a leaf); stuffed spikes narrow like a cone
    expect(lockWidth({ ...l, tip: 'point', build: 'flat' }, 0.75)).toBeGreaterThan(1.2 * lockWidth({ ...l, tip: 'point', build: 'stuffed' }, 0.75))
    for (let t = 0; t <= 1; t += 0.05) expect(lockWidth({ ...l, tip: 'point', build: 'double' }, t)).toBeLessThanOrEqual(l.rootWidth)
    const hair = hairLocksPreset('swept', 1)
    const out = baseOutline(hair)!
    expect(out.length).toBeGreaterThanOrEqual(3)
    const inside = (s: number, w: number) => {
      let c = false
      for (let i = 0, j = out.length - 1; i < out.length; j = i++) {
        const [si, wi] = out[i]
        const [sj, wj] = out[j]
        if (wi > w !== wj > w && s < ((sj - si) * (w - wi)) / (wj - wi) + si) c = !c
      }
      return c
    }
    for (const lk of hair.locks) expect(inside(lk.root[0], lk.root[1]), lk.id).toBe(true)
  })

  it('generates locks quickly enough to follow a slider', () => {
    const { model, layout, opts } = setup(fox)
    const hair = { ...hairLocksPreset('messy', 1, layout), locks: generateLocks('messy', layout) }
    solveHairLocks(model, hair, opts)
    const t0 = performance.now()
    for (let i = 0; i < 5; i++) solveHairLocks(model, { ...hair, messiness: i / 5 }, opts)
    expect((performance.now() - t0) / 5).toBeLessThan(60)
  })
})
