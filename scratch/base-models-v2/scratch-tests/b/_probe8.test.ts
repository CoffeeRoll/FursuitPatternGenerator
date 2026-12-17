import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Lip samples of the model the app builds (design options included). WHO=realistic:rabbit OUT=/abs/file
it('probe8', () => {
  const out: string[] = []
  for (const w of (process.env.WHO ?? 'realistic:rabbit').split(',')) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((q) => q.id === id)!
    const m = designHead(structuredClone(pr.design)) as any
    out.push(`== ${w} features ${JSON.stringify(pr.design.features)} frontStart ${m.lip.frontStart} lobe ${m.lip.lobe} n ${m.lip.params.length}`)
    m.lip.params.forEach((q: any, i: number) => {
      const p = m.point(q.z, q.theta)
      const h = m.hull(q.z, q.theta)
      out.push(`  ${i}: z ${q.z.toFixed(2)} th ${q.theta.toFixed(3)} -> (${p.map((c: number) => c.toFixed(2))}) hull (${h.map((c: number) => c.toFixed(2))})`)
    })
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
