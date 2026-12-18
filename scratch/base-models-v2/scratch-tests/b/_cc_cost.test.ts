// Scratch probe (code review): where the rebuild-from-tables time goes. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { buildHeadMesh } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'
import { buildHeadMesh as baseMesh } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/render/headGeometry'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r2 = (x: number) => Math.round(x * 100) / 100
const best = (f: () => void, n = 7) => {
  let t = Infinity
  for (let i = 0; i < n; i++) {
    const t0 = performance.now()
    f()
    t = Math.min(t, performance.now() - t0)
  }
  return t
}
interface Parts {
  buildLip(): unknown
  seatNosePad(boss: number): unknown
  field(x: number, y: number, z: number): number
  muz(x: number, y: number, z: number): number
  frontLocate(x: number, y: number): unknown
  point(z: number, theta: number): number[]
  zFront: number
  zBack: number
}

it('parts of the constructor, new against start', { timeout: 600000 }, () => {
  const lines: string[] = ['base | which | 22.5k point | buildLip | 200 frontLocate | 200k field | 200k muz | seatNosePad | mesh 200x170 (ms)']
  for (const [style, id] of [['toony', 'cat'], ['realistic', 'wolf'], ['toony', 'ferret']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    const models: [string, Parts][] = [
      ['new', new HeadModel(d.params, undefined, opts) as unknown as Parts],
      ['start', new BaseModel(d.params, undefined, opts) as unknown as Parts],
    ]
    for (const [name, m] of models) {
      const tPoint = best(() => {
        for (let i = 1; i <= 900; i++) {
          const z = m.zFront + (i / 900) * (m.zBack - m.zFront)
          for (let k = 0; k <= 24; k++) m.point(z, -Math.PI + (2 * Math.PI * k) / 24)
        }
      })
      const tLip = best(() => m.buildLip())
      const tLoc = best(() => {
        for (let i = 0; i < 200; i++) m.frontLocate(2 + (i % 20), -40 + (i % 13) * 3)
      })
      const tField = best(() => {
        for (let i = 0; i < 200000; i++) m.field((i % 40) - 5, ((i * 7) % 90) - 60, m.zFront - ((i * 13) % 120))
      })
      const tMuz = best(() => {
        for (let i = 0; i < 200000; i++) m.muz((i % 40) - 5, ((i * 7) % 90) - 60, m.zFront - ((i * 13) % 120))
      })
      let tSeat = NaN
      if (name === 'new') {
        const scratch = new HeadModel(d.params, undefined, opts) as unknown as Parts
        tSeat = best(() => scratch.seatNosePad(4))
      }
      const tMesh = name === 'new' ? best(() => buildHeadMesh(m as unknown as HeadModel), 5) : best(() => baseMesh(m as unknown as BaseModel), 5)
      lines.push(`${style}:${id} | ${name} | ${r2(tPoint)} | ${r2(tLip)} | ${r2(tLoc)} | ${r2(tField)} | ${r2(tMuz)} | ${r2(tSeat)} | ${r2(tMesh)}`)
    }
  }
  writeFileSync(`${OUT}/cost_parts.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(7)
})
