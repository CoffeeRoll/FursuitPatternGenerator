// One line per base: where the lip line's front sits against the mouth corner (a corner lower than the
// front's outer level shows as a down-hook at the ends of the mouth in the front view).
// OUT=/abs/file.txt [PARAMS='{"philtrumLength":12}'] npx vitest run tests/_dbg7.test.ts
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { loadStyledPresets } from './presetLoader'

it('lip line against the mouth corner', () => {
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const lines: string[] = ['base           settle  D   ySplit yJoin yCorner join-corner zJoin-zC xLobe xJoin  philtrum lipCurve']
  for (const style of ['toony', 'realistic'] as const) {
    for (const pr of loadStyledPresets(style)) {
      const params = { ...pr.design.params, ...extra }
      const m = new HeadModel(params) as unknown as { lipShape: Record<string, number> | null; lipSettle: number }
      const L = m.lipShape
      if (!L) continue
      const f = (v: number) => v.toFixed(1).padStart(6)
      lines.push(`${(style + ':' + pr.id).padEnd(17)}${f(m.lipSettle)}${f(L.drop)}${f(L.ySplit)}${f(L.yJoin)}${f(L.yCorner)}   ${f(L.yJoin - L.yCorner)}   ${f(L.zJoin - L.zCorner)}${f(L.xLobe)}${f(L.xJoin)}   ${f(params.philtrumLength)}${f(params.lipCurve)} amp${f(L.amp)} rFront${f(L.rFront)}`)
    }
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
