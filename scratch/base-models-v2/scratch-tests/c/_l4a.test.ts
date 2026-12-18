import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { headRowV } from '../src/render/headGeometry'
import { designHead } from '../src/model/designHead'

it('l4a', () => {
  const out: string[] = []
  const [style, key] = (process.env.WHO ?? 'realistic:otter').split(':')
  const list: any[] = (loadStyledPresets as any)(style)
  const pr = list.find((q: any) => q.id === key)
  const design = pr.design ?? pr
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const model: any = designHead({ ...design, params: { ...design.params, ...extra } })
  const nu = 200, nv = 170
  const f = (v: number) => v.toFixed(2)
  const [j0, j1] = (process.env.JS ?? '38,40').split(',').map(Number)
  const [i0, i1] = (process.env.IS ?? '137,146').split(',').map(Number)
  out.push(`zFront ${f(model.zFront)} zTip0 ${f(model.zTip0)} rTip ${f(model.rTip)} rake ${f(model.rake)} yRake ${f(model.yRake)} ycTip ${f(model.ycTip)} hm0 ${f(model.hm0)} wm0 ${f(model.wm0)} taper ${f(model.taper)} box ${f(model.muzBox)}`)
  out.push(`bumps ${JSON.stringify(model.bumps.slice(0, 1), (k, v) => typeof v === 'number' ? +v.toFixed(1) : v)}`)
  for (let j = j0; j <= j1; j++) {
    const z = model.zOfV((headRowV as any)(j, nv))
    out.push(`row j=${j} z=${f(z)}`)
    for (let i = i0; i <= i1; i++) {
      const th = -Math.PI + (2 * Math.PI * i) / nu
      const h = model.hull(z, th), q = model.point(z, th)
      const n = model.normal(z, th)
      const bump = model.bumpAt(h[0], h[1], h[2]), lip = model.lipDisp(h)
      const d = [q[0] - h[0], q[1] - h[1], q[2] - h[2]]
      const dl = Math.hypot(d[0], d[1], d[2]) || 1
      out.push(`  i=${i} hull=${h.map(f)} n=${n.map(f)} bump=${f(bump)} lip=${f(lip)} dispDir=${d.map((c) => f(c / dl))} point=${q.map(f)}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/l4a.txt', out.join('\n'))
})
