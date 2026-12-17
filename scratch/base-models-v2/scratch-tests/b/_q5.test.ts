/** Scratch probe: nose seat numbers per base. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('q5', () => {
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const d = structuredClone(pr.design)
      if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
      const model = designHead(d) as any
      const n = model.nosePad
      const p = d.params
      const seat = model.seat
      lines.push(
        `${(style + ':' + pr.id).padEnd(18)} shape ${p.noseShape.toFixed(2)} W ${n.W.toFixed(1)} (ask ${(p.noseWidth / 2).toFixed(1)}) H ${n.H.toFixed(1)} (ask ${(p.noseHeight / 2).toFixed(1)}) T ${n.T.toFixed(1)} tilt ${((Math.atan2(n.sin, n.cos) * 180) / Math.PI).toFixed(1)} fold Y ${(-n.offset / n.H).toFixed(2)} rim ${n.rim.toFixed(2)} thin ${n.thin.toFixed(2)} rTip ${model.rTip.toFixed(1)} seatcut ${seat ? seat.cut.toFixed(1) : '-'} shelf ${model.shelf.toFixed(2)} boss ${(model.zTipF - model.zTip0).toFixed(1)} lean ${model.lean.toFixed(2)} lead ${(model.zNose - model.zFront).toFixed(1)}`,
      )
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
