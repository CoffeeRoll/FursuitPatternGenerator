import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'

// Throwaway: the traced lip line of one base, point by point.
it('lip dump', () => {
  const out: string[] = []
  const [style, id] = (process.env.WHO ?? 'realistic:rabbit').split(':')
  const sets: Record<string, number>[] = JSON.parse(process.env.PARAMSETS ?? '[{}]')
  const p = loadStyledPresets(style as 'toony' | 'realistic').find((q) => q.id === id)!
  for (const set of sets) {
    const design = structuredClone(p.design)
    Object.assign(design.params, set)
    const model = designHead(design)
    const lip = model.lip
    out.push(`${style}:${id} ${JSON.stringify(set)} frontStart=${lip.frontStart} lobe=${lip.lobe} zFront=${model.zFront.toFixed(1)}`)
    out.push(lip.params.map((q, k) => { const pt = model.hull(q.z, q.theta); return `${k}:${pt[0].toFixed(1)},${pt[1].toFixed(1)},${pt[2].toFixed(1)}` }).join(' '))
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
}, 600000)
