import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { buildPattern } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

it('time', () => {
  const lines: string[] = []
  const who = (process.env.WHO ?? 'bear,wolf,generic').split(',')
  for (const { id, design } of loadStyledPresets('toony')) {
    if (!who.some((w) => id.includes(w))) continue
    const t0 = performance.now()
    const model = new HeadModel(design.params)
    const t1 = performance.now()
    const regions = buildRegions(model, design)
    const t2 = performance.now()
    computeFit(model, regions)
    const t3 = performance.now()
    ;(globalThis as any).__pt = []
    const result = buildPattern(design, { seamAllowance: 6.35, quality: 'draft' })
    for (const l of (globalThis as any).__pt) lines.push('   T ' + l)
    const t4 = performance.now()
    lines.push(`${id}: model ${(t1 - t0).toFixed(0)} regions ${(t2 - t1).toFixed(0)} fit ${(t3 - t2).toFixed(0)} pattern ${(t4 - t3).toFixed(0)} pieces ${result.pieces.length} warnings ${result.warnings.length}`)
    for (const w of result.warnings) lines.push('   ' + w)
    for (const p of result.pieces) lines.push(`   ${p.group}/${p.name} mean ${p.stats.meanStretch.toFixed(3)} max ${p.stats.maxStretch.toFixed(3)}`)
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 120000)
