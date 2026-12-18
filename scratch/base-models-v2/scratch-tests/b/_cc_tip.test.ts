// Scratch probe (code review): what Tip roundness still changes, new against start. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const find = (style: 'toony' | 'realistic', id: string): Design => structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
const r1 = (x: number) => Math.round(x * 10) / 10
interface Surf {
  point(z: number, theta: number): number[]
  zFront: number
  zFace: number
}
/** Centre-line profile (z, y) of the front 60 mm of the snout, top or bottom. */
const profile = (m: Surf, theta: number): [number, number][] => {
  const out: [number, number][] = []
  for (let i = 0; i <= 240; i++) {
    const q = m.point(m.zFront - (i / 240) * (i / 240) * 60, theta)
    out.push([q[2], q[1]])
  }
  return out
}
const gap = (a: [number, number][], b: [number, number][]) => {
  let worst = 0
  for (const p of a) {
    let best = Infinity
    for (const q of b) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1]))
    worst = Math.max(worst, best)
  }
  return worst
}

it('tip roundness 0 against 1', { timeout: 900000 }, () => {
  const lines: string[] = ['base preset tipRound | most the centre-line profile moves between Tip roundness lo and hi: top (new / start), bottom (new / start)']
  for (const [style, id] of [['toony', 'wolf'], ['realistic', 'wolf'], ['realistic', 'fox'], ['realistic', 'dragon'], ['toony', 'ferret'], ['toony', 'cat']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    for (const [lo, hi] of [[0, 0.5], [0.5, 1]] as const) {
      const n0 = new HeadModel({ ...d.params, muzzleTipRound: lo }, undefined, opts)
      const n1 = new HeadModel({ ...d.params, muzzleTipRound: hi }, undefined, opts)
      const b0 = new BaseModel({ ...d.params, muzzleTipRound: lo }, undefined, opts)
      const b1 = new BaseModel({ ...d.params, muzzleTipRound: hi }, undefined, opts)
      lines.push(
        `${style}:${id} ${d.params.muzzleTipRound} | ${lo}->${hi}: top ${r1(gap(profile(n0, 0), profile(n1, 0)))} / ${r1(gap(profile(b0, 0), profile(b1, 0)))}, bottom ${r1(gap(profile(n0, Math.PI), profile(n1, Math.PI)))} / ${r1(gap(profile(b0, Math.PI), profile(b1, Math.PI)))}`,
      )
    }
  }
  writeFileSync(`${OUT}/tip.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(13)
})
