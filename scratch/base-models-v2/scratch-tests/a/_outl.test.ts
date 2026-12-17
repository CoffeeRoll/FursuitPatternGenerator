/** Nose outline as seen from the front, along its own normal and from above (JSON for plotting). */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('outl', () => {
  const res: Record<string, unknown> = {}
  const who = (process.env.WHO || 'toony:ferret').split(',')
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, over)
    const model = designHead(design)
    const F = model.noseFrame
    const pts = model.noseOutline.map((q) => model.point(q.z, q.theta))
    const fr = pts.map((p) => {
      const d = [p[0] - F.origin[0], p[1] - F.origin[1], p[2] - F.origin[2]]
      return [p[0], d[1] * F.up[1] + d[2] * F.up[2], d[1] * F.normal[1] + d[2] * F.normal[2]]
    })
    // silhouette of the snout seen from the front near the nose: highest y over z for each x
    const sil: number[][] = []
    for (let i = 0; i <= 40; i++) {
      const x = (i / 40) * 1.6 * F.halfWidth
      let best = -Infinity
      for (let k = 0; k <= 200; k++) {
        const z = model.zFront - 0.01 - k * 0.4
        // top half: find theta with point.x = x by bisection
        let lo = 0, hi = Math.PI / 2
        for (let it2 = 0; it2 < 24; it2++) {
          const mid = (lo + hi) / 2
          if (model.point(z, mid)[0] < x) lo = mid
          else hi = mid
        }
        const p = model.point(z, (lo + hi) / 2)
        if (Math.abs(p[0] - x) < 0.3) best = Math.max(best, p[1])
      }
      sil.push([x, best])
    }
    res[w] = { xyz: pts, frame: fr, halfW: F.halfWidth, halfH: F.halfHeight, sil, oy: F.origin[1], oz: F.origin[2] }
  }
  writeFileSync(process.env.OUT || '/tmp/outl.json', JSON.stringify(res))
})
