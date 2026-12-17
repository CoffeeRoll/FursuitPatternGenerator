import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg14', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    const N = m.nose
    out.push(`== ${w} dbg ${JSON.stringify(m.dbgNose)}`)
    out.push(`nose ${JSON.stringify(N)}`)
    let a1 = 0, b0 = Infinity, b1 = -Infinity
    for (const [a, b] of m.noseRim) { a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b) }
    out.push(`rim a max ${a1.toFixed(2)} b ${b0.toFixed(2)} .. ${b1.toFixed(2)}`)
    m.noseOutline.forEach((q: any, i: number) => {
      const p = m.point(q.z, q.theta)
      out.push(`${i} z ${q.z.toFixed(2)} th ${q.theta.toFixed(3)} pt ${p.map((v: number) => v.toFixed(1)).join(' ')}`)
    })
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg14.txt', out.join('\n'))
})
