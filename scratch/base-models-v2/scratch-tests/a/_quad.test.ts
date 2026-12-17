/** Mesh neighbourhood of a (row, col): hull points, normals, displacement, final points. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('quad', () => {
  const out: string[] = []
  const [style, id] = (process.env.WHO || 'toony:cat').split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((p) => p.id === id)!
  const design = structuredClone(pr.design)
  Object.assign(design.params, process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {})
  const model = designHead(design)
  const M = model as unknown as Record<string, any>
  const f = (v: number) => v.toFixed(2)
  const vs = model.meshRows(170)
  const [row, col] = (process.env.AT || '57,46').split(',').map(Number)
  const span = Number(process.env.SPAN || 2)
  for (let j = row - span; j <= row + span + 1; j++) {
    for (let i = col - span; i <= col + span + 1; i++) {
      const z = model.zOfV(vs[j])
      const th = -Math.PI + (2 * Math.PI * i) / 200
      const h = M.hull(z, th)
      const n = M.hullNormal(z, th, h)
      const p = model.point(z, th)
      const k = M.hollow ? M.hollow(z, th, h, n) : NaN
      out.push(`row ${j} col ${i} th ${f((th * 180) / Math.PI)} z ${f(z)} hull ${h.map(f).join(',')} n ${n.map(f).join(',')} bump ${f(M.bumpAt(h[0], h[1], h[2]))} lip ${f(M.lipDisp(h))} hollow ${k.toFixed(3)} pt ${p.map(f).join(',')}`)
    }
    out.push('')
  }
  writeFileSync(process.env.OUT || '/tmp/quad.txt', out.join('\n') + '\n')
})
