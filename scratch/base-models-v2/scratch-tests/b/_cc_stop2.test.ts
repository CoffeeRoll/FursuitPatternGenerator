// Scratch probe (code review): the stop seam when the stop is found at the nose's back edge. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { buildSeamKey } from '../src/model/regions'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'
import { buildSeamKey as baseSeamKey } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/regions'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r1 = (x: number) => Math.round(x * 10) / 10

it('stop seam by nose settings', { timeout: 600000 }, () => {
  const lines: string[] = []
  const cases: [Style, string, keyof Design['params'], number[]][] = [
    ['toony', 'base', 'nosePosition', [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1]],
    ['toony', 'bear', 'noseProtrusion', [12, 16, 20, 24, 28, 32, 35]],
    ['toony', 'bear', 'nosePosition', [0.5, 0.6, 0.7, 0.8, 0.9, 1]],
    ['realistic', 'bear', 'nosePosition', [0.5, 0.6, 0.7, 0.8, 0.9, 1]],
    ['realistic', 'otter', 'nosePosition', [0.5, 0.6, 0.7, 0.8, 0.9, 1]],
    ['toony', 'wolf', 'noseHeight', [44.8, 50, 60, 70, 80, 90]],
    ['toony', 'fox', 'nosePosition', [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]],
    ['realistic', 'husky', 'nosePosition', [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1]],
  ]
  for (const [style, id, key, values] of cases) {
    const d = find(style, id)
    const opts = headOptions(d)
    const b = new BaseModel(d.params, undefined, opts)
    const row = values.map((x) => {
      const m = new HeadModel({ ...d.params, [key]: x }, undefined, opts)
      return `${x}: stop ${r1(m.zStop)} seam ${r1(buildSeamKey(m).zStopSeam)} rimTop ${r1(m.noseRim[0])}`
    })
    lines.push(`${style}:${id} ${key} | start: stop ${r1(b.zStop)} seam ${r1(baseSeamKey(b as never).zStopSeam)} | ${row.join(' | ')}`)
  }
  writeFileSync(`${OUT}/stop2.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(8)
})
