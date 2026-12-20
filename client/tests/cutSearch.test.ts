import { describe, expect, it } from 'vitest'
import { checkFurPieces, checkFurStaged, CutCache, runCutSearch, type AutoSplitCut, type CutStep } from '../src/pattern/buildPattern'
import { furCheckShowsCuts, mergeFurCuts, withFurPieces } from '../src/hooks/useFurCheck'
import { loadStyledPresets } from './presetLoader'

// The seam check answers in two steps (the pieces at once, then the cuts piece by piece in the
// pattern worker, with other work in between): these pin the parts that run without a worker.
const cat = () => structuredClone(loadStyledPresets('toony').find((p) => p.id === 'cat')!.design)
const split = { autoSplit: 0.12, quality: 'normal' as const }
const noPause = () => Promise.resolve()
const counted = (search: CutStep[], runs: { n: number }) =>
  search.map((step) => () => {
    runs.n++
    return step()
  })

describe('seam check in two steps', () => {
  it('has the same pieces as the check in one go, and its search finds the same cuts', async () => {
    const d = cat()
    const whole = checkFurPieces(d, split)
    const { check, search } = checkFurStaged(d, split)
    expect(check.cuts).toEqual([])
    expect(check.pieces).toEqual(whole.pieces)
    expect(whole.cuts.length).toBeGreaterThan(0)
    expect(await runCutSearch(search, noPause, () => false)).toEqual(whole.cuts)
    // nothing to search when splitting is off
    expect(checkFurStaged(d, { ...split, autoSplit: 0 }).search).toEqual([])
    expect(checkFurStaged(d).search).toEqual([])
  }, 60_000)

  it('searches a piece at a time, letting work that came in first run in between', async () => {
    const { search } = checkFurStaged(cat(), split)
    expect(search.length).toBeGreaterThan(1)
    const order: string[] = []
    const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
    const steps = search.map((step, i) => () => {
      order.push(`piece ${i}`)
      return step()
    })
    setTimeout(() => order.push('other job'), 0)
    await runCutSearch(steps, pause, () => false)
    expect(order[0]).toBe('other job')
    expect(order.length).toBe(search.length + 1)
  }, 60_000)

  it('drops the search as soon as a newer check comes in', async () => {
    const { search } = checkFurStaged(cat(), split)
    const runs = { n: 0 }
    let newer = false
    const pause = () => {
      if (runs.n === 1) newer = true
      return Promise.resolve()
    }
    expect(await runCutSearch(counted(search, runs), pause, () => newer)).toBeNull()
    expect(runs.n).toBe(1)
    // and when the newer check comes in during the last piece, its cuts are not given either
    const last = { n: 0 }
    expect(await runCutSearch(counted(search, last), noPause, () => last.n === search.length)).toBeNull()
  }, 60_000)

  it('flattens a piece once per head shape and setting', async () => {
    const d = cat()
    const fresh = await runCutSearch(checkFurStaged(d, split).search, noPause, () => false)
    const cache = new CutCache()
    const first = await runCutSearch(checkFurStaged(d, split, cache).search, noPause, () => false)
    const n = cache.misses
    expect(first).toEqual(fresh)
    expect(n).toBeGreaterThan(0)
    expect(cache.hits).toBe(0)
    // the same design again: no piece is flattened
    expect(await runCutSearch(checkFurStaged(d, split, cache).search, noPause, () => false)).toEqual(fresh)
    expect(cache.misses).toBe(n)
    expect(cache.hits).toBe(n)
    // another quality, limit or head shape starts afresh and gives the same cuts as without the cache
    for (const [design, s] of [
      [d, { ...split, quality: 'draft' as const }],
      [d, { ...split, autoSplit: 0.1 }],
      [{ ...d, params: { ...d.params, headWidth: d.params.headWidth * 1.05 } }, split],
    ] as const) {
      const before = cache.misses
      const uncached = await runCutSearch(checkFurStaged(design, s).search, noPause, () => false)
      const steps = checkFurStaged(design, s, cache).search
      expect(await runCutSearch(steps, noPause, () => false)).toEqual(uncached)
      expect(cache.misses - before).toBe(steps.length)
    }
    // a bounded cache forgets the oldest outlines
    const small = new CutCache(1)
    const find = () => null
    small.get('s', [[[0, 0], [1, 0], [0, 1]]], find)
    small.get('s', [[[0, 0], [2, 0], [0, 1]]], find)
    small.get('s', [[[0, 0], [1, 0], [0, 1]]], find)
    expect([small.hits, small.misses]).toEqual([0, 3])
  }, 120_000)

  it('merges the cuts only into a check of the design they were found for', () => {
    const result = { pieces: [], cuts: [], dangling: [], layoutFailed: false, millis: 1 }
    const cuts: AutoSplitCut[] = [{ key: 'cheek-L#0', name: 'Cheek', lines: [[[0, 0], [0, 1]]] }]
    const stored = (key: string | null, r: typeof result | null = result) => ({ result: r, key, busy: false, cutsPending: true, hadCuts: false })
    expect(mergeFurCuts(stored('a'), 'a', cuts)).toEqual({ ...stored('a'), result: { ...result, cuts }, cutsPending: false })
    expect(mergeFurCuts(stored('b'), 'a', cuts)).toBeNull()
    expect(mergeFurCuts({ ...stored(null, null), busy: true }, 'a', cuts)).toBeNull()
    expect(mergeFurCuts(stored('a'), 'a', null)).toBeNull()
  })

  it('keeps the note on the dashed cuts as it was while the cuts of a newer check are coming', () => {
    const pieces = { pieces: [], cuts: [], dangling: [], layoutFailed: false, millis: 1 }
    const cuts: AutoSplitCut[] = [{ key: 'cheek-L#0', name: 'Cheek', lines: [[[0, 0], [0, 1]]] }]
    // a check of design a with a cut, shown
    let s = mergeFurCuts(withFurPieces({ result: null, key: null, busy: true, cutsPending: false, hadCuts: false }, pieces, 'a'), 'a', cuts)!
    expect(furCheckShowsCuts(s)).toBe(true)
    // quick edits: the pieces of b, then of c (b's search dropped) come in; the note stays until c's cuts do
    s = withFurPieces(s, pieces, 'b')
    expect([s.key, s.result!.cuts, furCheckShowsCuts(s)]).toEqual(['b', [], true])
    expect(mergeFurCuts(s, 'b', null)).toBeNull()
    s = withFurPieces(s, pieces, 'c')
    expect(furCheckShowsCuts(s)).toBe(true)
    s = mergeFurCuts(s, 'c', [])!
    expect(furCheckShowsCuts(s)).toBe(false)
    // and with no cuts before, it does not show until cuts come
    s = withFurPieces(s, pieces, 'd')
    expect(furCheckShowsCuts(s)).toBe(false)
    expect(furCheckShowsCuts(mergeFurCuts(s, 'd', cuts)!)).toBe(true)
  })
})
