// Scratch probe (code review): the stop found on the carved snout instead of the finished surface. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead, headOptions } from '../src/model/designHead'
import { HeadModel as FixedHead } from './_cc_headModel_fix'
import { loadStyledPresets } from './presetLoader'
import { designHead as baseHead } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/designHead'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'

it('stop on the carved snout', { timeout: 900000 }, () => {
  const lines: string[] = ['A. zStop along nose sliders: as is | with findStop reading foamPoint']
  const cases: [string, string, string, number[]][] = [
    ['toony', 'base', 'nosePosition', [0, 0.25, 0.5, 0.7, 0.75, 0.8, 0.9, 1]],
    ['toony', 'bear', 'nosePosition', [0, 0.25, 0.5, 0.7, 0.75, 0.8, 0.9, 1]],
    ['toony', 'bear', 'noseProtrusion', [0, 8, 16, 18, 19, 20, 35]],
    ['realistic', 'bear', 'nosePosition', [0, 0.25, 0.5, 0.7, 0.75, 0.8, 0.9, 1]],
    ['realistic', 'otter', 'nosePosition', [0, 0.25, 0.5, 0.7, 0.8, 0.9, 1]],
    ['toony', 'fox', 'nosePosition', [0, 0.25, 0.5, 0.75, 1]],
    ['realistic', 'husky', 'nosePosition', [0, 0.25, 0.5, 0.75, 1]],
    ['toony', 'wolf', 'noseHeight', [15, 30, 50, 70, 90]],
    ['realistic', 'wolf', 'noseHeight', [15, 30, 50, 70, 90]],
  ]
  let throws = 0
  for (const [style, id, key, values] of cases) {
    const design = structuredClone(loadStyledPresets(style as 'toony').find((p) => p.id === id)!.design)
    const asIs: string[] = []
    const fixed: string[] = []
    for (const v of values) {
      ;(design.params as unknown as Record<string, number>)[key] = v
      asIs.push(designHead(design).zStop.toFixed(1))
      try {
        fixed.push(new FixedHead(design.params, undefined, headOptions(design)).zStop.toFixed(1))
      } catch (e) {
        throws++
        fixed.push(`THROW ${(e as Error).message.slice(0, 40)}`)
      }
    }
    lines.push(`${style}:${id} ${key} ${values.join(',')}`)
    lines.push(`  as is: ${asIs.join(' ')}`)
    lines.push(`  fixed: ${fixed.join(' ')}`)
  }
  lines.push('B. defaults, all bases: start | as is | fixed')
  let worstAsIs = 0
  let worstFixed = 0
  for (const style of ['toony', 'realistic'] as const) {
    for (const p of loadStyledPresets(style)) {
      const st = baseHead(p.design as never).zStop
      const a = designHead(p.design).zStop
      const f = new FixedHead(p.design.params, undefined, headOptions(p.design)).zStop
      worstAsIs = Math.max(worstAsIs, Math.abs(a - st))
      worstFixed = Math.max(worstFixed, Math.abs(f - st))
      if (Math.abs(a - st) > 2.5 || Math.abs(f - st) > 2.5) lines.push(`  ${style}:${p.id} ${st.toFixed(1)} | ${a.toFixed(1)} | ${f.toFixed(1)}`)
    }
  }
  lines.push(`  largest move against the start: as is ${worstAsIs.toFixed(1)} mm, fixed ${worstFixed.toFixed(1)} mm (rows above: bases that move more than 2.5 mm either way)`)
  lines.push(`throws: ${throws}`)
  writeFileSync(`${OUT}/stopfix.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(10)
})
