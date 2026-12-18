import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('p4', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const n = mm.nosePad
      const pad = mm.nosePad
      mm.nosePad = null
      const depth = (X: number, Y: number) => {
        const up = n.offset + Y * n.H
        const N0 = 60
        const x0 = X * n.W, y0 = n.qy + up * n.cos + N0 * n.sin, z0 = n.qz - up * n.sin + N0 * n.cos
        const t = mm.march((a: number, b: number, c: number) => mm.muz(a, b, c), x0, y0, z0, 0, -n.sin, -n.cos, 200)
        return t === null ? NaN : t - N0
      }
      out.push(`${style}:${pr.id} H ${n.H.toFixed(1)} W ${n.W.toFixed(1)} T ${n.T.toFixed(1)} tilt ${((Math.atan2(n.sin, n.cos) * 180) / Math.PI).toFixed(1)} offset ${n.offset.toFixed(1)} rTip ${mm.rTip.toFixed(1)} seatR ${mm.seat ? (mm.rTip - mm.seat.cut).toFixed(1) : '-'} lean ${mm.lean.toFixed(2)} yLean-yStop ${(mm.yLean - mm.yStop).toFixed(1)}`)
      for (const X of [0, 0.5, 0.9]) {
        const row: string[] = []
        for (let Y = -1.4; Y <= 1.41; Y += 0.2) row.push(depth(X, Y).toFixed(1).padStart(5))
        out.push(`  X=${X}  depth(mm) at Y=-1.4..1.4 step .2: ${row.join(' ')}`)
      }
      mm.nosePad = pad
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
