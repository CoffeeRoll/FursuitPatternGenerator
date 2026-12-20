import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor } from '../src/model/design'
import { LOCK_PRESETS, SPINE_STEPS, earObstacles, hairLocksPreset, lockPose, lockRoot, scalpLayout, solveHairLocks, type LockShape } from '../src/model/hairLocks'
import { LOCK_RING, buildLockMesh, buildLockMeshes, buildLocksCached, lockShade, lockShellPile, newLockCache, shadeHex, tubeShade } from '../src/render/lockGeometry'
import type { MeshArrays } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'

const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
const model = new HeadModel(fox.params)
const opts = { ears: earObstacles(model, earParamsFor(fox, 'left'), earParamsFor(fox, 'right')), furPile: fox.fur.pile }
const shapes = (preset: (typeof LOCK_PRESETS)[number], messiness = 0.5) =>
  solveHairLocks(model, { ...hairLocksPreset(preset, 3, scalpLayout(model)), messiness }, opts)

const v = (a: ArrayLike<number>, i: number): [number, number, number] => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]]

/** Share of triangles whose winding agrees with their vertices' normals. */
function outwardShare(m: MeshArrays) {
  let ok = 0
  const T = m.indices.length / 3
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [m.indices[t * 3], m.indices[t * 3 + 1], m.indices[t * 3 + 2]].map((i) => v(m.positions, i))
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const n = v(m.normals, m.indices[t * 3])
    if (Math.hypot(fn[0], fn[1], fn[2]) < 1e-9 || fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2] > 0) ok++
  }
  return ok / T
}

describe('lock tubes', () => {
  it('loft every preset into finite tubes that face outward, with the fur flowing along the spine', () => {
    for (const preset of LOCK_PRESETS)
      for (const s of shapes(preset)) {
        const m = buildLockMesh(s)
        expect(m.positions.every(Number.isFinite), `${preset} ${s.id}`).toBe(true)
        expect(m.normals.every(Number.isFinite), `${preset} ${s.id}`).toBe(true)
        expect(outwardShare(m), `${preset} ${s.id}`).toBeGreaterThan(0.99)
        // flow at the root ring is the spine's first tangent
        const f = v(m.flow!, 0)
        const t = s.tangents[0]
        expect(f[0] * t[0] + f[1] * t[1] + f[2] * t[2]).toBeGreaterThan(0.99)
      }
  })

  it('follows the spine: the root ring sits on the root, the tube stays near the spine', () => {
    const s = shapes('messy')[0]
    const m = buildLockMesh(s)
    // the root ring's width line (its two edge points) is centred on the root (a lofted lock's lens is thicker on top)
    const e0 = v(m.positions, 0)
    const e1 = v(m.positions, LOCK_RING / 2)
    const mid = [0, 1, 2].map((k) => (e0[k] + e1[k]) / 2)
    expect(Math.hypot(mid[0] - s.points[0][0], mid[1] - s.points[0][1], mid[2] - s.points[0][2])).toBeLessThan(0.01)
    const reach = Math.max(...s.widths) / 2 + 1
    for (let i = 0; i < m.positions.length / 3; i++) {
      const p = v(m.positions, i)
      const d = Math.min(...s.points.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))
      expect(d).toBeLessThan(reach + s.pose.length / 12)
    }
  })

  it('a forked tip has two prongs; a pointed tip has no end cap; mirror images get their own tubes', () => {
    const base = shapes('messy')[0]
    const pointed = buildLockMesh({ ...base, lock: { ...base.lock, tip: 'point' } })
    const forked = buildLockMesh({ ...base, lock: { ...base.lock, tip: 'fork' } })
    expect(forked.positions.length).toBeGreaterThan(pointed.positions.length * 1.5)
    const all = shapes('spiky')
    const meshes = buildLockMeshes(all)
    expect(meshes.map((m) => [m.id, m.mirrored])).toEqual(all.map((s: LockShape) => [s.id, s.mirrored]))
    expect(buildLockMeshes(LOCK_PRESETS.flatMap((p) => shapes(p))).some((m) => m.mirrored)).toBe(LOCK_PRESETS.some((p) => hairLocksPreset(p).locks.some((l) => l.mirror)))
  })

  it('draws a short shell pile that still follows the hair pile', () => {
    expect(lockShellPile(10)).toBe(5)
    expect(lockShellPile(100)).toBeCloseTo(12)
    expect(lockShellPile(150)).toBe(14)
  })

  it('shades lower layers darker and each lock a little apart, never brighter than the hair colour', () => {
    expect(lockShade(0, 3, 'm1')).toBeLessThan(lockShade(3, 3, 'm1'))
    for (const id of ['m1', 'm2', 's7', 'b12']) for (const layer of [0, 1, 2, 3]) expect(lockShade(layer, 3, id)).toBeLessThanOrEqual(1)
    expect(lockShade(1, 3, 'm1')).not.toBe(lockShade(1, 3, 'm2'))
    expect(shadeHex('#804020', 0.5)).toBe('#402010')
    expect(shadeHex('#ffffff', 1)).toBe('#ffffff')
  })
})

