// Scratch probe (code review): does the nose's Width slider still move the lips once the nose is at its cap? Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const find = (style: 'toony' | 'realistic', id: string): Design => structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
const r1 = (x: number) => Math.round(x * 10) / 10

it('nose width past its cap', { timeout: 900000 }, () => {
  const lines: string[] = ['base | noseWidth: built nose width / x of the lowest point of the lip curve / x where the front curve ends']
  for (const [style, id] of [['toony', 'ferret'], ['realistic', 'wolf'], ['toony', 'cat']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    const cells: string[] = []
    for (const w of [30, 45, 60, 80, 100, 120]) {
      const m = new HeadModel({ ...d.params, noseWidth: w }, undefined, opts)
      const lip = m.lip
      const lobe = m.point(lip.params[lip.lobe].z, lip.params[lip.lobe].theta)
      const join = m.point(lip.params[lip.frontStart].z, lip.params[lip.frontStart].theta)
      cells.push(`${w}: ${r1(2 * m.noseFrame.halfWidth)} / ${r1(lobe[0])} / ${r1(join[0])}`)
    }
    lines.push(`${style}:${id} | ${cells.join(' | ')}`)
  }
  writeFileSync(`${OUT}/lipw.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(4)
})
