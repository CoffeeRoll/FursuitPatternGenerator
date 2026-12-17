import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('p9', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead(pr.design)
      const mm = m as unknown as Record<string, any>
      const b = mm.bumps.find((q: any) => q.mirror)
      const p = pr.design.params
      out.push(`${(style + ':' + pr.id).padEnd(18)} zFace ${mm.zFace.toFixed(1)} zTip0 ${mm.zTip0.toFixed(1)} muzLen ${mm.muzLen.toFixed(0)} wm0 ${mm.wm0.toFixed(1)} hm0 ${mm.hm0.toFixed(1)} whiskerPads ${p.whiskerPads} lipPuff ${p.lipPuff} cheek ${p.cheekSize}/${p.cheekDefinition} stop ${p.stopDepth ?? '-'} ` + (b ? `pad c ${b.cx.toFixed(1)} ${b.cy.toFixed(1)} ${b.cz.toFixed(1)} r ${b.rx.toFixed(1)} ${b.ry.toFixed(1)} ${b.rz.toFixed(1)} a ${b.a.toFixed(1)} back ${(b.cz - b.rz - mm.zFace).toFixed(1)}` : 'no pad'))
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
