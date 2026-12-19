import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, pointInPoly } from '../src/model/regions'
import { ON_SEAM, SeamLineIndex, colourSeams, headFurPieces, layoutSeamLines } from '../src/model/colourSeams'
import type { UV } from '../src/model/furSeams'
import { loadStyledPresets } from './presetLoader'

/**
 * In the Seams view every line on the fur is a seam of the pattern and every outlined area is one
 * piece: the layout seams plus the colour (and centre) seams are exactly the boundaries between the
 * fur pieces the pattern cuts from the head (one per polygon of each fur region).
 */

const presets: [string, Design][] = (['toony', 'realistic'] as const).flatMap((style) =>
  loadStyledPresets(style).map((p) => [`${style}/${p.id}`, p.design] as [string, Design]),
)

const STEP = 2.5e-3

function pieceKeyAt(pieces: ReturnType<typeof headFurPieces>, u: number, v: number): string | null {
  if (u > Math.PI) u -= 2 * Math.PI
  else if (u < -Math.PI) u += 2 * Math.PI
  for (const p of pieces) if (pointInPoly(u, v, p.poly)) return p.key
  return null
}

/** The pieces on the two sides of a short stretch of line from a to b, at its middle. */
function sides(pieces: ReturnType<typeof headFurPieces>, a: UV, b: UV): [string | null, string | null] {
  const mu = (a[0] + b[0]) / 2
  const mv = (a[1] + b[1]) / 2
  const l = Math.hypot(b[0] - a[0], b[1] - a[1])
  const nu = (-(b[1] - a[1]) / l) * STEP
  const nv = ((b[0] - a[0]) / l) * STEP
  return [pieceKeyAt(pieces, mu + nu, mv + nv), pieceKeyAt(pieces, mu - nu, mv - nv)]
}

/** On a line of the index, counting u = pi and u = -pi as the same line (the bottom centre). */
const near = (index: SeamLineIndex, u: number, v: number) =>
  [u, u + 2 * Math.PI, u - 2 * Math.PI].some((x) => index.distance(x, v) < Infinity)

/** The edge from a to b runs along a line of the index (not just touching it at a junction). */
const along = (index: SeamLineIndex, a: UV, b: UV) =>
  [0.25, 0.5, 0.75].every((t) => near(index, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))

describe('the Seams view draws exactly the fur pieces of the pattern', () => {
  it.each(presets)('%s: every boundary between two fur pieces is drawn once, and every drawn line is one', (_name, design) => {
    const regions = buildRegions(designHead(design), design)
    const pieces = headFurPieces(regions)
    const seams = colourSeams(regions)
    const layout = new SeamLineIndex(layoutSeamLines(regions.furSeams))
    const colour = new SeamLineIndex(seams.map((s) => s.pts))

    // 1. Every stretch of a piece's outline with another piece across it is on exactly one drawn line.
    const missed: string[] = []
    const twice: string[] = []
    for (const p of pieces)
      for (const ring of p.poly)
        for (let i = 1; i < ring.length; i++) {
          const a = ring[i - 1] as UV
          const b = ring[i] as UV
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue
          const [s1, s2] = sides(pieces, a, b)
          const other = s1 === p.key ? s2 : s2 === p.key ? s1 : null
          if (!other || other === p.key) continue
          const mu = (a[0] + b[0]) / 2
          const mv = (a[1] + b[1]) / 2
          const n = (along(layout, a, b) ? 1 : 0) + (along(colour, a, b) ? 1 : 0)
          if (n === 0) missed.push(`${p.key} | ${other} at ${mu.toFixed(3)},${mv.toFixed(3)}`)
          if (n > 1) twice.push(`${p.key} | ${other} at ${mu.toFixed(3)},${mv.toFixed(3)}`)
        }
    expect(missed).toEqual([])
    expect(twice).toEqual([])

    // 2. Every colour seam runs between the two pieces it names, and is drawn once.
    const wrong: string[] = []
    for (const s of seams) {
      expect(s.pieces[0]).not.toBe(s.pieces[1])
      for (let i = 1; i < s.pts.length; i++) {
        const [a, b] = [s.pts[i - 1], s.pts[i]]
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue
        const got = sides(pieces, a, b)
        if (!(got.includes(s.pieces[0]) && got.includes(s.pieces[1]))) wrong.push(`${s.id} sides ${got.join(' / ')}`)
      }
    }
    expect(wrong).toEqual([])
    const ids = seams.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  }, 60_000)
})
