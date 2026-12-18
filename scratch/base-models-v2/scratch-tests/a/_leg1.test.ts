// Debug probe (never committed): dumps the lip line of one design.
//   OUT=/abs/file.txt WHO=toony:cat PARAMS='{"muzzleLength":0}' npx vitest run tests/_leg1.test.ts
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('lip dump', () => {
  const OUT = process.env.OUT!
  const lines: string[] = []
  for (const w of (process.env.WHO || 'toony:cat').split(',')) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, JSON.parse(process.env.PARAMS || '{}'))
    const model = designHead(design)
    const fs = model.lip.frontStart
    const m = model as unknown as Record<string, number>
    lines.push(`${w} ${process.env.PARAMS || ''} frontStart=${fs} n=${model.lip.params.length} zFront=${(m.zFront ?? NaN).toFixed(2)} zMouthCorner=${(m.zMouthCorner ?? NaN).toFixed(2)} C=${(m.C ?? NaN).toFixed(1)} ycm=${(m.ycm ?? NaN).toFixed(1)} hm0=${(m.hm0 ?? NaN).toFixed(1)}`)
    const pts = model.lip.params.map((q) => model.point(q.z, q.theta))
    const hul = model.lip.params.map((q) => model.hull(q.z, q.theta))
    const a2 = pts.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
    const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    const crossAt = new Set<number>()
    for (let i = 0; i + 1 < a2.length; i++)
      for (let j = i + 2; j + 1 < a2.length; j++) {
        if (i < fs !== j < fs || i + 1 < fs !== j + 1 < fs) continue
        const o1 = o(a2[i], a2[i + 1], a2[j]), o2 = o(a2[i], a2[i + 1], a2[j + 1]), o3 = o(a2[j], a2[j + 1], a2[i]), o4 = o(a2[j], a2[j + 1], a2[i + 1])
        if (o1 * o2 < -1e-9 && o3 * o4 < -1e-9) {
          crossAt.add(i)
          crossAt.add(j)
        }
      }
    model.lip.params.forEach((q, i) => {
      const p = pts[i], h = hul[i]
      lines.push(`${String(i).padStart(2)} z=${q.z.toFixed(2).padStart(7)} th=${((q.theta * 180) / Math.PI).toFixed(1).padStart(6)}  pt=(${p[0].toFixed(1)}, ${p[1].toFixed(1)}, ${p[2].toFixed(1)})  hull=(${h[0].toFixed(1)}, ${h[1].toFixed(1)}, ${h[2].toFixed(1)})${crossAt.has(i) ? '  <-- CROSS' : ''}${i === fs ? '  [frontStart]' : ''}`)
    })
  }
  writeFileSync(OUT, lines.join('\n') + '\n')
})
