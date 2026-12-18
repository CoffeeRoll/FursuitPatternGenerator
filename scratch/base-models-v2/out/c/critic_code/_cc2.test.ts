/** Code-review probe 2 (scratch, never commit): the snout's front profile and planform at fixed places, in both codes. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

type Priv = Record<string, unknown>
const priv = (m: HeadModel): Priv => m as unknown as Priv
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const r1 = (v: number): number => Math.round(v * 10) / 10

function zAt(m: HeadModel, x: number, y: number): number {
  const loc = m.frontLocate(x, y)
  const q = m.point(loc.z, loc.theta)
  return Math.abs(q[1] - y) > 1.5 ? NaN : q[2]
}

function measure(design: Design) {
  const m = designHead(design)
  const pv = priv(m)
  const ycTip = num(pv.ycTip)
  const zTip0 = num(pv.zTip0)
  const zMC = num(pv.zMouthCorner)
  const c = m.point(zMC, (112 * Math.PI) / 180)
  let yChinMin = Infinity
  for (let k = 0; k <= 40; k++) yChinMin = Math.min(yChinMin, m.point(zMC + ((m.zFront - 1 - zMC) * k) / 40, Math.PI)[1])
  return {
    prof: [10, 0, -10, -20, -30, -40].map((k) => r1(zAt(m, 0.01, ycTip + k) - zTip0)),
    plan: [10, 20, 30].map((x) => r1(zAt(m, x, ycTip - 10) - zTip0)),
    corner: [r1(c[0]), r1(c[1] - ycTip), r1(c[2] - zTip0)],
    chinLow: r1(yChinMin - ycTip),
    front: r1(m.zFront - zTip0),
  }
}

it('profile probes', () => {
  const res: Record<string, unknown> = {}
  const per: Record<string, unknown> = {}
  const chin0: Record<string, unknown> = {}
  for (const style of ['toony', 'realistic'] as const) {
    for (const { id, design } of loadStyledPresets(style)) {
      const name = `${style}:${id}`
      per[name] = measure(design)
      if (['wolf', 'rabbit', 'otter', 'ferret'].includes(id)) chin0[name] = measure({ ...design, params: { ...design.params, chinRecede: 0 } })
    }
  }
  res.per = per
  res.chin0 = chin0
  writeFileSync(process.env.OUT || '/tmp/cc2.json', JSON.stringify(res))
}, 600000)
