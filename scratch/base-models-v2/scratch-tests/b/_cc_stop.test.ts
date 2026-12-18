// Scratch probe (code review): where the stop and the mouth corner are found, new against start. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const all = (['toony', 'realistic'] as const).flatMap((style) => sets[style].map((p) => [style, p.id] as const))
const r1 = (x: number) => Math.round(x * 10) / 10

it('stop and mouth corner by nose settings', { timeout: 600000 }, () => {
  const lines: string[] = ['base | start: zStop zFace zFront zMouthCorner | new default: zStop rimTopZ searchStartZ zMouthCorner | zStop at nosePosition 0 / 1 | zStop at noseHeight 90 | zStop at noseProtrusion 0 / 35']
  for (const [style, id] of all) {
    const d = find(style, id)
    const opts = headOptions(d)
    const b = new BaseModel(d.params, undefined, opts)
    const at = (over: Partial<Design['params']>) => new HeadModel({ ...d.params, ...over }, undefined, opts)
    const m = at({})
    const z0 = m.zFront - 0.25 * (m.zFront - m.zFace) - 5
    lines.push(
      `${style}:${id} | ${r1(b.zStop)} ${r1(b.zFace)} ${r1(b.zFront)} ${r1(b.zMouthCorner)} | ${r1(m.zStop)} ${r1(m.noseRim[0])} ${r1(z0)} ${r1(m.zMouthCorner)} | ${r1(at({ nosePosition: 0 }).zStop)} / ${r1(at({ nosePosition: 1 }).zStop)} | ${r1(at({ noseHeight: 90 }).zStop)} | ${r1(at({ noseProtrusion: 0 }).zStop)} / ${r1(at({ noseProtrusion: 35 }).zStop)}`,
    )
  }
  writeFileSync(`${OUT}/stop.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(25)
})
