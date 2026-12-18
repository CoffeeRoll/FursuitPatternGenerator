import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Does frontLocate land where it was asked to, and is the table's hull on the field's surface there?
it('probe10', () => {
  const out: string[] = []
  for (const w of (process.env.WHO ?? 'realistic:rabbit').split(',')) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((q) => q.id === id)!
    const m = designHead(structuredClone(pr.design)) as any
    out.push(`== ${w}`)
    for (const [x, y] of [[49.14, -46.6], [49.14, -51.14], [45, -44], [40, -41.5], [30, -38.5], [53, -47]]) {
      const loc = m.frontLocate(x, y)
      const h = m.hull(loc.z, loc.theta)
      const pt = m.point(loc.z, loc.theta)
      out.push(`  ask (${x}, ${y}) -> z ${loc.z.toFixed(2)} th ${loc.theta.toFixed(3)} hull (${h.map((c: number) => c.toFixed(2))}) field@hull ${m.field(h[0], h[1], h[2]).toFixed(3)} field@ask ${m.field(x, y, loc.z).toFixed(3)} point (${pt.map((c: number) => c.toFixed(2))})`)
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
