// Scratch probes for the code review, second batch (not part of the project). Runs on the starting code too.
import { describe, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'

const OUT = process.env.OUT as string
const styles = ['toony', 'realistic'] as const
const all = styles.flatMap((s) => loadStyledPresets(s).map((p) => ({ key: `${s} ${p.id}`, design: p.design })))
const find = (key: string) => all.find((b) => b.key === key)!
const build = (key: string, over: Record<string, number>, tables?: unknown) => {
  const d = structuredClone(find(key).design)
  Object.assign(d.params, over)
  return designHead(d, tables as never) as any
}
const lipTurn = (m: any) => {
  const lp = m.lip.params.map((q: any) => m.point(q.z, q.theta))
  let turn = 0
  let at = 0
  for (let i = 2; i < lp.length; i++) {
    const d0 = [lp[i - 1][0] - lp[i - 2][0], lp[i - 1][1] - lp[i - 2][1], lp[i - 1][2] - lp[i - 2][2]]
    const d1 = [lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1], lp[i][2] - lp[i - 1][2]]
    const l = Math.hypot(...d0) * Math.hypot(...d1)
    if (l < 1e-9) continue
    const a = (Math.acos(Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / l))) * 180) / Math.PI
    if (a > turn) (turn = a), (at = i - 1)
  }
  return `${turn.toFixed(0)} deg at point ${at} of ${lp.length} (frontStart ${m.lip.frontStart})`
}

describe('critic code probes 2', () => {
  it('F', { timeout: 900_000 }, () => {
    const lines: string[] = []
    // 1. What the page does on every slider drag: the model again from the worker's tables.
    for (const key of ['toony wolf', 'toony cat', 'realistic ferret', 'realistic fox']) {
      const m1 = build(key, {})
      const ms: number[] = []
      for (let i = 0; i < 9; i++) {
        const t0 = performance.now()
        build(key, {}, m1.tables)
        ms.push(performance.now() - t0)
      }
      ms.sort((a, b) => a - b)
      lines.push(`rebuild from tables ${key}: median ${ms[4].toFixed(1)} ms (min ${ms[0].toFixed(1)})`)
    }
    // 2. How low the snout can be set.
    const low: string[] = []
    for (const b of all) low.push(`${b.key} ${build(b.key, { muzzleVertical: -110 }).ycm.toFixed(1)}`)
    lines.push(`snout centre at muzzleVertical -110: ${low.join(' | ')}`)
    // 3. The lip line at the random combinations that gave a sharp turn.
    const rows = JSON.parse(readFileSync(process.env.CASES as string, 'utf8')) as { n: number; key: string; over: Record<string, number> }[]
    for (const n of [5, 44, 56, 66, 79]) {
      const r = rows.find((x) => x.n === n)!
      const m = build(r.key, r.over)
      lines.push(`lip line #${n} ${r.key}: sharpest turn ${lipTurn(m)}; pads ${m.lipShape ? `amp ${m.lipShape.amp.toFixed(2)}` : 'none'}`)
    }
    for (const key of ['toony wolf', 'toony cat', 'realistic dragon', 'realistic otter']) lines.push(`lip line default ${key}: sharpest turn ${lipTurn(build(key, {}))}`)
    // 4. Where the stop is found, against the back edge of the nose on the bridge.
    for (const b of all) {
      const parts: string[] = []
      for (const [label, over] of [['default', {}], ['tilt60', { noseTilt: 60 }], ['h90', { noseHeight: 90 }], ['tilt60+h90', { noseTilt: 60, noseHeight: 90 }]] as const) {
        const m = build(b.key, over)
        const z0 = m.zFront - 0.25 * (m.zFront - m.zFace) - 5
        const top = m.noseOutline ? m.noseOutline[0].z : NaN
        parts.push(`${label}: stop ${m.zStop.toFixed(1)}${m.noseOutline ? ` noseTop ${top.toFixed(1)} searchFrom ${z0.toFixed(1)}${top < z0 ? ' NOSE-IN-SEARCH' : ''}${Math.abs(m.zStop - top) < 4 ? ' STOP-ON-NOSE-EDGE' : ''}` : ''}`)
      }
      lines.push(`stop ${b.key} (zFace ${build(b.key, {}).zFace.toFixed(0)}, zFront ${build(b.key, {}).zFront.toFixed(0)}): ${parts.join(' ; ')}`)
    }
    // 5. Do the lips (pads and crease) go away when the nose has little lead?
    for (const key of ['toony cat', 'toony rabbit', 'realistic rabbit', 'toony wolf']) {
      const parts: string[] = []
      for (const tilt of [36, 60])
        for (const prot of [0, 1, 2, 4, 6]) {
          const m = build(key, { noseTilt: tilt, noseProtrusion: prot })
          parts.push(`t${tilt}/p${prot}: ${m.lipShape ? m.lipShape.amp.toFixed(2) : 'NONE'}`)
        }
      lines.push(`lip pad height ${key} (lipPuff ${find(key).design.params.lipPuff}): ${parts.join(' ')}`)
    }
    writeFileSync(`${OUT}/probeF.txt`, lines.join('\n') + '\n')
  })
})
