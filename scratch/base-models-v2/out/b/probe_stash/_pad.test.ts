import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

test('pad', () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  const f = (x: number) => x.toFixed(1)
  const row = (st: 'toony' | 'realistic', id: string, extra: Record<string, number>) => {
    const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
    Object.assign(design.params, extra)
    const p = design.params
    const m = designHead(design) as any
    const n = m.nosePad
    const tipW = m.wm0 * m.taper
    lines.push(`${st}:${id} ${JSON.stringify(extra)} W=${f(n.W)} H=${f(n.H)} T=${f(n.T)} Tfree=${f(1.5 + 0.6 * p.noseProtrusion)} Tcap=${f(0.6 * Math.min(n.W, n.H) + 1.5)} | asked ${f(p.noseWidth / 2)} x ${f(p.noseHeight / 2)} k=${(n.W / (p.noseWidth / 2)).toFixed(2)} H/W=${(n.H / n.W).toFixed(2)} | tip half-width ${f(tipW)} hhTip ${f(m.hm0 * (1 + (m.taper - 1) * 0.45))} W/tip=${(n.W / tipW).toFixed(2)} T/tip=${(n.T / tipW).toFixed(2)} box=${m.muzBox.toFixed(2)} shape=${p.noseShape} rTip=${f(m.rTip)}`)
  }
  for (const st of ['toony', 'realistic'] as const) for (const p of sets[st]) row(st, p.id, {})
  row('realistic', 'bear', { muzzleWidth: 60 })
  row('realistic', 'bear', { muzzleTaper: 0.3 })
  for (const w of ['toony:fox', 'realistic:fox', 'toony:raccoon', 'realistic:raccoon', 'toony:wolf'])
    row(w.split(':')[0] as 'toony', w.split(':')[1], { noseShape: 0 })
  writeFileSync(process.env.OUT ?? '/tmp/pad.txt', lines.join('\n') + '\n')
})
