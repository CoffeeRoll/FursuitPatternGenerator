import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('probe', () => {
  const out: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const m = designHead(pr.design) as unknown as Record<string, number> & { p: Record<string, number> }
      const p = m.p
      const hhT = m.hm0 * (0.55 + 0.45 * m.taper)
      out.push(
        `${style}:${pr.id}`.padEnd(18) +
          ` muzLen ${m.muzLen.toFixed(0).padStart(4)} wm0 ${m.wm0.toFixed(0)} hm0 ${m.hm0.toFixed(0)} taper ${m.taper.toFixed(2)} tipHW ${(m.wm0 * m.taper).toFixed(0)} hhT ${hhT.toFixed(0)} rTip ${m.rTip.toFixed(1)} round ${p.muzzleTipRound} box ${p.muzzleBoxiness.toFixed(2)} slope ${p.muzzleSlope}` +
          ` | ycTip ${m.ycTip.toFixed(0)} yTop ${(m.ycTip + hhT).toFixed(0)} noseY ${m.noseY.toFixed(0)} yRec ${m.yRecede.toFixed(0)} hhChin ${m.hhChin.toFixed(0)} rc ${m.recede.toFixed(2)}` +
          ` | nose ${p.noseWidth.toFixed(0)}x${p.noseHeight.toFixed(0)} pr ${p.noseProtrusion} sh ${p.noseShape.toFixed(2)} | phil ${p.philtrumLength} curve ${p.lipCurve} lw ${p.lipWidth} puff ${p.lipPuff} | zTip0 ${m.zTip0.toFixed(0)} zFront ${m.zFront.toFixed(1)}`,
      )
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
