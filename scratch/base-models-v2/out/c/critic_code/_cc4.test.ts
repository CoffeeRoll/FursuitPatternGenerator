/** Code-review probe 4 (scratch, never commit): the nose sliders in unit steps over their whole range, looking for jumps. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

type Priv = Record<string, unknown>
const priv = (m: HeadModel): Priv => m as unknown as Priv
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const r2 = (v: number): number => Math.round(v * 100) / 100

it('nose sliders in unit steps', () => {
  const all: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const) for (const { id, design } of loadStyledPresets(style)) all.push({ name: `${style}:${id}`, design })
  const range = (a: number, b: number, s: number): number[] => {
    const out: number[] = []
    for (let v = a; v <= b + 1e-9; v += s) out.push(r2(v))
    return out
  }
  const sweeps: Record<string, number[]> = {
    noseHeight: range(15, 90, 1),
    noseWidth: range(20, 120, 2),
    noseProtrusion: range(0, 35, 1),
    noseTilt: range(0, 60, 1),
    noseShape: range(0, 1, 0.05),
  }
  const res: Record<string, unknown> = {}
  for (const name of (process.env.WHO || 'toony:ferret,realistic:rabbit,toony:wolf,realistic:cat').split(',')) {
    const b = all.find((x) => x.name === name)
    if (!b) continue
    const rows: Record<string, unknown> = {}
    for (const [key, values] of Object.entries(sweeps)) {
      const row: unknown[] = []
      for (const v of values) {
        let rec: unknown
        try {
          const m = designHead({ ...b.design, params: { ...b.design.params, [key]: v } })
          const pv = priv(m)
          const n = pv.nose as Priv
          // the nose's outline along three meridians: top, side, bottom (distance from the pole along the surface is not needed: z is enough to see a jump)
          rec = [v, r2(Math.asin(num(n.sn)) * 180 / Math.PI), r2(num(n.D)), r2(num(n.W)), r2(num(n.H)), r2(num(n.ey) - num(pv.ycTip)), r2(num(n.ez) - num(pv.zTip0)), r2(m.zFront - num(pv.zTip0)), r2(m.zFront - m.noseEdgeZ(0)), r2(m.zFront - m.noseEdgeZ(Math.PI / 2)), r2(m.zFront - m.noseEdgeZ(Math.PI)), r2(num(pv.rake)), r2(num(pv.lipSettle))]
        } catch (e) {
          rec = [v, 'THROW ' + String(e).slice(0, 80)]
        }
        row.push(rec)
      }
      rows[key] = row
    }
    res[name] = rows
  }
  writeFileSync(process.env.OUT || '/tmp/cc4.json', JSON.stringify(res))
}, 900000)
