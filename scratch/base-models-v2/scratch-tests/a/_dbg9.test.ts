import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Nose placement summary for bases and parameter changes.
it('dbg9', () => {
  const out: string[] = []
  const who = process.env.WHO
  const list: { style: 'toony' | 'realistic'; id: string }[] = []
  if (!who || who === 'all') {
    for (const st of ['toony', 'realistic'] as const) for (const p of loadStyledPresets(st)) list.push({ style: st, id: p.id })
  } else for (const w of who.split(',')) list.push({ style: w.split(':')[0] as 'toony' | 'realistic', id: w.split(':')[1] })
  const changes: Record<string, number>[] = process.env.CHANGES ? JSON.parse(process.env.CHANGES) : [{}]
  for (const { style, id } of list) {
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    for (const ch of changes) {
      const d = structuredClone(pr.design)
      Object.assign(d.params, ch)
      const t0 = performance.now()
      const m = designHead(d) as any
      const ms = performance.now() - t0
      const g = m.dbgNose
      const f = (v: number) => v.toFixed(1)
      out.push(`${style}:${id} ${JSON.stringify(ch)} attempt ${g.attempt} ok ${g.ok} W ${f(g.W)} H ${f(g.H)} aW ${f(g.aW)} bUp ${f(g.bUp)} bDown ${f(g.bDown)} rise ${f(g.rise)} asked ${f(g.asked)} most ${f(g.most)} ms ${ms.toFixed(0)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg9.txt', out.join('\n'))
})
