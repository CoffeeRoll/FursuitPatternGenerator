import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

// Where are the folds near the lip line? Prints the quads (within 24 mm of the lip line, off the
// nose) whose normal differs from a neighbour's by more than MIN degrees.
//   OUT=<file> WHO=toony:cat PARAMS='{"nosePosition":0}' MIN=40 npx vitest run tests/_fold.test.ts
test('folds', () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  const MIN = Number(process.env.MIN ?? 40)
  for (const w of who) {
    const [st, id] = w.split(':') as ['toony' | 'realistic', string]
    const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
    if (process.env.PARAMS) Object.assign(design.params, JSON.parse(process.env.PARAMS))
    const model = designHead(design) as any
    const geo = buildHeadMesh(model) as any
    const pos = geo.positions as Float32Array
    const uv = geo.uvs as Float32Array
    const cols = 201
    const rows = pos.length / 3 / cols
    const P = (j: number, i: number): [number, number, number] => [pos[(j * cols + i) * 3], pos[(j * cols + i) * 3 + 1], pos[(j * cols + i) * 3 + 2]]
    const lip: [number, number, number][] = []
    for (const q of model.lip.params) {
      const p = model.point(q.z, q.theta)
      lip.push([p[0], p[1], p[2]], [-p[0], p[1], p[2]])
    }
    const nearLip = (p: number[]) => {
      let d2 = Infinity
      for (const l of lip) d2 = Math.min(d2, (l[0] - p[0]) ** 2 + (l[1] - p[1]) ** 2 + (l[2] - p[2]) ** 2)
      return Math.sqrt(d2)
    }
    const qn = new Float32Array((rows - 1) * (cols - 1) * 3)
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = P(j, i), b = P(j, i + 1), c = P(j + 1, i), d = P(j + 1, i + 1)
        const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const l = Math.hypot(n[0], n[1], n[2]) || 1
        const k = (j * (cols - 1) + i) * 3
        qn[k] = n[0] / l; qn[k + 1] = n[1] / l; qn[k + 2] = n[2] / l
      }
    const ang = (k0: number, k1: number) => (Math.acos(Math.max(-1, Math.min(1, qn[k0] * qn[k1] + qn[k0 + 1] * qn[k1 + 1] + qn[k0 + 2] * qn[k1 + 2]))) * 180) / Math.PI
    const hits: { a: number; s: string }[] = []
    for (let j = 0; j < rows - 2; j++)
      for (let i = 0; i < cols - 2; i++) {
        const p = P(j, i)
        if (p[0] < -1) continue
        const k = (j * (cols - 1) + i) * 3
        const a = Math.max(ang(k, k + 3), ang(k, k + (cols - 1) * 3))
        if (a < MIN) continue
        const dl = nearLip(p)
        if (dl > 24) continue
        const g = model.noseGauge(p)
        const f = (x: number) => x.toFixed(1)
        hits.push({ a, s: `  ${f(a)} deg  row ${j} col ${i}  v=${uv[(j * cols + i) * 2 + 1].toFixed(4)}  x=${f(p[0])} y=${f(p[1])} z=${f(p[2])}  lip ${f(dl)} mm  noseGauge ${g.toFixed(2)}  next-in-row dist ${f(Math.hypot(...P(j, i + 1).map((c, t) => c - p[t])))}  next-row dist ${f(Math.hypot(...P(j + 1, i).map((c, t) => c - p[t])))}` })
      }
    hits.sort((x, y) => y.a - x.a)
    const n = model.nosePad
    lines.push(`${w} ${process.env.PARAMS ?? ''}: ${hits.length} quads over ${MIN} deg | zFront ${model.zFront.toFixed(1)} | pad W=${n.W.toFixed(1)} H=${n.H.toFixed(1)} T=${n.T.toFixed(1)} yLow=${n.yLow.toFixed(1)} | lip centre y=${lip[lip.length - 1][1].toFixed(1)} z=${lip[lip.length - 1][2].toFixed(1)}`)
    for (const h of hits.slice(0, Number(process.env.TOP ?? 14))) lines.push(h.s)
  }
  writeFileSync(process.env.OUT ?? '/tmp/fold.txt', lines.join('\n') + '\n')
})
