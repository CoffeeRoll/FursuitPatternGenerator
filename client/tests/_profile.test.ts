import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { buildPattern } from '../src/pattern/buildPattern'
import { styledPreset } from '../src/model/baseStyle'
const ONLY = process.env.ONLY?.split(',')
const PAT = !!process.env.PAT
it('profile', () => {
  const out: string[] = []
  for (const { id, design: d0, variants: v0 } of loadPresets()) {
    const design = process.env.TOONY ? styledPreset(d0, 'toony', v0) : d0
    if (ONLY && !ONLY.includes(id)) continue
    for (const [k, v] of Object.entries(JSON.parse(process.env.OVR ?? '{}'))) (design.params as any)[k] = v
    const m = new HeadModel(design.params)
    const bins = new Map<number, number>()
    for (let j = 0; j <= 300; j++) {
      const z = m.zBack + (m.zFront - m.zBack) * j / 300
      for (let i = 0; i <= 180; i++) {
        const p = m.point(z, (Math.PI * i) / 180)
        const b = Math.round(p[1] / 20) * 20
        bins.set(b, Math.max(bins.get(b) ?? 0, p[0]))
      }
    }
    const keys = [...bins.keys()].sort((a, b) => b - a)
    const fit = computeFit(m, buildRegions(m, design))
    let pat = ''
    if (PAT) {
      const pieces = buildPattern(design).pieces
      const worst = pieces.reduce((a, p) => (p.stats.maxStretch > a.stats.maxStretch ? p : a))
      pat = ` worst stretch ${(worst.stats.maxStretch * 100).toFixed(1)}% (${worst.name})`
    }
    out.push(`${id.padEnd(8)} fit ${fit.status} min ${fit.minClearance.toFixed(1)} at ${fit.tightest}${pat}`)
    out.push('   ' + keys.map((k) => `${k}:${Math.round(2 * bins.get(k)!)}`).join(' '))
  }
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/profile.txt', out.join('\n'))
}, 600000)
