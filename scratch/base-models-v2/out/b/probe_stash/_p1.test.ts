import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('p1', () => {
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
      const wTip = mm.wm0 * mm.taper
      const fall = 1 - Math.sqrt(1 - Math.min(0.96, n.W / wTip) ** 2)
      const F = (hhTip * (1 - 0.6 * mm.muzBox) * n.cos) / n.H
      out.push(`${(style + ':' + pr.id).padEnd(18)} W ${n.W.toFixed(1)} H ${n.H.toFixed(1)} T ${n.T.toFixed(1)} wTip ${wTip.toFixed(1)} hhTip ${hhTip.toFixed(1)} rTip ${mm.rTip.toFixed(1)} seat ${mm.seat ? (mm.rTip - mm.seat.cut).toFixed(1) : '-'} W/wTip ${(n.W / wTip).toFixed(2)} fall ${fall.toFixed(2)} F*fall ${(F * fall).toFixed(2)} shape ${m.p.noseShape.toFixed(2)} tilt ${((Math.atan2(n.sin, n.cos) * 180) / Math.PI).toFixed(0)} boss ${(mm.zTipF - mm.zTip0).toFixed(1)} muzLen ${mm.muzLen.toFixed(0)} lead ${(m.zNose - m.zFront).toFixed(1)}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
