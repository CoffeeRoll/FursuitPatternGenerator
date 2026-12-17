import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'

it('dbg3', () => {
  const out: string[] = []
  for (const style of ['realistic', 'toony'] as const) {
    out.push(`-- ${style}: id ml mw mh taper tipRound slope | nW nH nP nS | phil lipC lipW puff chinRec | hTop hBot hwTip rTip`)
    for (const pr of loadStyledPresets(style)) {
      const p = pr.design.params
      const hm0 = p.muzzleHeight / 2
      const wm0 = p.muzzleWidth / 2
      const hTop = hm0 * (1 + (p.muzzleTaper - 1) * 0.45)
      const hBot = hm0 * p.muzzleTaper
      const tipHalf = Math.min(wm0, hm0) * p.muzzleTaper
      const rTip = Math.min(Math.max(6 + (0.95 * tipHalf - 6) * p.muzzleTipRound, 3), Math.max(3, 0.8 * p.muzzleLength + 6))
      out.push(`${pr.id.padEnd(8)} ${p.muzzleLength} ${p.muzzleWidth} ${p.muzzleHeight} ${p.muzzleTaper} ${p.muzzleTipRound} ${p.muzzleSlope} | ${p.noseWidth} ${p.noseHeight} ${p.noseProtrusion} ${(+p.noseShape).toFixed(2)} | ${p.philtrumLength} ${p.lipCurve} ${p.lipWidth} ${p.lipPuff} ${p.chinRecede} | ${hTop.toFixed(1)} ${hBot.toFixed(1)} ${(wm0 * p.muzzleTaper).toFixed(1)} ${rTip.toFixed(1)} | jawDrop ${p.jawDrop} whisk ${p.whiskerPads} mcOff ${p.mouthCornerOffset}`)
    }
  }
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/presets.txt', out.join('\n'))
})
