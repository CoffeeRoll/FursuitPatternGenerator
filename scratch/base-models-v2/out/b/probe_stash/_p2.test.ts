import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('p2', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const n = mm.nosePad
      const hhTip = mm.hm0 * (1 + (mm.taper - 1) * 0.45)
      const deepC = n.deep - 0.6 * hhTip - 4
      const rim = m.noseRim
      let dMax = -Infinity, iMax = 0, zMin = Infinity
      const N = rim.length - 1
      for (let i = 0; i <= N; i++) {
        const q = mm.hull(rim[i], (Math.PI * i) / N)
        const d = -((q[2] - n.qz) * n.cos + (q[1] - n.qy) * n.sin)
        if (d > dMax) { dMax = d; iMax = i }
        zMin = Math.min(zMin, q[2])
      }
      const q = mm.hull(rim[iMax], (Math.PI * iMax) / N)
      out.push(`${(style + ':' + pr.id).padEnd(18)} H ${n.H.toFixed(1)} W ${n.W.toFixed(1)} deepC ${deepC.toFixed(1)} rimDeepMax ${dMax.toFixed(1)} (at theta ${((180 * iMax) / N).toFixed(0)} x ${q[0].toFixed(1)}) excess/H ${((dMax - deepC) / n.H).toFixed(2)} limitNow ${n.deep.toFixed(1)} shelf ${mm.shelf.toFixed(2)} back ${(m.zFront - zMin).toFixed(1)}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
