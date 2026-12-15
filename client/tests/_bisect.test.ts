import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadPresets } from './presetLoader'
import { buildPattern } from '../src/pattern/buildPattern'
import { toonify } from '../src/model/baseStyle'
it('bisect', () => {
  const out: string[] = []
  const ids = (process.env.ONLY ?? 'raccoon').split(',')
  for (const { id, design } of loadPresets()) {
    if (!ids.includes(id)) continue
    const t = toonify(design.params)
    const worst = (params: any) => {
      const pieces = buildPattern({ ...design, params }).pieces
      const w = pieces.reduce((a, p) => (p.stats.maxStretch > a.stats.maxStretch ? p : a))
      return `${(w.stats.maxStretch * 100).toFixed(0)}% ${w.name}`
    }
    out.push(`${id} toony ${worst(t)}`)
    for (const k of Object.keys(t) as (keyof typeof t)[]) {
      if (t[k] === design.params[k]) continue
      out.push(`  revert ${k} ${+t[k].toFixed(2)}->${design.params[k]}: ${worst({ ...t, [k]: design.params[k] })}`)
    }
  }
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/bisect.txt', out.join('\n'))
}, 900000)
