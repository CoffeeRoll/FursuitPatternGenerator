import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { HALF_DOMAIN, FRONT_DEPTH, frontPlane } from '../src/render/splitHead'
import { meshPolygon } from '../src/pattern/meshPiece'

test('jaw mesh timing', { timeout: 120000 }, () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  for (const w of (process.env.WHO ?? 'realistic:rabbit').split(',')) {
    const [st, id] = w.split(':') as ['toony' | 'realistic', string]
    const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    const model = designHead(design) as any
    const regions = buildRegions(model, design)
    const vFront = model.vOfZ(model.zFront - FRONT_DEPTH)
    const band: Polygon = [[[-1, -1], [Math.PI + 1, -1], [Math.PI + 1, vFront], [-1, vFront], [-1, -1]]]
    const plane = frontPlane(model, vFront)
    const upper = polygonClipping.difference(HALF_DOMAIN, regions.jaw!.L)
    const parts: [string, MultiPolygon, any][] = [
      ['upper front', polygonClipping.intersection(upper, band), { boundary: 1.5, interior: 2, plane }],
      ['upper front, no plane', polygonClipping.intersection(upper, band), { boundary: 1.5, interior: 2 }],
      ['upper rest', polygonClipping.difference(upper, band), { boundary: 1.5, interior: 5 }],
      ['upper rest b3', polygonClipping.difference(upper, band), { boundary: 3, interior: 5 }],
      ['jaw front', polygonClipping.intersection([regions.jaw!.L], band), { boundary: 1.5, interior: 2, plane }],
      ['jaw rest', polygonClipping.difference([regions.jaw!.L], band), { boundary: 1.5, interior: 5 }],
    ]
    lines.push(`== ${w} vFront ${vFront.toFixed(4)}`)
    for (const [name, geom, opts] of parts) {
      for (const poly of geom) {
        let evals = 0
        const surface = { eval: (u: number, v: number) => (evals++, model.evalUV(u, v)), orientation: 1 as const }
        ;(globalThis as any).__cdt = []
        const t0 = performance.now()
        const pm = meshPolygon(surface, poly, opts)
        const ms = performance.now() - t0
        lines.push(`  ${name}: rings ${poly.map((r) => r.length).join('+')} -> ${pm.param.length} verts ${pm.mesh.triangles.length} tris, ${evals} evals, ${ms.toFixed(0)} ms ${((globalThis as any).__cdt as string[]).join(' | ')}`)
      }
    }
    const t1 = performance.now()
    let k = 0
    for (let i = 0; i < 20000; i++) k += model.normal(model.zOfV(0.02 + (i % 100) * 0.002), (i % 173) * 0.018)[0]
    lines.push(`  20000 normals: ${(performance.now() - t1).toFixed(0)} ms`)
    const t2 = performance.now()
    for (let i = 0; i < 60000; i++) k += model.evalUV((i % 173) * 0.018, 0.02 + (i % 100) * 0.002)[0]
    lines.push(`  60000 evalUV: ${(performance.now() - t2).toFixed(0)} ms ${k > 0 ? '' : ' '}`)
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
})
