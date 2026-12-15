import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { buildRegions, evaluateFurSeams } from '../src/model/regions'
import { sanitizeDesign } from '../src/model/design'
import { polyAt } from '../src/model/furSeams'
import { loadPresets } from './presetLoader'
/** Random seam layouts on every preset: the seams always resolve into pieces. */
it('resolves random fur seam layouts', () => {
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let fails = 0,
    total = 0,
    dang = 0
  const ids = ['stop', 'muzzleBack', 'topStrip', 'side', 'muzzleTop', 'jawBack', 'eyeLine', 'mouth']
  for (const { design } of loadPresets()) {
    for (let k = 0; k < 4; k++) {
      const d0 = { ...design, features: { ...design.features, movingJaw: rnd() < 0.3 } }
      const model = new HeadModel(d0.params)
      const lay = evaluateFurSeams(model, d0)
      const seams = []
      const edits: Record<string, unknown> = {}
      for (const id of ids)
        if (rnd() < 0.25)
          edits[id] =
            rnd() < 0.4
              ? { hidden: true }
              : {
                  offsets: [
                    [rnd() * 0.3 - 0.15, rnd() * 0.06 - 0.03],
                    [rnd() * 0.3 - 0.15, rnd() * 0.06 - 0.03],
                    [0, 0],
                  ],
                }
      const n = Math.floor(rnd() * 4)
      for (let i = 0; i < n; i++) {
        const t1 = ids[Math.floor(rnd() * 6)],
          t2 = ids[Math.floor(rnd() * 6)]
        const s1 = lay.byId.get(t1),
          s2 = lay.byId.get(t2)
        if (!s1 || !s2) continue
        const ta = rnd(),
          tb = rnd()
        const a = polyAt(s1.pts, ta),
          b = polyAt(s2.pts, tb)
        const mid: [number, number] = [(a[0] + b[0]) / 2 + rnd() * 0.4 - 0.2, (a[1] + b[1]) / 2 + rnd() * 0.1 - 0.05]
        if (rnd() < 0.2) {
          const c: [number, number] = [0.3 + rnd() * 2.4, 0.1 + rnd() * 0.8]
          seams.push({
            id: 'p' + i,
            points: [0, 1, 2, 3, 4].map((j) => [c[0] + 0.15 * Math.cos(j * 1.25), c[1] + 0.05 * Math.sin(j * 1.25)]),
            mirror: rnd() < 0.7,
            closed: true,
          })
        } else
          seams.push({
            id: 'c' + i,
            points: [a, mid, b],
            mirror: rnd() < 0.7,
            start: { seam: t1, t: ta },
            end: rnd() < 0.85 ? { seam: t2, t: tb } : null,
          })
      }
      const d = sanitizeDesign({ ...d0, furLayout: { edits, seams, fills: [] } })
      total++
      try {
        const r = buildRegions(model, d)
        if (r.furLayoutFailed) fails++
        if (r.danglingSeams.length) dang++
      } catch {
        fails++
      }
    }
  }
  expect(total).toBeGreaterThan(30)
  expect(fails).toBe(0)
  expect(dang).toBeGreaterThan(0)
}, 600000)
