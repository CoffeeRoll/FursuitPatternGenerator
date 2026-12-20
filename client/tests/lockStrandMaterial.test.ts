import { describe, expect, it } from 'vitest'
import { Color } from 'three'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor, type Design } from '../src/model/design'
import { earObstacles, hairLocksPreset, scalpLayout, solveHairLocks } from '../src/model/hairLocks'
import { LOCK_STRAND_BUDGET, lockFrames, placeLockStrands } from '../src/render/lockStrands'
import { LOCK_FORK, LOCK_STUFFED, buildLockStrandChunks, framesTexture } from '../src/render/lockStrandMaterial'
import { loadStyledPresets } from './presetLoader'

const design = loadStyledPresets('toony').find((p) => p.id.includes('fox'))!.design as Design
const model = new HeadModel(design.params)
const opts = { ears: earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right')), furPile: design.fur.pile }

describe("the hair strands' GPU data", () => {
  it('re-sends the locks frames in place while the number of locks stays, and makes a new texture when it changes', () => {
    const hair = hairLocksPreset('messy', 1, scalpLayout(model))
    const shapes = solveHairLocks(model, hair, opts)
    const tex = framesTexture(null, shapes)
    expect(tex.image.height).toBe(shapes.length)
    const moved = solveHairLocks(model, { ...hair, messiness: 0.9 }, opts)
    const v = tex.version
    expect(framesTexture(tex, moved)).toBe(tex)
    expect(tex.version).toBeGreaterThan(v)
    expect(Array.from(tex.image.data as Float32Array)).toEqual(Array.from(lockFrames(moved).data))
    const fewer = solveHairLocks(model, { ...hair, locks: hair.locks.slice(1) }, opts)
    expect(framesTexture(tex, fewer)).not.toBe(tex)
  })

  it('carries each strand its lock, the fork and stuffed flags and its colour times its shade, in chunks', () => {
    for (const preset of ['spiky', 'messy'] as const) {
      const shapes = solveHairLocks(model, hairLocksPreset(preset, 1, scalpLayout(model)), opts)
      const colors = shapes.map((_, i) => (i % 2 ? '#c06020' : '#406080'))
      const set = placeLockStrands(shapes, LOCK_STRAND_BUDGET.draft)
      const chunks = buildLockStrandChunks(set, shapes, colors, 1000)
      expect(chunks.length).toBe(Math.ceil(set.count / 1000))
      expect(chunks.reduce((a, g) => a + g.instanceCount, 0)).toBe(set.count)
      let o = 0
      for (const g of chunks) {
        const lock = g.getAttribute('iLock').array as Float32Array
        const col = g.getAttribute('iColor').array as Float32Array
        for (let k = 0; k < g.instanceCount; k += 37) {
          const i = o + k
          const li = set.lock[i]
          const s = shapes[li]
          expect(lock[k * 2]).toBe(li)
          expect(lock[k * 2 + 1]).toBe((s.lock.tip === 'fork' ? LOCK_FORK : 0) + (s.lock.build === 'stuffed' ? LOCK_STUFFED : 0))
          const c = new Color(colors[li])
          expect(col[k * 3]).toBeCloseTo(c.r * set.shade[i], 5)
          expect(col[k * 3 + 2]).toBeCloseTo(c.b * set.shade[i], 5)
        }
        o += g.instanceCount
      }
      if (preset === 'spiky') expect(shapes.some((s) => s.lock.build === 'stuffed')).toBe(true)
    }
  })
})
