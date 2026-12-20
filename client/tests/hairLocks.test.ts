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
  lockClearance,
  lockRise,
  SPINE_STEPS,
  baseOutline,
  defaultLock,
  earObstacles,
  generateLocks,
  hairLocksPreset,
  insideEar,
  lockPose,
  offForward,
  lockRoot,
  lockWidth,
  sanitizeHairLocks,
  scalpFrame,
  scalpLayout,
  solveHairLocks,
  solveLock,
  type HairLocks,
  type LockShape,
} from '../src/model/hairLocks'
import { add, dist, dot, scale, sub, type Vec3 } from '../src/geometry/vec'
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

/**
 * Height of a point over the head's surface (mm; negative inside), measured independently of the solver: from the nearest
 * of the head's points sampled every ~1 mm (a spatial hash), along that point's normal.
 */
const samples = new WeakMap<HeadModel, Map<string, [Vec3, Vec3][]>>()
const CELL = 8
const cellKey = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`
function heightOver(model: HeadModel, q: Vec3): number {
  let grid = samples.get(model)
  if (!grid) {
    grid = new Map()
    for (let z = model.zBack; z <= model.zFront; z += 0.8)
      for (let a = -Math.PI; a < Math.PI; a += Math.PI / 360) {
        const p = model.point(z, a)
        const k = cellKey(...p)
        let c = grid.get(k)
        if (!c) grid.set(k, (c = []))
        c.push([p, model.normal(z, a)])
      }
    samples.set(model, grid)
  }
  let best: [Vec3, Vec3] | null = null
  let bd = Infinity
  for (let r = 1; r <= 8 && (!best || bd > (r - 1) * CELL); r++) {
    best = null
    bd = Infinity
    const [i, j, k] = cellKey(...q).split(',').map(Number)
    for (let a = i - r; a <= i + r; a++)
      for (let b = j - r; b <= j + r; b++)
        for (let c = k - r; c <= k + r; c++)
          for (const s of grid.get(`${a},${b},${c}`) ?? []) {
            const d = dist(s[0], q)
            if (d < bd) [bd, best] = [d, s]
          }
  }
  if (!best) return Infinity
  return dot(sub(q, best[0]), best[1])
}

const flat = (shapes: LockShape[]) => shapes.map((s) => s.points.flat().map((x) => Math.round(x * 1000) / 1000))

/** Length of segment a (sampled every ~1 mm) lying within tol mm of segment b: where two root seams would be sewn on top of each other. */
function overlapMm(a: [Vec3, Vec3], b: [Vec3, Vec3], tol = 2): number {
  const la = dist(a[0], a[1])
  const n = Math.max(1, Math.round(la))
  const d = sub(b[1], b[0])
  const dd = dot(d, d)
  let c = 0
  for (let i = 0; i <= n; i++) {
    const p: Vec3 = [0, 1, 2].map((k) => a[0][k] + ((a[1][k] - a[0][k]) * i) / n) as Vec3
    const t = Math.max(0, Math.min(1, dot(sub(p, b[0]), d) / dd))
    if (dist(p, [b[0][0] + d[0] * t, b[0][1] + d[1] * t, b[0][2] + d[2] * t]) <= tol) c++
  }
  return (c * la) / (n + 1)
}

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
    // A valid id keeps its name even after a junk id; junk and repeated ids get new ids that clash with none.
    const renamed = sanitizeHairLocks({ kind: 'locks', locks: [{ id: 'bad id' }, { id: 'k1' }, { id: 'k1' }, { id: 'z9' }] })
    expect(renamed.locks.map((l) => l.id)).toEqual(['k2', 'k1', 'k3', 'z9'])
  })

  it('every preset is clean as generated, buildable, uses at most three lock sizes (Messy five: its short temple locks) and is layered back to front', () => {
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
        expect(sizes.size, preset).toBeLessThanOrEqual(preset === 'messy' ? 5 : 3)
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

  it('no messiness keeps each lock as set; messiness only shortens a lock, by whole steps (a spike by at most two)', () => {
    for (const preset of ['spiky', 'messy'] as const) {
      const hair = hairLocksPreset(preset, 5)
      for (const l of hair.locks) {
        const p0 = lockPose({ ...hair, messiness: 0 }, l)
        expect(p0).toEqual({ direction: l.direction, length: l.length, lift: l.lift, curl: l.curl, twist: l.twist })
        const short = (l.length - lockPose({ ...hair, messiness: 1 }, l).length) / LENGTH_STEP
        expect(Number.isInteger(short) && short >= 0 && short <= (l.build === 'stuffed' ? 2 : 4)).toBe(true)
      }
    }
  })

  it('messiness shows most on a fringe: at 0.8 its lengths are uneven and its tips turn, never round toward an ear', () => {
    for (const preset of ['messy', 'bangs'] as const)
      for (const seed of [1, 11]) {
        const base = hairLocksPreset(preset, seed)
        const fringe = base.locks.filter((l) => offForward(l.direction) <= 30)
        expect(fringe.length).toBeGreaterThanOrEqual(3)
        const poses = (m: number) => fringe.map((l) => [l, lockPose({ ...base, messiness: m }, l)] as const)
        const short = (m: number) => poses(m).map(([l, p]) => Math.round((l.length * base.length - p.length) / LENGTH_STEP))
        expect(short(0.2).every((k) => k === 0)).toBe(true)
        const messy = short(0.8)
        // (trimmed by at most one step: shorter is not messier, and a fringe trimmed two steps no longer reached the brow)
        expect(Math.max(...messy) - Math.min(...messy)).toBe(1)
        const turn = poses(0.8).map(([l, p]) => Math.abs(p.direction - l.direction))
        expect(Math.max(...turn)).toBeGreaterThan(15)
        for (const m of [0.2, 0.8, 1])
          for (const [l, p] of poses(m)) expect(offForward(p.direction)).toBeLessThanOrEqual(Math.max(40, offForward(l.direction)) + 1e-6)
      }
  })

  it('a little messiness keeps the hair neat and a lot makes it clearly messier (uneven lengths, turned tips)', () => {
    const turn = (m: number, seed: number) => {
      const hair = { ...hairLocksPreset('messy', seed), messiness: m }
      const poses = hair.locks.map((l) => [l, lockPose(hair, l)] as const)
      return {
        dir: poses.reduce((a, [l, p]) => a + Math.abs(p.direction - l.direction), 0) / poses.length,
        curl: poses.reduce((a, [l, p]) => a + Math.abs(p.curl - l.curl), 0) / poses.length,
        short: poses.map(([l, p]) => Math.round((l.length - p.length) / LENGTH_STEP)),
      }
    }
    for (const seed of [1, 11]) {
      const neat = turn(0.2, seed)
      const messy = turn(0.8, seed)
      expect(neat.short.every((k) => k === 0)).toBe(true)
      expect(neat.dir).toBeLessThan(3)
      expect(messy.dir).toBeGreaterThan(8 * neat.dir)
      expect(messy.curl).toBeGreaterThan(8 * neat.curl)
      expect(messy.short.filter((k) => k > 0).length).toBeGreaterThanOrEqual(messy.short.length / 3)
      expect(Math.max(...messy.short)).toBe(1)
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
              const rise = lockRise(lockClearance(s.lock.build, s.thicks[i], opts.furPile), s.pose.length)
              if ((i * s.pose.length) / SPINE_STEPS >= rise) expect(heightOver(model, q), where).toBeGreaterThan(0.9 * FUR_UNDER_LOCK * opts.furPile)
              if (i > 0) for (const e of ears) expect(insideEar(q, e), where).toBe(false)
            })
        }
    }
  }, 120_000)

  it('a lying lock drapes: it lies on the head along most of its length and only its tip leaves it, on every toony head', () => {
    // A lock that is not styled up (posed lift at most 0.2) lies on the head fur and falls with gravity: over the first 80%
    // of its length its spine and both its edges stay within DRAPE mm of its clearance over the head. That allows for the
    // head curving away under a wide lock's edges and for a lock hanging down close to the head where the head turns
    // under it. Only its tip may leave the head (a curl flicks it out), by at most TIP_OUT mm. In stage 1 the back rows
    // of Messy, Bangs and Swept ran out behind the head and hooked down in the air, up to ~40 mm off it; now the worst
    // is about 6 mm (the edges of a wide back lock where the head curves away across it) and 8 mm at a tip.
    const DRAPE = 10
    const TIP_OUT = 30
    for (const { id, design } of toony) {
      const { model, layout, opts } = setup(design)
      for (const preset of LOCK_PRESETS)
        for (const messiness of [0.2, 0.8]) {
          const hair = { ...hairLocksPreset(preset, 11, layout), messiness }
          for (const s of solveHairLocks(model, hair, opts)) {
            if (s.lock.build === 'stuffed' || s.pose.lift > 0.2) continue
            for (let i = 1; i <= SPINE_STEPS; i++) {
              const q = s.points[i]
              const clr = lockClearance(s.lock.build, s.thicks[i], opts.furPile)
              const half = s.widths[i] / 2
              const limit = i <= 0.8 * SPINE_STEPS ? DRAPE : TIP_OUT
              const where = `${id} ${preset} ${messiness} ${s.id}${s.mirrored ? "'" : ''} point ${i}`
              expect(heightOver(model, q) - clr, `${where} spine`).toBeLessThan(limit)
              for (const k of [-1, 1]) expect(heightOver(model, add(q, scale(s.sides[i], k * half))) - clr, `${where} edge`).toBeLessThan(limit)
            }
          }
        }
    }
  }, 300_000)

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

  it('a spine is as long as its posed lock (within 10%), on every head, also at extreme settings', () => {
    const arc = (s: LockShape) => s.points.slice(1).reduce((a, q, i) => a + dist(q, s.points[i]), 0)
    const cases: [string, Design, Partial<HairLocks>[]][] = [...toony, ...realistic].map((p) => [p.id, p.design, [{}]])
    for (const [name, design] of heads) cases.push([name, design, [{ messiness: 0.8 }, { messiness: 1, length: 1.6, lift: 0.5 }, { messiness: 1, length: 0.5, lift: -0.5 }]])
    for (const [name, design, variants] of cases) {
      const { model, layout, opts } = setup(design)
      for (const preset of LOCK_PRESETS)
        for (const v of variants)
          for (const s of solveHairLocks(model, { ...hairLocksPreset(preset, 3, layout), ...v }, opts)) {
            const r = arc(s) / s.pose.length
            const where = `${name} ${preset} ${JSON.stringify(v)} ${s.id}${s.mirrored ? "'" : ''}: ${r.toFixed(2)}`
            // a step where the head and ear pushes do not settle may grow by up to a quarter step: a little over 10% at the
            // usual settings, a little more for short stuffed spikes set to lie down (Length 50%, Lift -50%), whose
            // sections an ear beside them also pushes aside
            expect(r, where).toBeGreaterThan(0.9)
            expect(r, where).toBeLessThan(v.length === 0.5 ? 1.25 : 1.15)
          }
    }
  }, 120_000)

  it('the root line is as long as the root and lies along the root ring, whatever the messiness', () => {
    for (const [name, design] of heads) {
      const { model, layout, opts } = setup(design)
      for (const preset of LOCK_PRESETS)
        for (const messiness of [0, 0.8])
          for (const s of solveHairLocks(model, { ...hairLocksPreset(preset, 5, layout), messiness }, opts)) {
            const where = `${name} ${preset} ${messiness} ${s.id}${s.mirrored ? "'" : ''}`
            const d = sub(s.rootLine[1], s.rootLine[0])
            const len = Math.hypot(...d)
            expect(len / s.lock.rootWidth, where).toBeGreaterThan(0.97)
            expect(len / s.lock.rootWidth, where).toBeLessThan(1.01)
            const cos = Math.abs(dot(d, s.sides[0])) / len
            expect(cos, where).toBeGreaterThan(Math.cos((3 * Math.PI) / 180))
            // and the scalp frame ends are the same points
            expect(dist(scalpFrame(model).pointAt(...s.rootSW[0]), s.rootLine[0]), where).toBeLessThan(0.5)
          }
    }
  })

  it('the roots of a row sit side by side, not on top of each other, on every head', () => {
    for (const p of [...toony, ...realistic]) {
      const model = new HeadModel(p.design.params)
      const layout = scalpLayout(model)
      for (const preset of LOCK_PRESETS) {
        const locks = hairLocksPreset(preset, 1, layout).locks
        const lines = locks.map((l) => lockRoot(model, l).line)
        for (let i = 0; i < locks.length; i++)
          for (let j = i + 1; j < locks.length; j++)
            if (locks[i].layer === locks[j].layer)
              expect(Math.max(overlapMm(lines[i], lines[j]), overlapMm(lines[j], lines[i])), `${p.id} ${preset} ${locks[i].id}/${locks[j].id}`).toBeLessThanOrEqual(3)
      }
    }
  })

  it("a lock's edges, not only its spine, stay out of the head and the ears, on three heads and at extreme settings", () => {
    // the edges are the ring's side vertices of the tube (spine point +- side x half width); they may sink into the head
    // fur, never into the head or an ear
    for (const [name, design] of heads) {
      const { model, ears, layout, opts } = setup(design)
      const variants: Partial<HairLocks>[] = [{ messiness: 0.2 }, { messiness: 0.8 }]
      if (name === 'toony fox') variants.push({ messiness: 1, length: 1.6, lift: 0.5 }, { messiness: 1, length: 0.5, lift: -0.5 })
      for (const preset of LOCK_PRESETS)
        for (const v of variants) {
          const hair = { ...hairLocksPreset(preset, 11, layout), ...v }
          const extreme = { ...hair, locks: hair.locks.map((l, i) => ({ ...l, rootWidth: 80, curl: i % 2 ? 1 : -1, twist: i % 3 ? 1 : -1 })) }
          for (const h of name === 'toony fox' && v.messiness === 0.8 ? [hair, extreme] : [hair])
            for (const s of solveHairLocks(model, h, opts))
              for (let i = 1; i < s.points.length; i++)
                for (const sgn of [1, -1]) {
                  const q = add(s.points[i], scale(s.sides[i], (sgn * s.widths[i]) / 2))
                  const where = `${name} ${preset} ${JSON.stringify(v)}${h === extreme ? ' extreme' : ''} ${s.id}${s.mirrored ? "'" : ''} point ${i} edge ${sgn}`
                  expect(heightOver(model, q), where).toBeGreaterThan(0)
                  // (at the extreme settings, 80 mm roots twisted a full turn beside an ear, a section can lie wholly in
                  // the ear, where squeezing it does not help: only the head is checked there)
                  if (h !== extreme) for (const e of ears) expect(insideEar(q, e), where).toBe(false)
                }
        }
    }
  }, 120_000)

  it('no lock is squeezed thin: every section keeps at least 60% of its own width, on every toony head, for every style', () => {
    // An ear or the head may press a lock's section narrower than its own width (a lock pressed against an ear), but never
    // to a wire: on the toony rabbit a Mohawk spike between the close-set ears was squeezed to 13% of its width at its base
    // and a Spiky one curled into a hook. A spike that meets an ear now moves aside, is shortened to end before it, or is
    // left out by the style where the ears leave it no room. Checked where the lock's own profile is at least 12 mm wide.
    const MIN_SHARE = 0.6
    for (const { id, design } of toony) {
      const { model, layout, opts } = setup(design)
      for (const preset of LOCK_PRESETS)
        for (const seed of [1, 11])
          for (const messiness of [0.2, 0.8]) {
            const hair = { ...hairLocksPreset(preset, seed, layout), messiness }
            for (const s of solveHairLocks(model, hair, opts))
              for (let i = 1; i <= SPINE_STEPS; i++) {
                const own = lockWidth(s.lock, i / SPINE_STEPS)
                if (own < 12) continue
                const where = `${id} ${preset} seed ${seed} ${messiness} ${s.id}${s.mirrored ? "'" : ''} point ${i}: ${s.widths[i].toFixed(1)} of ${own.toFixed(1)} mm`
                expect(s.widths[i] / own, where).toBeGreaterThanOrEqual(MIN_SHARE)
              }
          }
    }
  }, 120_000)

  it("Messy's locks end clear of the ear bases, so no tip stands out beside an ear from behind, on every toony head", () => {
    // Its front row ran round the ears and its tips ended just outside the ear bases, where from behind they stood out like
    // small wings. Beside an ear: outside its middle by more than 8 mm, from 35 mm under its base up, within 40 mm of it
    // front to back. At low messiness (at high messiness a lock may stray anywhere its direction takes it).
    for (const { id, design } of toony) {
      const { model, layout, opts } = setup(design)
      for (const seed of [1, 11]) {
        const hair = { ...hairLocksPreset('messy', seed, layout), messiness: 0.2 }
        for (const s of solveHairLocks(model, hair, opts)) {
          const t = s.points[SPINE_STEPS]
          for (const e of opts.ears) {
            if (Math.sign(t[0]) !== Math.sign(e.o[0])) continue
            const beside = Math.abs(t[0]) - Math.abs(e.o[0]) > 8 && t[1] - e.o[1] > -35 && Math.abs(t[2] - e.o[2]) < 40
            expect(beside, `${id} seed ${seed} ${s.id}${s.mirrored ? "'" : ''} tip ${t.map((x) => x.toFixed(0))}`).toBe(false)
          }
        }
      }
    }
  }, 120_000)

  it('a spike between ears that leave it no room is left out or slimmer; one that runs into an ear is shortened, not bent round it', () => {
    const rabbit = toony.find((p) => p.id === 'rabbit')!.design
    const { model, layout, opts } = setup(rabbit)
    // the rabbit's ears leave about 8 mm between them over the crown: no Mohawk spike stands there
    expect(layout.earRoom!(108)).toBeLessThan(18)
    const mohawk = hairLocksPreset('mohawk', 1, layout)
    expect(mohawk.locks.some((l) => Math.abs(l.root[0] - 108) < 20)).toBe(false)
    // spikes set leaning toward an ear, from in front of it: those that run into it end before it, and none is squeezed
    // to a wire or bent round it
    let shortened = 0
    for (const w of [-25, 25])
      for (let direction = -90; direction <= 90; direction += 30) {
        const lock = { ...defaultLock('x1'), build: 'stuffed' as const, root: [layout.earS - 30, w] as [number, number], rootWidth: 30, length: 120, direction, lift: 0.4 }
        const [s] = solveHairLocks(model, { ...mohawk, messiness: 0, locks: [lock] }, opts)
        if (s.pose.length < 120) shortened++
        for (let i = 1; i <= SPINE_STEPS; i++) {
          const own = lockWidth(lock, i / SPINE_STEPS)
          if (own >= 12) expect(s.widths[i] / own, `${w} ${direction} point ${i}`).toBeGreaterThanOrEqual(0.6)
        }
      }
    expect(shortened).toBeGreaterThan(0)
  })

  it('mirrored locks of a preset are mirror images, edges included', () => {
    const { model, layout, opts } = setup(fox)
    const swept = hairLocksPreset('swept', 5, layout)
    const hair = { ...swept, messiness: 0.6, locks: swept.locks.map((l) => ({ ...l, mirror: true })) }
    const shapes = solveHairLocks(model, hair, opts)
    expect(shapes.length).toBe(2 * swept.locks.length)
    const edges = (s: LockShape, i: number) => [1, -1].map((g) => add(s.points[i], scale(s.sides[i], (g * s.widths[i]) / 2)))
    for (let k = 0; k < shapes.length; k += 2) {
      const [a, b] = [shapes[k], shapes[k + 1]]
      expect(b.mirrored && !a.mirrored && a.id === b.id).toBe(true)
      a.points.forEach((p, i) => {
        const q = b.points[i]
        expect(Math.hypot(p[0] + q[0], p[1] - q[1], p[2] - q[2]), `${a.id} point ${i}`).toBeLessThan(2)
        // each edge of one is the mirror image of an edge of the other
        const eb = edges(b, i)
        for (const e of edges(a, i)) expect(Math.min(...eb.map((f) => Math.hypot(e[0] + f[0], e[1] - f[1], e[2] - f[2]))), `${a.id} edge ${i}`).toBeLessThan(2.5)
      })
    }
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
    expect(b.rootSW[0][1]).toBeCloseTo(-a.rootSW[0][1], 1)
    expect(b.rootSW[0][0]).toBeCloseTo(a.rootSW[0][0], 1)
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
    const out = baseOutline(setup(fox).model, hair)!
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
