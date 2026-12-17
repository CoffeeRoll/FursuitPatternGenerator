import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Rim of the nose on every 6th meridian: where it is in the pad's own frame, and the gauge there.
it('p5', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const n = mm.nosePad
      const rim = m.noseRim
      const N = rim.length - 1
      out.push(`${style}:${pr.id} W ${n.W.toFixed(1)} H ${n.H.toFixed(1)} T ${n.T.toFixed(1)} deep ${n.deep.toFixed(1)} fade ${n.fade.toFixed(1)} yLow ${n.yLow.toFixed(1)} zFront ${m.zFront.toFixed(1)} tilt ${((Math.atan2(n.sin, n.cos) * 180) / Math.PI).toFixed(1)}`)
      let xMax = 0
      for (let i = 0; i <= N; i++) {
        const th = (Math.PI * i) / N
        const q = mm.hull(rim[i], th)
        const p = m.point(rim[i], th)
        xMax = Math.max(xMax, Math.abs(p[0]))
        if (i % 6) continue
        const X = q[0] / n.W
        const dy = q[1] - n.qy, dz = q[2] - n.qz
        const Y = (dy * n.cos - dz * n.sin - n.offset) / n.H
        const depth = -(dz * n.cos + dy * n.sin)
        const g = mm.noseGaugeAt(q[0], q[1], q[2], 1.5)
        out.push(`  th ${((180 * i) / N).toFixed(0).padStart(3)} back ${(m.zFront - rim[i]).toFixed(1).padStart(5)} hull x ${q[0].toFixed(1).padStart(6)} y ${q[1].toFixed(1).padStart(6)} z ${q[2].toFixed(1).padStart(6)}  X ${X.toFixed(2).padStart(5)} Y ${Y.toFixed(2).padStart(5)} depth ${depth.toFixed(1).padStart(5)} plan g ${n.plan.gauge(X, Y).toFixed(3)} g ${g.toFixed(3)}  point x ${p[0].toFixed(1)}`)
      }
      out.push(`  max |x| on the rim ${xMax.toFixed(1)}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
