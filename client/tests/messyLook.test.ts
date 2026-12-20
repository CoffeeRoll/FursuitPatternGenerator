import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { earParamsFor } from '../src/model/design'
import { earObstacles, hairLocksPreset, scalpLayout } from '../src/model/hairLocks'
import { loadStyledPresets } from './presetLoader'
import { messMeasures } from './messyMeasures'

// Messy at high Messiness looks messier than at low by what a maker sees (tips pointing different ways, some locks
// lifted and some lying, a ragged outline), with as much hair: the crown stays covered and the head about as covered
// (turned and standing locks open a few small gaps elsewhere)
describe('Messy hair at high Messiness', () => {
  const presets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const heads = [['toony', 'fox'], ['toony', 'husky'], ['toony', 'rabbit'], ['toony', 'cat'], ['realistic', 'wolf'], ['realistic', 'fox']] as const
  for (const [style, id] of heads)
    it(`is messier than at low Messiness and keeps the crown covered (${style} ${id})`, () => {
      const d = presets[style].find((p) => p.id === id)!.design
      const model = new HeadModel(d.params)
      const ears = earObstacles(model, earParamsFor(d, 'left'), earParamsFor(d, 'right'))
      const hair = hairLocksPreset('messy', 1, scalpLayout(model))
      const at = (messiness: number) => messMeasures(model, { ...hair, messiness }, { ears, furPile: d.fur.pile })
      const neat = at(0.2)
      const messy = at(0.8)
      expect(messy.tipSpread).toBeGreaterThan(5 * neat.tipSpread)
      expect(messy.liftSpread).toBeGreaterThan(5 * neat.liftSpread)
      expect(messy.roughness).toBeGreaterThan(neat.roughness)
      expect(messy.volume).toBeGreaterThan(neat.volume - 0.5)
      expect(messy.crown).toBeGreaterThan(neat.crown - 0.01)
      expect(messy.coverage).toBeGreaterThan(neat.coverage - 0.035)
    })
})
