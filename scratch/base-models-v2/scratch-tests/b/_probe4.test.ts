import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { sanitizeParams } from '../src/model/params'

// Rings of the hull just behind the pole. WHO=realistic:rabbit OUT=...
it('probe4', () => {
  const out: string[] = []
  const w = process.env.WHO ?? 'realistic:rabbit'
  const extra = JSON.parse(process.env.PARAMS ?? '{}')
  const [style, id] = w.split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((q) => q.id === id)!
  const m = new HeadModel(sanitizeParams({ ...pr.design.params, ...extra })) as unknown as Record<string, any>
  const f = (v: number) => v.toFixed(1)
  out.push(`zFront ${m.zFront.toFixed(2)} lean ${m.lean.toFixed(2)} yLean ${f(m.yLean)} yStop ${f(m.yStop)}`)
  for (const d of [0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0, 1.3, 1.7, 2.2, 3, 4]) {
    const z = m.zFront - d
    const g = m.guides(m.wOfZ(z))
    const row: string[] = []
    for (let k = 0; k <= 12; k++) {
      const th = (Math.PI * k) / 12
      const q = m.hull(z, th)
      // true surface along the same ray, by bisection on the field
      row.push(`(${f(q[0])},${f(q[1])})`)
    }
    out.push(`d ${d}: cy ${f(g.cy)} gw ${f(g.gw)} gh ${f(g.gh)} | ${row.join(' ')}`)
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
