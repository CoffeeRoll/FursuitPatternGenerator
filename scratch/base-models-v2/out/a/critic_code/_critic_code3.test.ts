// Scratch probes for the code review, third batch (not part of the project). Part (a) runs on the starting code too.
import { describe, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'

const OUT = process.env.OUT as string
const NEW = process.env.NEW === '1'
const styles = ['toony', 'realistic'] as const
const all = styles.flatMap((s) => loadStyledPresets(s).map((p) => ({ key: `${s} ${p.id}`, design: p.design })))
const find = (key: string) => all.find((b) => b.key === key)!
const build = (key: string, over: Record<string, number>) => {
  const d = structuredClone(find(key).design)
  Object.assign(d.params, over)
  return designHead(d) as any
}

describe('critic code probes 3', () => {
  it('G', { timeout: 900_000 }, () => {
    const lines: string[] = []
    const parts: string[] = []
    for (const b of all) {
      const m = build(b.key, {})
      const pts = m.lip.params.map((q: any) => m.point(q.z, q.theta))
      const arc = [0]
      for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
      const { frontStart, lobe } = m.lip
      const canine = (arc[frontStart] + 0.4 * (arc[lobe] - arc[frontStart])) / arc[arc.length - 1]
      parts.push(`${b.key} ${frontStart}/${lobe} canine ${canine.toFixed(2)} x ${pts[frontStart][0].toFixed(0)}`)
    }
    lines.push(`lip frontStart/lobe, canine place along the line (0 corner .. 1 centre), x at frontStart: ${parts.join(' | ')}`)
    if (NEW) {
      for (const [key, slider, lo, hi, step] of [['toony wolf', 'noseHeight', 30, 90, 2], ['realistic husky', 'noseHeight', 30, 90, 2], ['realistic base', 'noseHeight', 30, 90, 2], ['toony raccoon', 'noseHeight', 30, 90, 2], ['toony bear', 'noseTilt', 30, 60, 2], ['toony cat', 'noseTilt', 30, 60, 3]] as const) {
        const seen: string[] = []
        let last = NaN
        for (let v = lo; v <= hi; v += step) {
          const m = build(key, { [slider]: v })
          if (!(Math.abs(m.zStop - last) < 3)) seen.push(`${v}: stop ${m.zStop.toFixed(1)} (noseTop ${m.noseOutline[0].z.toFixed(1)}, mouthCorner ${m.zMouthCorner.toFixed(1)}, seamCorner ${m.zSeamCorner.toFixed(1)})`)
          last = m.zStop
        }
        lines.push(`stop while stepping ${key} ${slider} (default ${find(key).design.params[slider as 'noseHeight'].toFixed(1)}), listed where it moves by 3 mm or more: ${seen.join(' ; ')}`)
      }
      for (const key of ['toony wolf', 'toony cat', 'toony base', 'realistic fox', 'toony ferret', 'realistic rabbit', 'toony bear']) {
        const amps: string[] = []
        for (const tilt of [36, 42, 48, 54, 60]) {
          const m = build(key, { noseTilt: tilt })
          amps.push(`t${tilt}: ${m.lipShape ? m.lipShape.amp.toFixed(2) : 'NONE'} lead ${(m.zNoseFront - m.zFront).toFixed(1)}`)
        }
        lines.push(`lip pad height at the default protrusion ${find(key).design.params.noseProtrusion} (lipPuff ${find(key).design.params.lipPuff}) ${key}: ${amps.join(' ; ')}`)
      }
    }
    writeFileSync(`${OUT}/probeG.txt`, lines.join('\n') + '\n')
  })
})
