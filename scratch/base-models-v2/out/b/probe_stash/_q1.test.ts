/** Scratch probe: where on a pattern piece the stretch is. WHO=style:id,... NAME=regex OUT=file */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { meshPolygon, type ParamSurface } from '../src/pattern/meshPiece'
import { flattenMesh } from '../src/pattern/flatten'
import type { Vec3 } from '../src/geometry/vec'

it('q1', () => {
  const who = (process.env.WHO || 'toony:cat').split(',')
  const re = new RegExp(process.env.NAME || 'Muzzle side')
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const key = `${style}:${pr.id}`
      if (!who.includes(key)) continue
      const d = structuredClone(pr.design)
      if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
      const model = designHead(d)
      const regions = buildRegions(model, d)
      const rim: Vec3[] = []
      const N = model.noseRim.length - 1
      for (let i = 0; i <= N; i++) rim.push(model.point(model.noseRim[i], (Math.PI * i) / N))
      const lip: Vec3[] = model.lip.params.map((q) => model.point(q.z, q.theta))
      const dTo = (set: Vec3[], p: Vec3) => {
        let m = Infinity
        for (const q of set) m = Math.min(m, Math.hypot(Math.abs(p[0]) - q[0], p[1] - q[1], p[2] - q[2]))
        return m
      }
      const h = d.params.foamThickness / 2
      const surf = (foam: boolean): ParamSurface =>
        foam
          ? {
              eval: (u, v) => {
                const z = model.zOfV(v)
                const p = model.foamPoint(z, u)
                const n = model.foamNormal(z, u)
                return [p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h]
              },
              orientation: 1,
            }
          : { eval: (u, v) => model.evalUV(u, v), orientation: 1 }
      lines.push(`== ${key}  zFront ${model.zFront.toFixed(1)} zNose ${model.zNose.toFixed(1)} noseY ${model.noseY.toFixed(1)}`)
      for (const [group, list] of [['fur', regions.fur], ['foam', regions.foam]] as const) {
        for (const r of list) {
          const nm = group === 'foam' ? r.panelName : r.name
          if (!re.test(nm) || r.side === 'R') continue
          r.geom.forEach((poly, idx) => {
            const pm = meshPolygon(surf(group === 'foam'), poly, { boundary: 4, interior: 8 })
            if (pm.mesh.triangles.length < 4 || !pm.rings.length) return
            const flat = flattenMesh(pm.mesh, pm.rings[0], 25)
            const P = pm.mesh.positions
            const tri = pm.mesh.triangles
            const areas = tri.map(([i, j, k]) => {
              const a = P[i], b = P[j], c = P[k]
              const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
              const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
              return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
            })
            const total = areas.reduce((a, b) => a + b, 0)
            const order = Array.from(flat.triStretch.keys()).sort((a, b) => flat.triStretch[b] - flat.triStretch[a])
            let acc = 0
            let p97 = 0
            const hot: { c: Vec3; s: number; a: number; uv: [number, number] }[] = []
            for (const t of order) {
              acc += areas[t]
              const [i, j, k] = tri[t]
              const c: Vec3 = [(P[i][0] + P[j][0] + P[k][0]) / 3, (P[i][1] + P[j][1] + P[k][1]) / 3, (P[i][2] + P[j][2] + P[k][2]) / 3]
              const uv: [number, number] = [(pm.param[i][0] + pm.param[j][0] + pm.param[k][0]) / 3, (pm.param[i][1] + pm.param[j][1] + pm.param[k][1]) / 3]
              if (acc <= 0.06 * total) hot.push({ c, s: flat.triStretch[t], a: areas[t], uv })
              if (acc >= 0.03 * total && !p97) p97 = flat.triStretch[t]
            }
            lines.push(`${group} ${nm} #${idx}: area ${total.toFixed(0)} p97 ${p97.toFixed(3)} max ${flat.triStretch[order[0]].toFixed(3)} tris ${tri.length}`)
            // bounding box of the piece
            let bb = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]
            for (const q of P) bb = [Math.min(bb[0], q[0]), Math.max(bb[1], q[0]), Math.min(bb[2], q[1]), Math.max(bb[3], q[1]), Math.min(bb[4], q[2]), Math.max(bb[5], q[2])]
            lines.push(`   bbox x ${bb[0].toFixed(0)}..${bb[1].toFixed(0)} y ${bb[2].toFixed(0)}..${bb[3].toFixed(0)} z ${bb[4].toFixed(0)}..${bb[5].toFixed(0)}`)
            if (process.env.BINS) {
              // mean / max stretch by distance to the lip line and by x
              const bins: Record<string, { n: number; a: number; s: number; m: number }> = {}
              tri.forEach(([i, j, k], t) => {
                const c: Vec3 = [(P[i][0] + P[j][0] + P[k][0]) / 3, (P[i][1] + P[j][1] + P[k][1]) / 3, (P[i][2] + P[j][2] + P[k][2]) / 3]
                const dl = dTo(lip, c)
                const key = `dLip ${String(Math.min(5, Math.floor(dl / 4)) * 4).padStart(2)}+ x ${String(Math.floor(c[0] / 8) * 8).padStart(3)}`
                const b = (bins[key] ??= { n: 0, a: 0, s: 0, m: 0 })
                b.n++
                b.a += areas[t]
                b.s += areas[t] * flat.triStretch[t]
                b.m = Math.max(b.m, flat.triStretch[t])
              })
              for (const key of Object.keys(bins).sort()) {
                const b = bins[key]
                lines.push(`   ${key}: n ${String(b.n).padStart(3)} area ${b.a.toFixed(0).padStart(5)} mean ${(b.s / b.a).toFixed(3)} max ${b.m.toFixed(3)}`)
              }
            }
            for (const hq of hot.slice(0, +(process.env.HOT || 14))) {
              lines.push(`   hot s ${hq.s.toFixed(3)} a ${hq.a.toFixed(1)} at x ${hq.c[0].toFixed(1)} y ${hq.c[1].toFixed(1)} z ${hq.c[2].toFixed(1)} (u ${hq.uv[0].toFixed(3)} v ${hq.uv[1].toFixed(4)})  dNose ${dTo(rim, hq.c).toFixed(1)} dLip ${dTo(lip, hq.c).toFixed(1)}`)
            }
          })
        }
      }
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
