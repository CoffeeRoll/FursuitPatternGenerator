import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import polygonClipping, { type Polygon } from 'polygon-clipping'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { HALF_DOMAIN, FRONT_DEPTH, frontPlane } from '../src/render/splitHead'
import { meshPolygon } from '../src/pattern/meshPiece'

const d3 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('jaw mesh planes', { timeout: 120000 }, () => {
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
    const p0 = frontPlane(model, vFront)
    const sinE = (u: number) => (Math.abs(u - Math.PI) < 1e-9 || Math.abs(u) < 1e-9 ? 0 : Math.sin(u))
    const rOf = (u: number, v: number) => Math.hypot(...p0(Math.PI / 2, v))
    // equidistant: distance from the pole along the surface (mean of four meridians)
    const K = 48
    const cum = new Float64Array(K + 1)
    for (let k = 1; k <= K; k++) {
      let s = 0
      for (const u of [0.5, 1.2, 1.9, 2.6]) s += d3(model.evalUV(u, (k * vFront) / K), model.evalUV(u, ((k - 1) * vFront) / K))
      cum[k] = cum[k - 1] + s / 4
    }
    const rEq = (v: number) => { const t = Math.min(K, Math.max(0, (v / vFront) * K)); const k = Math.min(K - 1, Math.floor(t)); return cum[k] + (cum[k + 1] - cum[k]) * (t - k) }
    const planes: [string, (u: number, v: number) => [number, number]][] = [
      ['P0 current', p0],
      ['P1 exact centre', (u, v) => { const r = rOf(u, v); return [r * sinE(u), r * Math.cos(u)] }],
      ['P2 equidistant exact', (u, v) => { const r = 0.02 + rEq(v); return [r * sinE(u), r * Math.cos(u)] }],
      ['P3 equidistant, pole 0.3', (u, v) => { const r = 0.3 + rEq(v); return [r * sinE(u), r * Math.cos(u)] }],
      ['P4 current, pole 0.3', (u, v) => { const r = rOf(u, v) + 0.3; return [r * sinE(u), r * Math.cos(u)] }],
    ]
    lines.push(`== ${w} vFront ${vFront.toFixed(4)} rMax current ${rOf(1, vFront).toFixed(1)} equidistant ${rEq(vFront).toFixed(1)}`)
    for (const [gname, geom] of [['upper', polygonClipping.intersection(polygonClipping.difference(HALF_DOMAIN, regions.jaw!.L), band)], ['jaw', polygonClipping.intersection([regions.jaw!.L], band)]] as const)
      for (const poly of geom)
        for (const [name, plane] of planes) {
          ;(globalThis as any).__cdt = []
          const t0 = performance.now()
          const pm = meshPolygon({ eval: (u: number, v: number) => model.evalUV(u, v), orientation: 1 }, poly, { boundary: 1.5, interior: 2, plane })
          lines.push(`  ${gname} ${name}: ${pm.param.length} verts ${pm.mesh.triangles.length} tris ${(performance.now() - t0).toFixed(0)} ms ${((globalThis as any).__cdt as string[]).join(' | ')}`)
        }
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
})
