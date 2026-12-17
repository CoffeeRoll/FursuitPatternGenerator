import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// How much of the asked nose each base's snout carries.
it('p7', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const params = { ...pr.design.params, ...extra }
      const m = designHead({ ...pr.design, params })
      const mm = m as unknown as Record<string, any>
      const n = mm.nosePad
      out.push(`${(style + ':' + pr.id).padEnd(18)} asked ${params.noseWidth.toFixed(0)} x ${params.noseHeight.toFixed(0)} prot ${params.noseProtrusion.toFixed(0)} shape ${params.noseShape.toFixed(2)}  built ${(2 * n.W).toFixed(1)} x ${(2 * n.H).toFixed(1)} T ${n.T.toFixed(1)}  carried W ${(n.W / (params.noseWidth / 2)).toFixed(2)} H ${(n.H / (params.noseHeight / 2)).toFixed(2)} shelf ${mm.shelf.toFixed(2)} lead ${(mm.zNose - m.zFront).toFixed(1)} zCap-zFront ${(mm.zCap - m.zFront).toFixed(1)} slope ${params.muzzleSlope} tipRound ${params.muzzleTipRound}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
