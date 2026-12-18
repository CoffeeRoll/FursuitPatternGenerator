// Scratch probe (code review): does the nose move evenly as a slider is dragged? Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
type V3 = [number, number, number]
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r2 = (x: number) => Math.round(x * 100) / 100
interface Inner {
  hull(z: number, theta: number): V3
}

it('fine sweeps', { timeout: 900000 }, () => {
  const lines: string[] = ['base slider | value: built half-height / nose tip y / nose top-rim z / nose centre y / zNose   (largest step between neighbours at the end)']
  const range = (a: number, b: number, s: number) => {
    const out: number[] = []
    for (let x = a; x <= b + 1e-9; x += s) out.push(Math.round(x * 1000) / 1000)
    return out
  }
  const cases: [Style, string, keyof Design['params'], number[]][] = [
    ['toony', 'cat', 'noseHeight', range(48, 60, 1)],
    ['realistic', 'wolf', 'noseHeight', range(66, 76, 1)],
    ['realistic', 'wolf', 'muzzleSlope', range(-25, 25, 2.5)],
    ['toony', 'ferret', 'muzzleSlope', range(-25, 25, 2.5)],
    ['toony', 'cat', 'nosePosition', range(0, 1, 0.05)],
    ['toony', 'ferret', 'muzzleLength', range(0, 60, 5)],
    ['toony', 'wolf', 'muzzleTipRound', range(0, 1, 0.1)],
    ['toony', 'ferret', 'lipPuff', range(0, 1, 0.1)],
    ['toony', 'ferret', 'whiskerPads', range(0, 1, 0.1)],
  ]
  for (const [style, id, key, values] of cases) {
    const d = find(style, id)
    const opts = headOptions(d)
    const cells: string[] = []
    let prev: number[] | null = null
    const jump = [0, 0, 0, 0, 0]
    for (const x of values) {
      const m = new HeadModel({ ...d.params, [key]: x }, undefined, opts)
      const im = m as unknown as Inner
      const n = m.noseRim.length - 1
      const row = [m.noseFrame.halfHeight, im.hull(m.noseRim[n], Math.PI)[1], m.noseRim[0], m.noseY, m.zNose]
      if (prev) for (let k = 0; k < row.length; k++) jump[k] = Math.max(jump[k], Math.abs(row[k] - prev[k]))
      prev = row
      cells.push(`${x}: ${row.map(r2).join(' / ')}`)
    }
    lines.push(`${style}:${id} ${key} | ${cells.join(' | ')}   (largest steps ${jump.map(r2).join(' / ')})`)
  }
  writeFileSync(`${OUT}/jumps.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(cases.length + 1)
})
