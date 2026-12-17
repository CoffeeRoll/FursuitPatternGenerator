/** Scratch probe: lip curve numbers per base. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('q2', () => {
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const d = structuredClone(pr.design)
      if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
      const model = designHead(d)
      const L = (model as any).lipShape
      const p = d.params
      if (!L) {
        lines.push(`${style}:${pr.id} no lip shape (puff ${p.lipPuff})`)
        continue
      }
      const rise = L.yJoin - L.ySplit + L.drop
      const dx = L.xJoin - L.xLobe
      lines.push(
        `${(style + ':' + pr.id).padEnd(18)} puff ${p.lipPuff.toFixed(2)} curve ${p.lipCurve} phil ${p.philtrumLength} lipW ${p.lipWidth} noseW ${p.noseWidth.toFixed(0)} | D ${L.drop.toFixed(1)} xLobe ${L.xLobe.toFixed(1)} xJoin ${L.xJoin.toFixed(1)} rise ${rise.toFixed(1)} R_bottom ${(dx * dx / (6 * rise)).toFixed(1)} | amp ${L.amp.toFixed(2)} tuck ${L.tuck.toFixed(2)} roll ${L.roll.toFixed(1)} rFront ${L.rFront.toFixed(1)} rSide ${L.rSide.toFixed(1)} fall ${(L.yJoin - L.yCorner).toFixed(1)} zJoin-zC ${(L.zJoin - L.zCorner).toFixed(0)} zF-zC ${(L.zFront - L.zCorner).toFixed(0)}`,
      )
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
