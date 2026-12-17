import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

it('bench', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:base,toony:cat,realistic:wolf').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`)) continue
      let b = Infinity, mt = Infinity
      for (let k = 0; k < 9; k++) {
        const t0 = performance.now()
        const m = designHead(pr.design)
        const t1 = performance.now()
        buildHeadMesh(m)
        const t2 = performance.now()
        b = Math.min(b, t1 - t0)
        mt = Math.min(mt, t2 - t1)
      }
      out.push(`${style}:${pr.id} build ${b.toFixed(1)} mesh ${mt.toFixed(1)}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
}, 120000)
