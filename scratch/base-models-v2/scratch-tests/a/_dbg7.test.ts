import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg7', () => {
  const out: string[] = []
  const [style, id] = (process.env.WHO || 'realistic:rabbit').split(':')
  const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
  const d = structuredClone(pr.design)
  if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
  const m = designHead(d) as any
  const nv = 170
  const rows = (process.env.ROWS || '9,10,11,12,13').split(',').map(Number)
  const cols = (process.env.COLS || '154,155,156,157,158,159,160').split(',').map(Number)
  const L = m.lipShape
  out.push(`zFront ${m.zFront.toFixed(3)} lip: amp ${L?.amp.toFixed(2)} zPadA ${L?.zPadA.toFixed(1)} zPadB ${L?.zPadB.toFixed(1)} zFade ${L?.zFade.toFixed(1)} zCorner ${L?.zCorner.toFixed(1)} zEnd ${L?.zEnd.toFixed(1)} rSide ${L?.rSide.toFixed(1)} rFront ${L?.rFront.toFixed(1)} yJoin ${L?.yJoin.toFixed(1)} yCorner ${L?.yCorner.toFixed(1)} sLobe ${L?.sLobe.toFixed(1)} sJoin ${L?.sJoin.toFixed(1)} xPhil ${L?.xPhil.toFixed(1)} tuck ${L?.tuck.toFixed(2)}`)
  for (const j of rows) {
    const z = m.zOfV(j / nv)
    for (const i of cols) {
      const th = -Math.PI + (2 * Math.PI * i) / 200
      const h = m.hull(z, th)
      const n = m.hullNormal(z, th, h)
      const p = m.point(z, th)
      const lev = L ? m.lipLevel(L, Math.abs(h[0]), h[1], h[2]) : NaN
      const g = m.gradient((a: number, b: number, c: number) => m.sculpt(a, b, c), h)
      out.push(`row ${j} z ${z.toFixed(3)} col ${i} th ${(th * 180 / Math.PI).toFixed(1)} hull ${h.map((v: number) => v.toFixed(2)).join(',')} n ${n.map((v: number) => v.toFixed(3)).join(',')} trueN ${g.map((v: number) => v.toFixed(3)).join(',')} sculpt ${m.sculpt(h[0], h[1], h[2]).toFixed(4)} lev ${lev.toFixed(2)} disp ${m.lipDisp(h).toFixed(3)} pt ${p.map((v: number) => v.toFixed(2)).join(',')}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg7.txt', out.join('\n'))
})
