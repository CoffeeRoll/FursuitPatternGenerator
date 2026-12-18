// Scratch probe (code review): foam seams and their bevels, new against start. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { buildPattern, bevelText } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'
import { buildPattern as basePattern } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/pattern/buildPattern'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)

it('foam seam bevels', { timeout: 900000 }, () => {
  const lines: string[] = []
  for (const [style, id] of [['toony', 'ferret'], ['toony', 'cat'], ['realistic', 'wolf']] as const) {
    const d = find(style, id)
    const opts = { seamAllowance: 6.35, quality: 'draft' as const }
    const n = buildPattern(d, opts)
    const b = basePattern(d as never, opts as never)
    const list = (r: { seams: { group: string; label: string; a: string; b: string; length: number; bevel?: { min: number; max: number; inside: boolean } }[] }) =>
      r.seams
        .filter((s) => s.group === 'foam')
        .map((s) => `${s.label} ${s.a} | ${s.b} ${Math.round(s.length)}mm ${s.bevel ? bevelText(s.bevel) : '-'}`)
        .sort()
    lines.push(`== ${style}:${id} NEW (${n.pieces.filter((p) => p.group === 'foam').length} foam pieces, ${Math.round(n.millis)} ms)`, ...list(n), `== ${style}:${id} START (${b.pieces.filter((p: { group: string }) => p.group === 'foam').length} foam pieces, ${Math.round(b.millis)} ms)`, ...list(b))
  }
  writeFileSync(`${OUT}/foam_bevels.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(6)
})
