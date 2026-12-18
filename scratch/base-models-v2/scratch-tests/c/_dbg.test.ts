import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

it('dbg', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  for (const w of who) {
    const [style, key] = w.split(':')
    const list: any[] = (loadStyledPresets as any)(style)
    const pr = list.find((q: any) => q.id === key) ?? null
    out.push(`${w} preset keys: ${pr ? Object.keys(pr).join(',') : 'NOT FOUND; sample ' + JSON.stringify(list[0]).slice(0, 300)}`)
    if (!pr) continue
    const design = pr.design ?? pr
    const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
    const d2 = { ...design, params: { ...design.params, ...extra } }
    const model: any = designHead(d2)
    const nu = 200, nv = 170
    const m = buildHeadMesh(model, nu, nv)
    const P = m.positions
    const cols = nu + 1
    const pt = (i: number, j: number) => [P[(j * cols + i) * 3], P[(j * cols + i) * 3 + 1], P[(j * cols + i) * 3 + 2]]
    const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const nrm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
    out.push(`zFront ${model.zFront.toFixed(2)} zTip0 ${model.zTip0?.toFixed(2)} rTip ${model.rTip?.toFixed(2)} nose ${JSON.stringify(model.nose, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)}`)
    out.push('rows z: ' + Array.from({ length: 30 }, (_, j) => model.zOfV(j / nv).toFixed(2)).join(' '))
    // quad normals; report quads whose two triangles disagree strongly, or neighbours along v
    let n = 0
    for (let j = 1; j < 40 && n < 60; j++) {
      for (let i = 100; i <= 200 && n < 60; i++) {
        const a = pt(i, j), b = pt(i + 1 > nu ? 0 : i + 1, j), c = pt(i, j + 1), d = pt(i + 1 > nu ? 0 : i + 1, j + 1)
        const n1 = nrm(cross(sub(b, a), sub(d, a)))
        const n2 = nrm(cross(sub(d, a), sub(c, a)))
        const a2 = pt(i, j + 1), c2 = pt(i, j + 2), d2q = pt(i + 1 > nu ? 0 : i + 1, j + 2), b2 = d
        const n3 = nrm(cross(sub(b2, a2), sub(d2q, a2)))
        const dot12 = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]
        const dot13 = n1[0] * n3[0] + n1[1] * n3[1] + n1[2] * n3[2]
        if (dot12 < 0.3 || dot13 < 0.0) {
          n++
          out.push(`fold j=${j} i=${i} th=${(-180 + 360 * i / nu).toFixed(1)} a=${a.map((v) => v.toFixed(1))} c=${c.map((v) => v.toFixed(1))} c2=${c2.map((v) => v.toFixed(1))} dot12=${dot12.toFixed(2)} dot13=${dot13.toFixed(2)}`)
        }
      }
    }
    // profile along one meridian through the trouble: hull and point
    const th = +(process.env.TH ?? '2.4')
    for (let j = 0; j < 36; j++) {
      const z = model.zOfV(j / nv)
      const h = model.hull(z, th), q = model.point(z, th)
      out.push(`mer th=${th} j=${j} z=${z.toFixed(2)} hull=${h.map((v: number) => v.toFixed(2))} point=${q.map((v: number) => v.toFixed(2))}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/dbg.txt', out.join('\n'))
})
