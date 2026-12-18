// Scratch probe (code review): what the pattern does when the stop jumps to the nose's back edge. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { buildPattern } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const find = (style: 'toony' | 'realistic', id: string): Design => structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
const area = (o: [number, number][]) => {
  let a = 0
  for (let i = 0; i < o.length; i++) {
    const p = o[i]
    const q = o[(i + 1) % o.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return Math.abs(a / 2)
}

it('pattern either side of the jump', { timeout: 900000 }, () => {
  const lines: string[] = []
  const d0 = find('toony', 'bear')
  const stops: string[] = []
  for (const x of [16, 17, 18, 19, 20]) stops.push(`${x}: ${designHead({ ...d0, params: { ...d0.params, noseProtrusion: x } }).zStop.toFixed(1)}`)
  lines.push(`toony bear zStop by noseProtrusion: ${stops.join(' | ')}`)
  const cases: [string, 'toony' | 'realistic', string, Partial<Design['params']>][] = [
    ['toony bear protrusion 16', 'toony', 'bear', { noseProtrusion: 16 }],
    ['toony bear protrusion 20', 'toony', 'bear', { noseProtrusion: 20 }],
    ['toony base position 0.75', 'toony', 'base', { nosePosition: 0.75 }],
    ['toony base position 0.8', 'toony', 'base', { nosePosition: 0.8 }],
  ]
  for (const [name, style, id, over] of cases) {
    const d = find(style, id)
    Object.assign(d.params, over)
    const r = buildPattern(d, { seamAllowance: 6.35, quality: 'draft' })
    const rows = r.pieces
      .filter((p) => /Muzzle top|Head top|Brow|Forehead|Muzzle side/.test(p.name))
      .map((p) => `${p.group}:${p.name} ${Math.round(area(p.outline) / 100)}cm2`)
      .sort()
    lines.push(`== ${name}: ${r.pieces.length} pieces, warnings ${r.warnings.length}${r.warnings.length ? ' [' + r.warnings.join('; ').slice(0, 300) + ']' : ''}`, `   ${rows.join(' | ')}`)
  }
  writeFileSync(`${OUT}/stop3.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(4)
})
