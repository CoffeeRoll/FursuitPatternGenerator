import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor, type Design } from '../src/model/design'
import { earObstacles, hairLocksPreset, scalpLayout, solveHairLocks } from '../src/model/hairLocks'
import { gridNormal, surfaceGrid } from '../src/model/surfaceGrid'
import { loadStyledPresets } from './presetLoader'

const toony = loadStyledPresets('toony')
const realistic = loadStyledPresets('realistic')
const find = (list: { id: string; design: Design }[], k: string) => list.find((p) => p.id.includes(k))!.design

describe('the head surface grid the lock solver reads', () => {
  it('follows the head over the scalp, the back of the head and the forehead', () => {
    for (const design of [find(toony, 'fox'), find(realistic, 'wolf')]) {
      const model = new HeadModel(design.params)
      const grid = surfaceGrid(model)
      const ev = new Float64Array(9)
      let seed = 3
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      let worst = 0
      let worstTurn = 0
      for (let k = 0; k < 4000; k++) {
        // the upper half of the head, from the very back to the front of the head
        const z = model.zBack + rnd() * (model.zFront - model.zBack)
        const theta = (rnd() * 2 - 1) * 1.5
        grid.eval(z, theta, ev)
        const p = model.point(z, theta)
        worst = Math.max(worst, Math.hypot(ev[0] - p[0], ev[1] - p[1], ev[2] - p[2]))
        const n = model.normal(z, theta)
        const g = gridNormal(ev, z)
        worstTurn = Math.max(worstTurn, Math.acos(Math.min(1, n[0] * g[0] + n[1] * g[1] + n[2] * g[2])))
      }
      expect(worst).toBeLessThan(0.05)
      expect((worstTurn * 180) / Math.PI).toBeLessThan(8)
    }
  })

  it('gives the same locks whatever was solved on the head before', () => {
    const design = find(toony, 'husky')
    const solve = (first: 'messy' | 'bangs') => {
      const model = new HeadModel(design.params)
      const ears = earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right'))
      const opts = { ears, furPile: design.fur.pile }
      const layout = scalpLayout(model)
      solveHairLocks(model, hairLocksPreset(first, 5, layout), opts)
      return solveHairLocks(model, { ...hairLocksPreset('swept', 2, layout), messiness: 0.7 }, opts)
    }
    const a = solve('messy')
    const b = solve('bangs')
    expect(a.map((s) => s.points)).toEqual(b.map((s) => s.points))
  })
})
