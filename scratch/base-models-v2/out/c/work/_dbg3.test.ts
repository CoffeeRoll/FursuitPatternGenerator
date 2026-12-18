import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { headRowV } from "../src/render/headGeometry"
import { designHead } from '../src/model/designHead'

it('dbg3', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'realistic:rabbit').split(',')
  const [j0, j1] = (process.env.JS ?? '3,9').split(',').map(Number)
  const [i0, i1] = (process.env.IS ?? '160,170').split(',').map(Number)
  for (const w of who) {
    const [style, key] = w.split(':')
    const list: any[] = (loadStyledPresets as any)(style)
    const pr = list.find((q: any) => q.id === key)
    const design = pr.design ?? pr
    const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
    const model: any = designHead({ ...design, params: { ...design.params, ...extra } })
    const nu = 200, nv = 170
    const f = (v: number) => v.toFixed(2)
    out.push(`${w} zFront ${f(model.zFront)} zTip0 ${f(model.zTip0)} nose ${JSON.stringify(model.nose, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)}`)
    out.push(`lipShape ${JSON.stringify(model.lipShape, (k, v) => typeof v === 'number' ? +v.toFixed(2) : (Array.isArray(v) && v.length > 8 ? undefined : v))}`)
    for (let j = j0; j <= j1; j++) {
      const z = model.zOfV((headRowV as any)(j, nv))
      out.push(`row j=${j} z=${f(z)} noseEdge(th)`)
      for (let i = i0; i <= i1; i++) {
        const th = -Math.PI + (2 * Math.PI * i) / nu
        const h = model.hull(z, th), q = model.point(z, th)
        const bump = model.bumpAt(h[0], h[1], h[2]), lip = model.lipDisp(h)
        const nf = model.noseField(h[0], h[1], h[2]), br = model.bare(h[0], h[1], h[2])
        out.push(`  i=${i} th=${f(th)} hull=${h.map(f)} r=${f(Math.hypot(h[0], h[1] - model.centerY?.(z) || 0))} point=${q.map(f)} bump=${f(bump)} lip=${f(lip)} nose-bare=${f(nf - br)} edgeZ=${f(model.noseEdgeZ(th))}`)
      }
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/dbg3.txt', out.join('\n'))
})
