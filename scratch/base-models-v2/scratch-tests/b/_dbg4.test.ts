import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg4', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'realistic:bear').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead(pr.design)
      const mm = m as unknown as Record<string, any>
      const L = mm.lipShape
      out.push(`${style}:${pr.id} zMC ${m.zMouthCorner.toFixed(1)} frontStart ${m.lip.frontStart} lobe ${m.lip.lobe} yCorner ${L?.yCorner.toFixed(1)} yJoin ${L?.yJoin.toFixed(1)} zJoin ${L?.zJoin.toFixed(1)} xJoin ${L?.xJoin.toFixed(1)}`)
      m.lip.params.forEach((q, i) => {
        if (i > 26 && i % 6 !== 0) return
        const h = mm.hull(q.z, q.theta)
        const pt = m.point(q.z, q.theta)
        out.push(`  ${i} z ${q.z.toFixed(1)} th ${(q.theta * 57.3).toFixed(1)} hull (${h.map((v: number) => v.toFixed(1))}) point (${pt.map((v: number) => v.toFixed(1))})`)
      })
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
