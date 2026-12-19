import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, pointInPoly } from '../src/model/regions'
import { ACROSS, ON_SEAM, SeamLineIndex, colourSeams, colourSeamsOf, describeColourSeam, headFurPieces, layoutSeamLines, runsAlong } from '../src/model/colourSeams'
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

function pieceKeyAt(pieces: ReturnType<typeof headFurPieces>, u: number, v: number): string | null {
  if (u > Math.PI) u -= 2 * Math.PI
  else if (u < -Math.PI) u += 2 * Math.PI
  for (const p of pieces) if (pointInPoly(u, v, p.poly)) return p.key
  return null
}

/** The nearest piece on each side of a short stretch of line from a to b, at its middle. */
function sides(pieces: ReturnType<typeof headFurPieces>, a: UV, b: UV): [string | null, string | null] {
  const mu = (a[0] + b[0]) / 2
  const mv = (a[1] + b[1]) / 2
  const l = Math.hypot(b[0] - a[0], b[1] - a[1])
  const nu = -(b[1] - a[1]) / l
  const nv = (b[0] - a[0]) / l
  const look = (sign: number) => {
    for (const d of ACROSS) {
      const key = pieceKeyAt(pieces, mu + sign * nu * d, mv + sign * nv * d)
      if (key) return key
    }
    return null
  }
  return [look(1), look(-1)]
}

describe('the Seams view draws exactly the fur pieces of the pattern', () => {
  it.each(presets)('%s: every boundary between two fur pieces is drawn once, and every drawn line is one', (_name, design) => {
    const regions = buildRegions(designHead(design), design)
    const pieces = headFurPieces(regions)
    const seams = colourSeams(regions)
    const layout = new SeamLineIndex(layoutSeamLines(regions.furSeams))
    // The colour seams between each pair of pieces.
    const pairKey = (a: string, b: string) => [a, b].sort().join(' | ')
    const colour = new Map<string, SeamLineIndex>()
    for (const key of new Set(seams.map((s) => pairKey(...s.pieces))))
      colour.set(key, new SeamLineIndex(seams.filter((s) => pairKey(...s.pieces) === key).map((s) => s.pts)))

    // 1. Every stretch of a piece's outline with another piece across it is on exactly one drawn
    //    line: a layout seam, or a colour seam between the same two pieces. (A colour seam of a
    //    third piece may run close by where it meets a layout seam at a shallow angle.)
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
          const len = Math.hypot(b[0] - a[0], b[1] - a[1])
          const own = colour.get(pairKey(p.key, other))
          const n = (runsAlong(layout, a, b) ? 1 : 0) + (own && runsAlong(own, a, b) ? 1 : 0)
          const where = `${p.key} | ${other} at ${mu.toFixed(3)},${mv.toFixed(3)} (length ${len.toFixed(4)})`
          if (n === 0) missed.push(where)
          // A very short edge where a colour seam ends on a layout seam is near both lines.
          if (n > 1 && len > 4 * ON_SEAM) twice.push(where)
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

describe('the card of a colour seam', () => {
  it('names the marking it is the edge of, and centre seams say the two sides are sewn there', () => {
    const design = loadStyledPresets('toony').find((p) => p.id === 'raccoon')!.design
    const regions = buildRegions(designHead(design), design)
    const seams = colourSeamsOf(regions)
    expect(colourSeamsOf(regions)).toBe(seams)
    const mask = design.markings.find((m) => m.enabled && /mask/i.test(m.name))!
    const edge = seams.find((s) => s.kind === 'colour' && describeColourSeam(s).marking?.id === mask.id)!
    expect(edge).toBeTruthy()
    const card = describeColourSeam(edge)
    expect(card.text).toContain(`Edge of the ${mask.name} marking. It is sewn like any seam. Shape it with the marking's settings.`)
    const centre = seams.find((s) => s.kind === 'centre')!
    expect(describeColourSeam(centre).title).toBe('Centre seam')
    expect(describeColourSeam(centre).marking).toBeNull()
  })
})
