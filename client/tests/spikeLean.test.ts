import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor } from '../src/model/design'
import { earObstacles, hairLocksPreset, scalpLayout, solveHairLocks } from '../src/model/hairLocks'
import { loadStyledPresets } from './presetLoader'

describe('stuffed spikes', () => {
  it('stand up and back from the head, never far out to the side past an ear (no horns), at low and high messiness', () => {
    for (const [style, id] of [['toony', 'fox'], ['toony', 'rabbit'], ['toony', 'husky'], ['realistic', 'wolf']] as const) {
      const design = loadStyledPresets(style).find((p) => p.id === id)!.design
      const model = new HeadModel(design.params)
      const ears = earObstacles(model, earParamsFor(design, 'left'), earParamsFor(design, 'right'))
      const layout = scalpLayout(model)
      for (const messiness of [0.2, 0.8]) {
        const hair = { ...hairLocksPreset('spiky', 1, layout), messiness }
        for (const s of solveHairLocks(model, hair, { ears, furPile: design.fur.pile })) {
          const a = s.points[0]
          const b = s.points[s.points.length - 1]
          const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
          // the share of the spike's reach that goes out to the side, away from the middle line (was up to 0.77)
          const out = (Math.sign(a[0]) * d[0]) / Math.hypot(d[0], d[1], d[2])
          expect(out, `${style} ${id} ${messiness} ${s.id}${s.mirrored ? ' (mirror)' : ''}`).toBeLessThan(messiness < 0.5 ? 0.45 : 0.6)
        }
      }
    }
  })
})
