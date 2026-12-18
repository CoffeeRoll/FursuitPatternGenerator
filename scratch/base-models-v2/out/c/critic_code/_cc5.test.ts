/** Code-review probe 5 (scratch, never commit): time of buildRegions on every base and near the toony bear; the nose shape slider in 0.01 steps. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

type Priv = Record<string, unknown>
const priv = (m: HeadModel): Priv => m as unknown as Priv
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const r2 = (v: number): number => Math.round(v * 100) / 100

it('regions time and nose shape steps', () => {
  const all: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const) for (const { id, design } of loadStyledPresets(style)) all.push({ name: `${style}:${id}`, design })
  const res: Record<string, unknown> = {}
  const times: Record<string, number> = {}
  const timeRegions = (label: string, design: Design) => {
    const m = designHead(design)
    const t0 = performance.now()
    let note = ''
    try {
      buildRegions(m, design)
    } catch (e) {
      note = ' THROW ' + String(e).slice(0, 60)
    }
    times[label + note] = r2(performance.now() - t0)
  }
  for (const { name, design } of all) timeRegions(name, design)
  const vary: [string, number][] = [['muzzleLength', -12], ['muzzleLength', 12], ['muzzleWidth', -12], ['muzzleWidth', 12], ['muzzleHeight', -12], ['muzzleHeight', 12], ['noseWidth', -10], ['noseWidth', 10], ['muzzleTipRound', -0.2], ['muzzleTipRound', 0.2], ['muzzleTaper', -0.1], ['muzzleTaper', 0.1]]
  for (const name of ['toony:bear', 'toony:otter', 'toony:raccoon', 'realistic:bear']) {
    const b = all.find((x) => x.name === name)
    if (!b) continue
    const p = b.design.params as unknown as Record<string, number>
    for (const [key, dv] of vary) timeRegions(`${name} ${key}${dv > 0 ? '+' : ''}${dv}`, { ...b.design, params: { ...b.design.params, [key]: p[key] + dv } })
  }
  res.times = times
  if (process.env.TAG !== 'base') {
    const shape: Record<string, unknown> = {}
    for (const name of ['toony:wolf', 'toony:cat', 'realistic:cat', 'toony:ferret', 'realistic:fox', 'toony:rabbit']) {
      const b = all.find((x) => x.name === name)
      if (!b) continue
      const row: unknown[] = []
      for (let i = 84; i <= 92; i++) {
        const m = designHead({ ...b.design, params: { ...b.design.params, noseShape: i / 100 } })
        const pv = priv(m)
        const n = pv.nose as Priv
        row.push([i / 100, r2(num(n.D)), r2(m.zFront - num(pv.zTip0)), r2(m.zFront - m.noseEdgeZ(Math.PI / 2)), r2(m.zFront - m.noseEdgeZ(0))])
      }
      shape[name + ' default ' + (b.design.params as unknown as Record<string, number>).noseShape] = row
    }
    res.shape = shape
  }
  writeFileSync(process.env.OUT || '/tmp/cc5.json', JSON.stringify(res))
}, 900000)