describe('lock tubes kept between edits', () => {
  it('re-solve only the locks an edit changes: none for colour, one for a one-lock pile or length edit, all for a slider', () => {
    const d = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
    const model = new HeadModel(d.params)
    const ears = earObstacles(model, earParamsFor(d, 'left'), earParamsFor(d, 'right'))
    const hair = { ...hairLocksPreset('messy', 2, scalpLayout(model)), enabled: true, messiness: 0.6 }
    hair.locks = hair.locks.map((l, i) => (i === 1 ? { ...l, mirror: true } : l))
    const opts = { ears, furPile: 30 }
    const cache = newLockCache()
    const a = buildLocksCached(cache, model, hair, opts)
    // the same shapes and tubes as solving them all afresh
    const fresh = solveHairLocks(model, hair, opts)
    expect(a.shapes).toEqual(fresh)
    expect(a.meshes).toEqual(buildLockMeshes(fresh))
    // colour: nothing re-solved
    const coloured = { ...hair, color: '#123456', locks: hair.locks.map((l, i) => (i === 3 ? { ...l, color: '#ff0000' } : l)) }
    const b0 = buildLocksCached(cache, model, coloured, opts)
    b0.meshes.forEach((m, i) => expect(m).toBe(a.meshes[i]))
    // one flat lock's pile sets its loft: only that lock's tube is new
    const piled = { ...coloured, locks: coloured.locks.map((l, i) => (i === 3 ? { ...l, pile: 20 } : l)) }
    const b = buildLocksCached(cache, model, piled, opts)
    expect(b.meshes.filter((m, i) => m !== b0.meshes[i]).map((m) => m.id)).toEqual([hair.locks[3].id])
    expect(b.shapes).toEqual(solveHairLocks(model, piled, opts))
    // one lock longer: only that lock's tube is new
    const edited = { ...piled, locks: piled.locks.map((l, i) => (i === 3 ? { ...l, length: l.length + 20 } : l)) }
    const c = buildLocksCached(cache, model, edited, opts)
    const changed = c.meshes.filter((m, i) => m !== b.meshes[i]).map((m) => m.id)
    expect(changed).toEqual([hair.locks[3].id])
    expect(c.shapes).toEqual(solveHairLocks(model, edited, opts))
    // a slider for all locks, or another fur pile under them: every lock re-solved
    const messier = buildLocksCached(cache, model, { ...edited, messiness: 0.9 }, opts)
    messier.meshes.forEach((m, i) => expect(m).not.toBe(c.meshes[i]))
    const bare = buildLocksCached(cache, model, { ...edited, messiness: 0.9 }, { ears, furPile: 0 })
    expect(bare.shapes).toEqual(solveHairLocks(model, { ...edited, messiness: 0.9 }, { ears, furPile: 0 }))
  })
})

describe('locks on a marking', () => {
  it('rest on the head fur pile at their root, and a pile change under one root re-solves that lock alone', () => {
    const d = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
    const model = new HeadModel(d.params)
    const ears = earObstacles(model, earParamsFor(d, 'left'), earParamsFor(d, 'right'))
    const hair = { ...hairLocksPreset('messy', 2, scalpLayout(model)), enabled: true, messiness: 0.4 }
    // a flat lock lying on the top of the head (not styled up), so it rests on the fur
    const mark = hair.locks.find((l) => l.build === 'flat' && !l.mirror && lockPose(hair, l).lift <= 0.05 && lockRoot(model, l).root.n[1] > 0.6)!
    // a marking with a 60 mm pile under one root (the left half of the head, beyond that root's w), 25 mm elsewhere
    const at = (lim: number) => (p: [number, number, number]) => (p[0] > lim ? 60 : 25)
    const rootX = lockRoot(model, mark).root.p[0]
    const others = hair.locks.filter((l) => l.id !== mark.id && !l.mirror).map((l) => lockRoot(model, l).root.p[0])
    const lim = Math.max(...others.filter((x) => x < rootX)) / 2 + rootX / 2
    // (past its rise: a lock is up on the fur by a little past half its length)
    const height = (s: LockShape) => s.points[Math.round(SPINE_STEPS * 0.75)]
    const cache = newLockCache()
    // the same pile everywhere gives the same locks as the base pile alone
    const flat = buildLocksCached(cache, model, hair, { ears, furPile: 25, furPileAt: () => 25 })
    expect(flat.shapes).toEqual(solveHairLocks(model, hair, { ears, furPile: 25 }))
    const marked = buildLocksCached(cache, model, hair, { ears, furPile: 25, furPileAt: at(lim) })
    const fresh = solveHairLocks(model, hair, { ears, furPile: 25, furPileAt: at(lim) })
    expect(marked.shapes).toEqual(fresh)
    const moved = marked.meshes.filter((m, i) => m !== flat.meshes[i]).map((m) => m.id)
    const under60 = hair.locks.filter((l) => lockRoot(model, l).root.p[0] > lim).map((l) => l.id)
    expect(under60).toContain(mark.id)
    expect([...new Set(moved)].sort()).toEqual([...new Set(under60)].sort())
    // that lock stands further off the head: on the longer fur at its root, not on the base pile
    const i = flat.shapes.findIndex((s) => s.id === mark.id && !s.mirrored)
    const r = lockRoot(model, mark).root
    const off = (s: LockShape) => {
      const q = height(s)
      return (q[0] - r.p[0]) * r.n[0] + (q[1] - r.p[1]) * r.n[1] + (q[2] - r.p[2]) * r.n[2]
    }
    expect(off(marked.shapes[i]) - off(flat.shapes[i])).toBeGreaterThan(6)
  })
})

describe('lock tube shading', () => {
  it('is darker under a lock and at its sewn root, and every tube vertex has a brightness', () => {
    expect(tubeShade(60, -1)).toBeLessThan(tubeShade(60, 0))
    expect(tubeShade(60, 0)).toBeLessThan(tubeShade(60, 1))
    expect(tubeShade(60, 1)).toBeCloseTo(1)
    expect(tubeShade(0, 1)).toBeLessThan(tubeShade(30, 1))
    for (const s of shapes('messy')) {
      const m = buildLockMesh(s)
      expect(m.shade!.length).toBe(m.positions.length / 3)
      expect(m.shade!.every((k) => k > 0.4 && k <= 1)).toBe(true)
    }
  })
})
