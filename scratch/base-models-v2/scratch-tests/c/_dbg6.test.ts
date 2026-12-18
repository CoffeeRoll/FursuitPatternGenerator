import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// One line per base: the nose solid (W, H, D, pad cap, tilt) and how far the bare snout has fallen
// away at the nose's rim (fall / W: above about 0.5 the nose wraps round the sides of the tip).
it('dbg6', () => {
  const out: string[] = []
  const f = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : 'inf')
  const sets: Record<string, number>[] = process.env.PARAMSETS ? JSON.parse(process.env.PARAMSETS) : [{}]
  const only = process.env.WHO ? process.env.WHO.split(',') : null
  for (const extra of sets) {
    out.push('# ' + JSON.stringify(extra))
    for (const style of ['toony', 'realistic']) {
      const list: any[] = (loadStyledPresets as any)(style)
      for (const pr of list) {
        if (only && !only.includes(`${style}:${pr.id}`)) continue
        const design = pr.design ?? pr
        const model: any = designHead({ ...design, params: { ...design.params, ...extra } })
        const n = model.nose
        const p = model.p
        const far = 300
        const fall = (a: number, b: number) => {
          const t = model.march((x: number, y: number, z: number) => model.muz(x, y, z), a, n.ey + b * n.cs + far * n.sn, n.ez - b * n.sn + far * n.cs, 0, -n.sn, -n.cs, 2 * far)
          return t === null ? Infinity : t - far
        }
        const bw = 0.35 * n.w * n.H
        out.push(
          `${style}:${pr.id}`.padEnd(18) +
            ` W ${f(n.W)} H ${f(n.H)} D ${f(n.D)} cap ${f(n.cap)} tilt ${f((Math.atan2(n.sn, n.cs) * 180) / Math.PI)} (max ${f((model.tiltMax * 180) / Math.PI)}) rTip ${f(model.rTip)}` +
            ` qW ${(n.q * n.W).toFixed(2)} fall/W@W ${(fall(n.W, bw) / n.W).toFixed(2)} @0.8W ${(fall(0.8 * n.W, bw) / (0.8 * n.W)).toFixed(2)} mid ${f(fall(0, 0))} top ${f(fall(0, n.H))} bot ${f(fall(0, -n.H))}` +
            ` slope ${p.muzzleSlope} taper ${p.muzzleTaper} mw ${p.muzzleWidth} mh ${p.muzzleHeight}`,
        )
      }
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
})
