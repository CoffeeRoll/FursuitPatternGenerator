// Critic scratch: moving jaw opened. Times the moving-jaw build steps and measures, looking straight at the
// face (parallel rays along -z), how much of the mouth opening shows no lining at all.
//   OUT=/abs/file.json [BASES=toony:base,toony:cat] [OPEN=25] npx vitest run tests/_crit5.test.ts
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildMouthParts } from '../src/render/mouthGeometry'
import { buildSplitHead, poseMesh } from '../src/render/splitHead'

interface Mesh {
  positions: Float32Array
  indices: Uint32Array
}
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]
const r1 = (x: number) => Math.round(x * 10) / 10

it('jaw', () => {
  const out: Record<string, unknown> = {}
  const want = process.env.BASES ? process.env.BASES.split(',') : null
  const openDeg = Number(process.env.OPEN ?? 25)
  const angle = (openDeg * Math.PI) / 180
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const id = `${style}:${pr.id}`
      if (want && !want.includes(id)) continue
      const design = structuredClone(pr.design)
      design.features.movingJaw = true
      try {
        const model = designHead(design)
        const tR: number[] = []
        const tM: number[] = []
        const tS: number[] = []
        let regions = buildRegions(model, design)
        let mouth = buildMouth(model, regions)
        let parts = buildMouthParts(model, mouth, design)
        let split = buildSplitHead(model, regions, mouth)!
        for (let k = 0; k < 3; k++) {
          let t0 = performance.now()
          regions = buildRegions(model, design)
          tR.push(performance.now() - t0)
          t0 = performance.now()
          mouth = buildMouth(model, regions)
          parts = buildMouthParts(model, mouth, design)
          tM.push(performance.now() - t0)
          t0 = performance.now()
          split = buildSplitHead(model, regions, mouth)!
          tS.push(performance.now() - t0)
        }
        const last = mouth.lip.length - 1
        const corner = mouth.lip[0]
        const front = mouth.lip[last]
        const weights = (split as unknown as { upperWeights?: Float32Array }).upperWeights
        const upper = poseMesh(split.upper, mouth.hinge, angle, weights) as Mesh
        const jaw = poseMesh(split.jaw, mouth.hinge, angle) as Mesh
        const posedParts = parts.map((p) => (p.jaw ? poseMesh(p.mesh, mouth.hinge, angle) : p.mesh) as Mesh)

        // raster: nearest surface seen from the front (largest z) per 1 mm cell
        const cell = 1
        const X0 = -100
        const Y0 = corner[1] - 110
        const nx = 201
        const ny = 171
        const zb = new Float32Array(nx * ny).fill(-Infinity)
        const kb = new Int8Array(nx * ny) // 0 nothing, 1 fur outside, 2 inside of the fur shell, 3 lining / teeth / tongue
        const raster = (m: Mesh, fur: number, sign: number) => {
          const P = m.positions
          const I = m.indices
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 3
            const b = I[t + 1] * 3
            const c = I[t + 2] * 3
            const ax = P[a], ay = P[a + 1], az = P[a + 2]
            const bx = P[b], by = P[b + 1], bz = P[b + 2]
            const cx = P[c], cy = P[c + 1], cz = P[c + 2]
            const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if (Math.abs(area) < 1e-9) continue
            const gx0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - X0) / cell))
            const gx1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - X0) / cell))
            const gy0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - Y0) / cell))
            const gy1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - Y0) / cell))
            for (let gy = gy0; gy <= gy1; gy++)
              for (let gx = gx0; gx <= gx1; gx++) {
                const px = X0 + gx * cell
                const py = Y0 + gy * cell
                const w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area
                const w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area
                const w2 = 1 - w0 - w1
                if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
                const z = w0 * az + w1 * bz + w2 * cz
                const k = gy * nx + gx
                if (z > zb[k]) {
                  zb[k] = z
                  kb[k] = fur === 1 ? (area * sign > 0 ? 1 : 2) : fur === 2 ? (area * sign > 0 ? 5 : 4) : 3
                }
              }
          }
        }
        // which winding faces out: on the closed head every nearest surface is the outside
        let pos = 0
        let neg = 0
        {
          const P = split.upper.positions
          const I = split.upper.indices
          for (let t = 0; t < I.length; t += 3) {
            const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
            const area = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1])
            const zc = (P[a + 2] + P[b + 2] + P[c + 2]) / 3
            if (zc > corner[2]) {
              if (area > 0) pos++
              else neg++
            }
          }
        }
        const sign = pos >= neg ? 1 : -1
        raster(upper, 1, sign)
        raster(jaw, 2, sign)
        for (const p of posedParts) raster(p, 0, sign)

        // the mouth opening: cells of a column that lie between fur above and fur below
        const xLim = Math.abs(corner[0]) - 3
        let seeThrough = 0
        let inside = 0
        let lined = 0
        let gapAt0 = 0
        let widest = 0
        const rowsOpen = new Int32Array(ny)
        for (let gx = 0; gx < nx; gx++) {
          const x = X0 + gx * cell
          if (Math.abs(x) > xLim) continue
          let top = -1
          let bot = -1
          for (let gy = 0; gy < ny; gy++) if (kb[gy * nx + gx] === 1 || kb[gy * nx + gx] === 5) { bot = gy; break }
          for (let gy = ny - 1; gy >= 0; gy--) if (kb[gy * nx + gx] === 1 || kb[gy * nx + gx] === 5) { top = gy; break }
          if (top < 0 || bot < 0) continue
          let run = 0
          let colGap = 0
          for (let gy = bot; gy <= top; gy++) {
            const k = kb[gy * nx + gx]
            if (k === 0) seeThrough++
            else if (k === 2 || k === 4) inside++
            else if (k === 3) lined++
            if (k === 0 || k === 2 || k === 4) {
              run++
              rowsOpen[gy]++
              colGap = Math.max(colGap, run)
            } else run = 0
          }
          if (x === 0) gapAt0 = colGap
          widest = Math.max(widest, colGap)
        }
        let rowMax = 0
        for (let gy = 0; gy < ny; gy++) rowMax = Math.max(rowMax, rowsOpen[gy])
        // a small picture of the opening: '#' fur, '.' lining, ' ' nothing behind, 'o' inside of the shell
        const pic: string[] = []
        for (let gy = ny - 1; gy >= 0; gy -= 3) {
          let s = ''
          for (let gx = 20; gx < nx - 20; gx += 2) s += ' #o.j='[kb[gy * nx + gx]]
          if (/[.oj]/.test(s) || pic.length) pic.push(s + ' y=' + Math.round(Y0 + gy * cell))
          if (pic.length > 44) break
        }

        const lipPts: number[][] = []
        for (let i = 0; i <= last; i += Math.max(1, Math.round(last / 16))) lipPts.push([i, ...mouth.lip[i].map(r1), r1(mouth.sag[i])])
        const colZ = (x: number) => {
          const gx = Math.round((x - X0) / cell)
          const rows: string[] = []
          for (let gy = ny - 1; gy >= 0; gy -= 4) {
            const k = gy * nx + gx
            if (kb[k] !== 0) rows.push(`${Math.round(Y0 + gy * cell)}:${' #o.j='[kb[k]]}${Math.round(zb[k])}`)
          }
          return rows.join(' ')
        }
        ;(out as Record<string, unknown>)[id + ' detail'] = { lipPts, col0: colZ(0), col30: colZ(30), col50: colZ(50) }
        out[id] = {
          ms: { regions: r1(med(tR)), mouth: r1(med(tM)), split: r1(med(tS)) },
          tris: { upper: split.upper.indices.length / 3, jaw: split.jaw.indices.length / 3 },
          verts: { upper: split.upper.positions.length / 3, jaw: split.jaw.positions.length / 3 },
          lip: { corner: corner.map(r1), front: front.map(r1), maxY: r1(Math.max(...mouth.lip.map((q) => q[1]))), hinge: [r1(mouth.hinge.y), r1(mouth.hinge.z)] },
          openDeg,
          opening: { linedMm2: lined, nothingMm2: seeThrough, insideShellMm2: inside, unlinedShare: r1((100 * (seeThrough + inside)) / Math.max(1, seeThrough + inside + lined)) / 100, tallestUnlinedMm: widest, unlinedAtCentreMm: gapAt0, widestUnlinedRowMm: rowMax },
          pic,
        }
      } catch (e) {
        out[id] = { error: (e as Error).message.slice(0, 200) }
      }
    }
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 1))
}, 3000000)
