/** Centre-line profile of the snout tip: hull and final surface, with nose frame and outline ends. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('prof', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, over)
    const model = designHead(design)
    const M = model as unknown as Record<string, any>
    const N = M.nose
    out.push(`== ${w} ${JSON.stringify(over)}`)
    out.push(`dbgNose ${JSON.stringify(M.dbgNose, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}`)
    out.push(`nose ${JSON.stringify(N, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))}`)
    out.push(`apexY ${M.apexY.toFixed(1)} apexZ ${M.apexZ.toFixed(1)} zTip0 ${M.zTip0.toFixed(1)} ycTip ${M.ycTip.toFixed(1)} rTip ${M.rTip.toFixed(1)} topR ${M.topR.toFixed(1)} topK ${M.topK.toFixed(2)} topX0 ${M.topX0.toFixed(1)} topX1 ${M.topX1.toFixed(1)} topY0 ${M.topY0.toFixed(1)} topY1 ${M.topY1.toFixed(1)} yRecede ${M.yRecede.toFixed(1)} hhChin ${M.hhChin.toFixed(1)} chinSlope ${M.chinSlope.toFixed(2)} zFront ${model.zFront.toFixed(2)} zNoseFront ${M.zNoseFront.toFixed(2)}`)
    const o = model.noseOutline
    const pt = (q: { z: number; theta: number }) => model.point(q.z, q.theta).map((c: number) => c.toFixed(1)).join(',')
    out.push(`outline top ${pt(o[0])} bottom ${pt(o[o.length - 1])} widest ${pt(o.reduce((b, q) => (model.point(q.z, q.theta)[0] > model.point(b.z, b.theta)[0] ? q : b), o[0]))}`)
    const row = (th: number, label: string) => {
      const s: string[] = []
      for (const dz of [0.01, 0.1, 0.3, 0.6, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30]) {
        const z = model.zFront - dz
        const h = M.hull(z, th)
        const p = model.point(z, th)
        s.push(`dz${dz}: hull y${h[1].toFixed(1)} | pt y${p[1].toFixed(1)} z${p[2].toFixed(1)} lift${M.noseLift(h[0], h[1], h[2]).toFixed(1)} lip${M.lipDisp(h).toFixed(2)}`)
      }
      out.push(`${label}\n  ${s.join('\n  ')}`)
    }
    row(0, 'top centre line (theta 0)')
    row(Math.PI, 'bottom centre line (theta PI)')
  }
  writeFileSync(process.env.OUT || '/tmp/prof.txt', out.join('\n') + '\n')
})
