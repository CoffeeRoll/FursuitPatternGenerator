// Scratch probe (code review): top-view half-width of the snout at fixed z, with and without the pads. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'
import { designHead as baseHead } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/designHead'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
interface M {
  zFront: number
  zFace: number
  point(z: number, theta: number): number[]
}
const halfWidth = (m: M, z: number) => {
  let w = 0
  for (let i = 0; i <= 180; i++) w = Math.max(w, Math.abs(m.point(Math.min(z, m.zFront - 0.01), (Math.PI * i) / 180)[0]))
  return w
}

it('snout width seen from above', { timeout: 900000 }, () => {
  const lines: string[] = ['base | station (share of the start snout length ahead of the face line): half-width start -> new (difference) | same with whiskerPads 0 and lipPuff 0']
  for (const [style, id] of [['realistic', 'otter'], ['toony', 'otter'], ['toony', 'cat'], ['toony', 'rabbit'], ['toony', 'bear'], ['toony', 'base'], ['realistic', 'wolf'], ['realistic', 'fox']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    const bare = structuredClone(design)
    ;(bare.params as unknown as Record<string, number>).whiskerPads = 0
    ;(bare.params as unknown as Record<string, number>).lipPuff = 0
    const s = baseHead(design as never) as unknown as M
    const n = designHead(design) as unknown as M
    const sb = baseHead(bare as never) as unknown as M
    const nb = designHead(bare) as unknown as M
    const parts: string[] = []
    for (const f of [0.25, 0.5, 0.75]) {
      const z = s.zFace + f * (s.zFront - s.zFace)
      const a = halfWidth(s, z)
      const b = halfWidth(n, z)
      const c = halfWidth(sb, z)
      const d = halfWidth(nb, z)
      parts.push(`${f}: ${a.toFixed(1)} -> ${b.toFixed(1)} (${(b - a).toFixed(1)}) | ${c.toFixed(1)} -> ${d.toFixed(1)} (${(d - c).toFixed(1)})`)
    }
    lines.push(`${style}:${id} snout ${(s.zFront - s.zFace).toFixed(0)} mm, front moved ${(n.zFront - s.zFront).toFixed(1)} | ${parts.join(' || ')}`)
  }
  writeFileSync(`${OUT}/width.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(9)
})
