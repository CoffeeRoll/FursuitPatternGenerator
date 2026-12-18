import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { buildPattern } from '../src/pattern/buildPattern'
import { designHead } from '../src/model/designHead'
import { noseGauge2 } from '../src/model/headModel'
import { loadStyledPresets } from './presetLoader'

// Throwaway: the muzzle foam pieces under several ways of taking the foam's surface under the nose, with where each stretched piece is worst.
it('foam variants', () => {
  const who = (process.env.WHO ?? 'realistic:wolf,realistic:raccoon').split(',')
  const vars = (process.env.VARS ?? 'old,new,tight').split(',')
  const quals = (process.env.QUALS ?? 'normal').split(',') as ('draft' | 'normal' | 'fine')[]
  const splits = (process.env.SPLITS ?? '0,0.12').split(',').map(Number)
  const lines: string[] = []
  const g = globalThis as any
  for (const w of who) {
    const [style, id] = w.split(':')
    const preset = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const model = designHead(structuredClone(preset.design)) as any
    const n = model.nose
    for (const quality of quals) for (const autoSplit of splits) for (const v of vars) {
      g.__foamVar = v
      g.__foamDbg = []
      const result = buildPattern(structuredClone(preset.design), { seamAllowance: 6.35, quality, autoSplit })
      const foam = result.pieces.filter((p) => p.group === 'foam')
      const muz = foam.filter((p) => p.name.startsWith('Muzzle')).map((p) => `${p.name} ${p.stats.maxStretch.toFixed(3)}`).join(' | ')
      const warn = result.warnings.filter((x) => x.includes('(foam)')).length
      lines.push(`${style} ${id} ${quality} split ${autoSplit} ${v.padEnd(6)}: worst ${Math.max(...foam.map((p) => p.stats.maxStretch)).toFixed(3)} warn ${warn} | ${muz}`)
      if (autoSplit === 0) {
        for (const [depth, st, area, hu, hv] of g.__foamDbg as number[][]) {
          if (st < 0.11) continue
          const z = model.zOfV(hv)
          const q = model.point(z, hu)
          const g2 = noseGauge2((Math.abs(q[0]) * n.sa) / n.W, ((q[1] - n.ey) * n.cs - (q[2] - n.ez) * n.sn) / n.H, n.w, n.g, n.kb)
          const dist = Math.hypot(q[0], q[1] - n.ey, q[2] - n.ez)
          if (dist > 120) continue
          lines.push(`      hot st ${st.toFixed(3)} area ${area.toFixed(0)} depth ${depth} u ${hu.toFixed(2)} v ${hv.toFixed(3)} at (${q[0].toFixed(0)}, ${q[1].toFixed(0)}, ${q[2].toFixed(0)}) zFront-z ${(model.zFront - q[2]).toFixed(0)} noseGauge ${Math.sqrt(g2).toFixed(2)} dist ${dist.toFixed(0)} (rb ${n.rb.toFixed(0)})`)
        }
      }
    }
  }
  g.__foamVar = undefined
  g.__foamDbg = undefined
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 1800000)
