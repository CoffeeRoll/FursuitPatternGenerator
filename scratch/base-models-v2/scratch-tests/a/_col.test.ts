/** One mesh column: hull and final points row by row. WHO=toony:cat THETA=-82.8 ROWS=44,60 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('col', () => {
  const out: string[] = []
  const [style, id] = (process.env.WHO || 'toony:cat').split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((p) => p.id === id)!
  const design = structuredClone(pr.design)
  Object.assign(design.params, process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {})
  const model = designHead(design)
  const M = model as unknown as Record<string, any>
  const th = (Number(process.env.THETA || -82.8) * Math.PI) / 180
  const [r0, r1] = (process.env.ROWS || '44,60').split(',').map(Number)
  const vs = model.meshRows(170)
  let prev: number[] | null = null
  for (let j = r0; j <= r1; j++) {
    const z = model.zOfV(vs[j])
    const h = M.hull(z, th)
    const n = M.hullNormal(z, th, h)
    const p = model.point(z, th)
    const step = prev ? Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) : 0
    out.push(`row ${j} v ${vs[j].toFixed(4)} z ${z.toFixed(2)} hull ${h.map((c: number) => c.toFixed(2)).join(',')} n ${n.map((c: number) => c.toFixed(2)).join(',')} bump ${M.bumpAt(h[0], h[1], h[2]).toFixed(2)} lip ${M.lipDisp(h).toFixed(2)} pt ${p.map((c: number) => c.toFixed(2)).join(',')} step ${step.toFixed(2)}`)
    prev = p
  }
  writeFileSync(process.env.OUT || '/tmp/col.txt', out.join('\n') + '\n')
})
