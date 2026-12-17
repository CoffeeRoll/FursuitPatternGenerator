import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { sanitizeParams } from '../src/model/params'

// Cross-sections of the final surface near the nose: z over x at a few heights. WHO=realistic:rabbit YS=-23.6,-26 OUT=...
it('probe3', () => {
  const out: string[] = []
  const w = process.env.WHO ?? 'realistic:rabbit'
  const extra = JSON.parse(process.env.PARAMS ?? '{}')
  const [style, id] = w.split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((q) => q.id === id)!
  const m = new HeadModel(sanitizeParams({ ...pr.design.params, ...extra })) as unknown as Record<string, any>
  const f = (v: number) => v.toFixed(2)
  for (const ys of (process.env.YS ?? '-23.6').split(',')) {
    const y = +ys
    out.push(`y = ${y}`)
    for (let x = 0; x <= +(process.env.XMAX ?? 9); x += 0.5) {
      const q = m.frontLocate(Math.max(0.01, x), y)
      const h = m.hull(q.z, q.theta)
      const pt = m.point(q.z, q.theta)
      const g = m.noseGaugeAt(pt[0], pt[1], pt[2], 1.5)
      out.push(`  x ${f(x)}: hull (${h.map(f)}) final (${pt.map(f)}) gauge ${f(g)} inner ${f(m.padIn)} padY ${f(m.padY)} lift ${f(m.noseLift(h[0], h[1], h[2], false))} core ${f(m.noseLift(h[0], h[1], h[2], true))}`)
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
