// Scratch probe (code review): rebuild from tables, new and start interleaved. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r2 = (x: number) => Math.round(x * 100) / 100
const stats = (t: number[]) => {
  const s = [...t].sort((a, b) => a - b)
  return `${r2(s[0])}/${r2(s[Math.floor(s.length / 2)])}`
}

it('rebuild from tables and full build, interleaved (min/median ms)', { timeout: 600000 }, () => {
  const lines: string[] = ['base flatEyes | fromTables new, start | full new, start']
  for (const [style, id] of [['toony', 'cat'], ['toony', 'ferret'], ['realistic', 'wolf'], ['realistic', 'otter'], ['toony', 'dragon'], ['realistic', 'rabbit']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    const m = new HeadModel(d.params, undefined, opts)
    const b = new BaseModel(d.params, undefined, opts)
    const mt = m.tables
    const bt = b.tables
    const tn: number[] = []
    const tb: number[] = []
    for (let i = 0; i < 40; i++) {
      let t0 = performance.now()
      new HeadModel(d.params, mt, opts)
      const dn = performance.now() - t0
      t0 = performance.now()
      new BaseModel(d.params, bt, opts)
      const db = performance.now() - t0
      if (i >= 8) {
        tn.push(dn)
        tb.push(db)
      }
    }
    const fn: number[] = []
    const fb: number[] = []
    for (let i = 0; i < 12; i++) {
      let t0 = performance.now()
      new HeadModel(d.params, undefined, opts)
      const dn = performance.now() - t0
      t0 = performance.now()
      new BaseModel(d.params, undefined, opts)
      const db = performance.now() - t0
      if (i >= 2) {
        fn.push(dn)
        fb.push(db)
      }
    }
    lines.push(`${style}:${id} flat=${String(opts.flatEyes)} | ${stats(tn)}, ${stats(tb)} | ${stats(fn)}, ${stats(fb)}`)
  }
  writeFileSync(`${OUT}/cost2.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(7)
})
