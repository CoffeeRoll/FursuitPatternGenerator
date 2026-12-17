import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('p3', () => {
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
      let yw = 0, xw = 0
      for (const q of n.plan.outline) if (q[0] > xw) { xw = q[0]; yw = q[1] }
      mm.nosePad = null
      const depth = (X: number, Y: number) => {
        const up = n.offset + Y * n.H
        const N0 = 60
        const x0 = X * n.W, y0 = n.qy + up * n.cos + N0 * n.sin, z0 = n.qz - up * n.sin + N0 * n.cos
        const t = mm.march((a: number, b: number, c: number) => mm.muz(a, b, c), x0, y0, z0, 0, -n.sin, -n.cos, 200)
        return t === null ? NaN : t - N0
      }
      const d0 = depth(0, yw), d1 = depth(0.92, yw), dt = depth(0, 1), db = depth(0, -1), d2 = depth(0.6, yw)
      mm.nosePad = pad
      out.push(`${(style + ':' + pr.id).padEnd(18)} H ${n.H.toFixed(1)} W ${n.W.toFixed(1)} yWide ${yw.toFixed(2)} depth centre ${d0.toFixed(1)} corner ${d1.toFixed(1)} droop/H ${((d1 - d0) / n.H).toFixed(2)} at0.6 ${((d2 - d0) / n.H).toFixed(2)} top ${dt.toFixed(1)} tip ${db.toFixed(1)} shelf ${mm.shelf.toFixed(2)}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
