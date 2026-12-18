// Scratch probe (code review): cost and size of the moving-jaw meshes, new against start. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead } from '../src/render/splitHead'
import { loadStyledPresets } from './presetLoader'
import { designHead as baseHead } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/designHead'
import { buildRegions as baseRegions } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/regions'
import { buildMouth as baseMouth } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/mouth'
import { buildSplitHead as baseSplit } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/render/splitHead'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const best = (f: () => void, n = 5) => {
  let t = Infinity
  for (let i = 0; i < n; i++) {
    const t0 = performance.now()
    f()
    t = Math.min(t, performance.now() - t0)
  }
  return Math.round(t)
}

it('moving-jaw meshes', { timeout: 900000 }, () => {
  const lines: string[] = ['base | new: ms, vertices upper+jaw | start: ms, vertices upper+jaw']
  for (const [style, id] of [['toony', 'cat'], ['toony', 'wolf'], ['realistic', 'otter'], ['toony', 'ferret']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    const m = designHead(design)
    const r = buildRegions(m, design)
    const mouth = buildMouth(m, r)
    const s = buildSplitHead(m, r, mouth)!
    const tn = best(() => buildSplitHead(m, r, mouth))
    const bm = baseHead(design as never)
    const br = baseRegions(bm, design as never)
    const bmouth = baseMouth(bm, br)
    const bs = baseSplit(bm, br, bmouth)!
    const tb = best(() => baseSplit(bm, br, bmouth))
    lines.push(`${style}:${id} | ${tn} ms, ${s.upper.positions.length / 3}+${s.jaw.positions.length / 3} | ${tb} ms, ${bs.upper.positions.length / 3}+${bs.jaw.positions.length / 3}`)
  }
  writeFileSync(`${OUT}/split.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(5)
})
