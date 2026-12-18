// Debug probe (never committed): builds the regions of one design and writes the error stack, if any.
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'

it('regions probe', () => {
  const OUT = process.env.OUT!
  const lines: string[] = []
  const [style, id] = (process.env.WHO || 'realistic:wolf').split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((p) => p.id === id)!
  for (const ov of JSON.parse(process.env.LIST || '[{}]')) {
    const design = structuredClone(pr.design)
    Object.assign(design.params, ov)
    try {
      const model = designHead(design)
      const regions = buildRegions(model, design)
      const ring = regions.nose[0][0]
      let vmax = 0
      for (const [, v] of ring) vmax = Math.max(vmax, v)
      lines.push(`${JSON.stringify(ov)} ok: nose rings ${regions.nose.length}, pts ${ring.length}, vmax ${vmax.toFixed(4)}`)
    } catch (e) {
      lines.push(`${JSON.stringify(ov)} THREW ${(e as Error).message}\n${((e as Error).stack || '').split('\n').filter((l) => /src\/|polygon/.test(l)).slice(0, 14).join('\n')}`)
    }
  }
  writeFileSync(OUT, lines.join('\n') + '\n')
})
