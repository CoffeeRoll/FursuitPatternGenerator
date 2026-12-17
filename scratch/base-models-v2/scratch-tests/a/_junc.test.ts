/** What the surface is made of at given points (which volumes are near). */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('junc', () => {
  const out: string[] = []
  const [style, id] = (process.env.WHO || 'toony:cat').split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((p) => p.id === id)!
  const design = structuredClone(pr.design)
  Object.assign(design.params, process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {})
  const model = designHead(design)
  const M = model as unknown as Record<string, any>
  const f = (v: number) => v.toFixed(2)
  out.push(`zFace ${f(M.zFace)} zTip0 ${f(M.zTip0)} zFront ${f(model.zFront)} muzLen ${f(M.muzLen)} wm0 ${f(M.wm0)} hm0 ${f(M.hm0)} taper ${f(M.taper)} A ${f(M.A)} B ${f(M.B)} C ${f(M.C)} kStop ${f(M.kStop)} kCheek ${f(M.kCheek)} zMouthCorner ${f(M.zMouthCorner)}`)
  out.push(`cheek ${JSON.stringify(M.cheek, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))} tuft ${JSON.stringify(M.tuft, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v))}`)
  out.push(`bumps ${JSON.stringify(M.bumps.map((b: any) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(1) : v]))))}`)
  const th = (Number(process.env.THETA || -97.2) * Math.PI) / 180
  const vs = model.meshRows(170)
  const [r0, r1] = (process.env.ROWS || '40,66').split(',').map(Number)
  for (let j = r0; j <= r1; j += 2) {
    const z = model.zOfV(vs[j])
    const h = M.hull(z, th)
    const c = M.cheek
    const e = c ? (() => { const qx = (Math.abs(h[0]) - c.cx) / c.rx, qy = (h[1] - c.cy) / c.ry, qz = (h[2] - c.cz) / c.rz; return Math.sqrt(qx * qx + qy * qy + qz * qz) })() : NaN
    out.push(`row ${j} z ${f(z)} hull ${h.map(f).join(',')} cran ${f(M.cran(h[0], h[1], h[2]))} muz ${f(M.muz(h[0], h[1], h[2]))} cheekRadius(1=on) ${f(e)} stopBlend ${f(M.stopBlend(z))} sculpt ${f(M.sculpt(h[0], h[1], h[2]))}`)
  }
  writeFileSync(process.env.OUT || '/tmp/junc.txt', out.join('\n') + '\n')
})
