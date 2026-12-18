import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import * as regions from '../src/model/regions'

// Where the lip line runs against the lower edge of a 'lowerFace' marking: the width of the strip of
// marking left above the lip (mm, negative = the lip line is above the marking's edge).
test('lipmark', () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  const DEG = Math.PI / 180
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  for (const w of (process.env.WHO ?? 'realistic:fox').split(',')) {
    const [st, id] = w.split(':') as ['toony' | 'realistic', string]
    const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
    if (process.env.PARAMS) Object.assign(design.params, JSON.parse(process.env.PARAMS))
    const model = designHead(design) as any
    const m = design.markings.find((k: any) => k.type === 'lowerFace') as any
    const f = (x: number) => x.toFixed(1)
    lines.push(`${w}: zFront ${f(model.zFront)} zMouthCorner ${f(model.zMouthCorner)} zSeamCorner ${f(model.zSeamCorner)} marking ${m ? `${m.name} size ${m.size} extent ${m.extent}` : 'none'}`)
    if (!m) continue
    const ta = lerp(150, 62, m.size) * DEG, tb = lerp(160, 70, m.size) * DEG
    const zEnd = lerp(model.zSeamCorner - 0.05 * model.C, model.zBack + 0.3 * (model.zFront - model.zBack), m.extent)
    const lip = model.lip.params as { z: number; theta: number }[]
    lines.push(`  frontStart ${model.lip.frontStart} lobe ${model.lip.lobe} n ${lip.length} zEnd ${f(zEnd)}`)
    for (let i = 0; i < lip.length; i += 3) {
      const q = lip[i]
      let tm = lerp(ta, tb, sstep(model.zFront, zEnd, q.z))
      // The marking's real edge where the code has one (the ring starts along the edge, front to back).
      const build = (regions as any).buildMarkingGeom
      if (build && process.env.FORMULA !== '1') {
        const ring = build(model, m)[0][0] as [number, number][]
        const v = model.vOfZ(q.z)
        for (let j = 0; j + 1 < ring.length; j++) {
          if (ring[j + 1][1] < ring[j][1]) break
          if (ring[j][1] <= v && v <= ring[j + 1][1]) { tm = Math.abs(lerp(ring[j][0], ring[j + 1][0], (v - ring[j][1]) / Math.max(1e-9, ring[j + 1][1] - ring[j][1]))); break }
        }
      }
      const a = model.point(q.z, q.theta), b = model.point(q.z, tm)
      const gap = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * Math.sign(q.theta - tm)
      lines.push(`  ${String(i).padStart(2)} z ${f(q.z).padStart(6)} th ${f(q.theta / DEG).padStart(6)} edge ${f(tm / DEG).padStart(6)} strip ${f(gap).padStart(6)} | x ${f(a[0]).padStart(5)} y ${f(a[1]).padStart(6)}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/lipmark.txt', lines.join('\n') + '\n')
})
