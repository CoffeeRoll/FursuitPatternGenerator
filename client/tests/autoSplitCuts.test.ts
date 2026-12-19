import { describe, expect, it } from 'vitest'
import { autoCutLines, buildPattern, checkFurPieces } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

/**
 * The pattern cuts a fur piece by itself when it is too curved to lie flat (Pattern › Split pieces
 * that stretch). The seam check finds those cuts the same way, so the Seams view can draw them: on
 * every preset, the pieces the check says are cut are exactly the pieces the pattern cuts.
 */
describe('auto-split cuts in the seam check', () => {
  it('a cut line runs across the piece, once per stretch of the piece it crosses', () => {
    const square = [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] as [number, number][][]
    const [line, ...rest] = autoCutLines({ axis: 'u', at: 0.5, poly: square })
    expect(rest).toHaveLength(0)
    expect(line[0]).toEqual([0.5, 0])
    expect(line[line.length - 1][1]).toBeCloseTo(1)
    // a U shape cut across both arms gives two lines
    const u = [[[0, 0], [3, 0], [3, 2], [2, 2], [2, 1], [1, 1], [1, 2], [0, 2], [0, 0]]] as [number, number][][]
    const arms = autoCutLines({ axis: 'v', at: 1.5, poly: u })
    expect(arms.map((l) => [l[0][0], l[l.length - 1][0]])).toEqual([
      [0, 1],
      [2, 3],
    ])
  })

  it('finds no cuts when splitting is off', () => {
    const fox = loadStyledPresets('realistic').find((p) => p.id === 'fox')!
    expect(checkFurPieces(fox.design, { autoSplit: 0, quality: 'normal' }).cuts).toEqual([])
    expect(checkFurPieces(fox.design).cuts).toEqual([])
  })

  for (const style of ['toony', 'realistic'] as const)
    it(`cuts the same pieces as the pattern on every ${style} preset`, () => {
      const seen: string[] = []
      for (const p of loadStyledPresets(style)) {
        const pattern = buildPattern(p.design, { seamAllowance: 6.35, quality: 'normal', autoSplit: 0.12 })
        // a split piece's id ends in .<part>; its name in " · <part names>" (and the side)
        const split = new Map<string, string>()
        for (const pc of pattern.pieces) {
          const m = /^(fur:.*)\.\d+$/.exec(pc.id)
          if (!m) continue
          const name = pc.name.replace(/ \((left|right)\)$/, '')
          split.set(m[1], name.slice(0, name.lastIndexOf(' · ')))
        }
        const check = checkFurPieces(p.design, { autoSplit: 0.12, quality: 'normal' })
        const want = [...split.values()].sort()
        expect(check.cuts.map((c) => c.name).sort(), p.id).toEqual(want)
        for (const c of check.cuts) {
          expect(c.lines.length, `${p.id} ${c.name}`).toBeGreaterThan(0)
          expect(check.pieces.some((pc) => pc.key === c.key)).toBe(true)
        }
        seen.push(...want.map((n) => `${p.id}: ${n}`))
      }
      // the sets include pieces the pattern does cut (so the comparison means something)
      expect(seen.length).toBeGreaterThan(0)
    }, 300000)
})
