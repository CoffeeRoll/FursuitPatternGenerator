/** Hull validity scan: rays whose inside is not all inside the volume (overhangs), lip crossing, cranium slope at the muzzle.
 *   OUT=/abs/file.txt WHO=toony:ferret KEY=muzzleVertical VALS=-50,-60 npx vitest run tests/_valid.test.ts */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

function segCross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 * o2 < -1e-9 && o3 * o4 < -1e-9
}

it('valid', { timeout: 600000 }, () => {
  const out: string[] = []
  const whoEnv = process.env.WHO || 'toony:ferret'
  const who: string[] = []
  if (whoEnv === 'all') for (const st of ['toony', 'realistic'] as const) for (const p of loadStyledPresets(st)) who.push(`${st}:${p.id}`)
  else who.push(...whoEnv.split(','))
  const key = process.env.KEY || 'muzzleVertical'
  const vals = (process.env.VALS || '-50,-70,-90,-110').split(',').map(Number)
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    for (const val of vals) {
      const design = structuredClone(pr.design)
      ;(design.params as unknown as Record<string, number>)[key] = val
      const model = designHead(design)
      const any = model as unknown as Record<string, any>
      const lipL = model.lip.params.map((q) => model.point(q.z, q.theta))
      const fs = model.lip.frontStart
      const a2 = lipL.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
      let crossed = ''
      for (let i = 0; i + 1 < a2.length && !crossed; i++) for (let j = i + 2; j + 1 < a2.length; j++) {
        if ((i < fs) !== (j < fs) || (i + 1 < fs) !== (j + 1 < fs)) continue
        if (segCross(a2[i], a2[i + 1], a2[j], a2[j + 1])) { crossed = `${i}x${j}`; break }
      }
      // overhangs: along each ray from the slice centre to the hull, is any point outside the volume?
      let bad = 0
      let worst = 0
      let n = 0
      const z0 = Math.min(model.zMouthCorner, any.zFace) - 30
      for (let z = model.zFront - 0.5; z > z0; z -= 2) {
        const { cy } = any.guides(any.wOfZ(z))
        for (let j = 0; j <= 60; j++) {
          const th = (Math.PI * j) / 60
          const h = any.hull(z, th)
          n++
          let mx = 0
          for (let k = 1; k < 20; k++) {
            const t = k / 20
            const f = any.sculpt(h[0] * t, cy + (h[1] - cy) * t, z)
            if (f > mx) mx = f
          }
          if (mx > 0.5) bad++
          if (mx > worst) worst = mx
        }
      }
      const zc = (y: number) => any.marchZ((x: number, yy: number, z: number) => any.cran(x, yy, z), 0, y, any.C + 50, -1) ?? NaN
      const slope = (zc(any.ycm + 2) - zc(any.ycm - 2)) / 4
      const yb = any.ycm - any.hm0
      out.push(`${w} ${key}=${val}: crossed=${(crossed || 'no').padEnd(6)} overhang rays ${bad}/${n} worst ${worst.toFixed(1)}  B=${any.B} C=${any.C} ycm=${any.ycm.toFixed(0)} ycm/B=${(any.ycm / any.B).toFixed(2)} hm0=${any.hm0} yb/B=${(yb / any.B).toFixed(2)} cranSlope=${slope.toFixed(2)} zFace=${any.zFace.toFixed(0)} zc(yb)=${zc(yb).toFixed(0)} zc(yt)=${zc(any.ycm + any.hm0).toFixed(0)} muzLen=${any.muzLen.toFixed(0)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/valid.txt', out.join('\n') + '\n')
})
