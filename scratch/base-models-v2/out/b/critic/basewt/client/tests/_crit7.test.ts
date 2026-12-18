// Critic scratch: does the moving-jaw mesh keep to its side of the lip line at the front? (rest pose)
//   OUT=/abs/file.json [BASES=...] npx vitest run tests/_crit7.test.ts
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead } from '../src/render/splitHead'

const r1 = (x: number) => Math.round(x * 10) / 10

it('jawmesh', () => {
  const out: Record<string, unknown> = {}
  const want = process.env.BASES ? process.env.BASES.split(',') : null
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const id = `${style}:${pr.id}`
      if (want && !want.includes(id)) continue
      const design = structuredClone(pr.design)
      design.features.movingJaw = true
      try {
        const model = designHead(design)
        const regions = buildRegions(model, design)
        const mouth = buildMouth(model, regions)
        const split = buildSplitHead(model, regions, mouth)!
        // front part of the lip line: from where x starts to fall steadily to the centre
        const lip = mouth.lip
        let i0 = 0
        for (let i = 0; i < lip.length; i++) if (lip[i][1] >= lip[i0][1]) i0 = i // highest sample on the way from the corner
        let iTop = 0
        for (let i = 0; i < lip.length - 6; i++) if (lip[i][1] > lip[iTop][1]) iTop = i
        const pts = lip.slice(iTop).map((q) => [q[0], q[1], q[2]])
        const xMax = pts[0][0] - 2
        const zMin = pts[0][2]
        const lipAt = (x: number): [number, number] => {
          for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1]
            if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
              const t = (x - a[0]) / (b[0] - a[0])
              return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
            }
          }
          return [pts[pts.length - 1][1], pts[pts.length - 1][2]]
        }
        const scan = (m: { positions: Float32Array; indices: Uint32Array }, wrongSide: 1 | -1) => {
          const P = m.positions, I = m.indices
          let n = 0, area = 0, worst = 0, edgeMax = 0, longest = 0, behind = 0
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
            const cx = (P[a] + P[b] + P[c]) / 3, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3
            if (cz < zMin) continue
            const e = Math.max(
              Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]),
              Math.hypot(P[b] - P[c], P[b + 1] - P[c + 1], P[b + 2] - P[c + 2]),
              Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]),
            )
            longest = Math.max(longest, e)
            if (Math.abs(cx) > xMax) continue
            const [ly, lz] = lipAt(Math.abs(cx))
            const off = (cy - ly) * wrongSide
            if (off > 2) {
              const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
              const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
              area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
              n++
              worst = Math.max(worst, off)
              edgeMax = Math.max(edgeMax, e)
              behind = Math.max(behind, lz - cz)
            }
          }
          return { tris: n, areaMm2: Math.round(area), worstMm: r1(worst), longestEdgeOfThoseMm: r1(edgeMax), deepestBehindLipMm: r1(behind), longestFrontEdgeMm: r1(longest) }
        }
        out[id] = {
          lipTop: pts[0].map(r1),
          jawAboveLip: scan(split.jaw, 1),
          upperBelowLip: scan(split.upper, -1),
        }
      } catch (e) {
        out[id] = { error: (e as Error).message.slice(0, 200) }
      }
    }
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 1))
}, 3000000)
