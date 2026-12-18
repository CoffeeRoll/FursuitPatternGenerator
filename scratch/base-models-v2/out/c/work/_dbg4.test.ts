import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// One line per base: where the bare snout's own frontmost point lies relative to the nose, and the
// smallest lean (angle between the surface normal and +z) of the exposed surface near the tip.
it('dbg4', () => {
  const out: string[] = []
  const f = (v: number) => v.toFixed(1)
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const only = process.env.WHO ? process.env.WHO.split(',') : null
  for (const style of ['toony', 'realistic']) {
    const list: any[] = (loadStyledPresets as any)(style)
    for (const pr of list) {
      if (only && !only.includes(`${style}:${pr.id}`)) continue
      const design = pr.design ?? pr
      const model: any = designHead({ ...design, params: { ...design.params, ...extra } })
      const n = model.nose
      const p = model.p
      // bare peak on the centre line
      let best = -1e9, yBest = 0
      for (let k = 0; k <= 120; k++) {
        const y = n.ey - 4 * n.H + (5.5 * n.H * k) / 120
        const z = model.marchZ((x: number, yy: number, zz: number) => model.muz(x, yy, zz), 0, y, model.zTip0 + 60, -1)
        if (z !== null && z > best) { best = z; yBest = y }
      }
      const bPeak = ((yBest - n.ey) * n.cs - (best - n.ez) * n.sn) / n.H
      // smallest lean of the exposed hull near the tip
      let minLean = 90, at = ''
      const nu = 200, nv = 170
      for (let j = 1; j < 30; j++) {
        const z = model.zOfV(j / nv)
        if (z < model.zFront - 14) break
        for (let i = 100; i <= 200; i += 2) {
          const th = -Math.PI + (2 * Math.PI * i) / nu
          if (z > model.noseEdgeZ(th)) continue
          const h = model.hull(z, th)
          const e = 0.05
          const F = (x: number, y: number, zz: number) => model.field(x, y, zz)
          const gx = F(h[0] + e, h[1], h[2]) - F(h[0] - e, h[1], h[2])
          const gy = F(h[0], h[1] + e, h[2]) - F(h[0], h[1] - e, h[2])
          const gz = F(h[0], h[1], h[2] + e) - F(h[0], h[1], h[2] - e)
          const lean = (Math.acos(gz / Math.hypot(gx, gy, gz)) * 180) / Math.PI
          if (lean < minLean) { minLean = lean; at = `${f(h[0])},${f(h[1])},${f(h[2])} j${j} i${i}` }
        }
      }
      out.push(`${style}:${pr.id}`.padEnd(20) + ` rTip ${f(model.rTip)} tipHalfH ${f(model.hm0 * model.taper)} muzLen ${f(model.muzLen)} noseWxH ${p.noseWidth}x${p.noseHeight} prot ${p.noseProtrusion} tilt ${p.noseTilt}->${f(Math.atan2(n.sn, n.cs) * 180 / Math.PI)} rake ${model.rake.toFixed(2)} rec ${model.recede.toFixed(2)} D ${f(n.D)} H ${f(n.H)} ey ${f(n.ey)} yRake ${f(model.yRake)} lead ${f(model.zFront - model.zTip0)} barePeak y ${f(yBest)} z-zTip0 ${f(best - model.zTip0)} b/H ${bPeak.toFixed(2)} | minLean ${f(minLean)} at ${at}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/dbg4.txt', out.join('\n'))
})
