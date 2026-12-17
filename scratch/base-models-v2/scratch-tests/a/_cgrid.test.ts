/** Height of the sculpted snout above the nose frame on a grid (JSON, for trying outline shapes offline). */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('cgrid', () => {
  const res: Record<string, unknown> = {}
  const who = (process.env.WHO || 'toony:ferret').split(',')
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, over)
    const model = designHead(design)
    const M = model as unknown as Record<string, any>
    const N = M.nose
    const f = (x: number, y: number, z: number) => M.sculpt(x, y, z)
    const NA = 40, NB = 80
    const a1 = 1.5 * N.halfW
    const b0 = N.bLo - 0.6 * N.halfH, b1 = N.bHi + 0.6 * N.halfH
    const grid: (number | null)[][] = []
    for (let j = 0; j <= NB; j++) {
      const b = b0 + ((b1 - b0) * j) / NB
      const row: (number | null)[] = []
      for (let i = 0; i <= NA; i++) {
        const a = (a1 * i) / NA
        const t = M.march(f, a, N.oy + b * N.ty + N.far * N.ny, N.oz + b * N.tz + N.far * N.nz, 0, -N.ny, -N.nz, 2 * N.far)
        row.push(t === null ? null : +(N.far - t).toFixed(3))
      }
      grid.push(row)
    }
    res[w] = { a1, b0, b1, NA, NB, grid, nose: N, tilt: design.params.noseTilt, rim: M.noseRim, shape: design.params.noseShape }
  }
  writeFileSync(process.env.OUT || '/tmp/cgrid.json', JSON.stringify(res))
})
