/** Scratch probe: the lip line's samples with the surface's facing and the pad height above them. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('q3', () => {
  const who = (process.env.WHO || 'realistic:fox').split(',')
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const key = `${style}:${pr.id}`
      if (!who.includes(key)) continue
      const d = structuredClone(pr.design)
      if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
      const model = designHead(d) as any
      const L = model.lipShape
      lines.push(`== ${key} zFront ${model.zFront.toFixed(1)} frontStart ${model.lip.frontStart} lobe ${model.lip.lobe} n ${model.lip.params.length}  L.zFront ${L?.zFront.toFixed(1)} zCorner ${L?.zCorner.toFixed(1)} zJoin ${L?.zJoin.toFixed(1)}`)
      model.lip.params.forEach((q: any, i: number) => {
        const b = model.hull(q.z, q.theta)
        const n = model.normal(q.z, q.theta)
        // pad height 8 mm above the line (straight up in y on the hull, same z slice approx)
        let best = 0
        for (let k = 1; k <= 20; k++) {
          const loc = model.frontLocate(Math.max(0.01, b[0]), b[1] + k, true)
          const h = model.hull(loc.z, Math.abs(loc.theta))
          const disp = model.lipDisp(h)
          if (disp > best) best = disp
        }
        if (i % 3 === 0 || i >= model.lip.frontStart) lines.push(`${String(i).padStart(2)} x ${b[0].toFixed(1).padStart(5)} y ${b[1].toFixed(1).padStart(6)} z ${b[2].toFixed(1).padStart(6)} nz ${n[2].toFixed(2)} nx ${n[0].toFixed(2)}  padMax ${best.toFixed(2)}`)
      })
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
