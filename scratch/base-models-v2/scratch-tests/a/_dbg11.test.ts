import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// The lip line: params and points.
it('dbg11', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:wolf').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    out.push(`== ${w} zFront ${m.zFront.toFixed(1)} zMC ${m.zMouthCorner.toFixed(1)} zStop ${m.zStop.toFixed(1)} zFace ${m.zFace.toFixed(1)} frontStart ${m.lip.frontStart} lobe ${m.lip.lobe} lipShape ${m.lipShape ? JSON.stringify({ yCorner: m.lipShape.yCorner, yJoin: m.lipShape.yJoin, zEnd: m.lipShape.zEnd, amp: m.lipShape.amp }) : 'none'}`)
    m.lip.params.forEach((q: any, i: number) => {
      const pt = m.point(q.z, q.theta)
      out.push(`${i} z ${q.z.toFixed(2)} th ${q.theta.toFixed(3)}  pt ${pt.map((v: number) => v.toFixed(1)).join(' ')}`)
    })
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg11.txt', out.join('\n'))
})
