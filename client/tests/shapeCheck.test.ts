import { describe, expect, it } from 'vitest'
import { baseDef } from '../src/model/bases'
import { presetDesign } from '../src/model/headShapeChoice'
import { PRESETS } from '../src/presets'
import { MIN_EYE_BRIDGE, checkShape, gridCrossings } from '../src/model/shapeCheck'
import { MIN_BRIDGE } from '../src/model/vision'

/** A sphere as rows from pole to pole (`nu` points each, the poles repeated); `flip` mirrors some rows through the axis. */
function sphereRows(nu: number, nv: number, flip: (j: number) => boolean = () => false): Float64Array[] {
  const rows: Float64Array[] = []
  for (let j = 0; j <= nv; j++) {
    const phi = (Math.PI * j) / nv
    const r = 100 * Math.sin(phi) * (flip(j) ? -1 : 1)
    const row = new Float64Array(nu * 3)
    for (let i = 0; i < nu; i++) {
      const t = (2 * Math.PI * i) / nu
      row[i * 3] = r * Math.cos(t)
      row[i * 3 + 1] = r * Math.sin(t)
      row[i * 3 + 2] = 100 * Math.cos(phi)
    }
    rows.push(row)
  }
  return rows
}

describe('shape check', () => {
  it('finds no crossings on a sphere, and finds them where a band is twisted through itself', () => {
    expect(gridCrossings(sphereRows(48, 40), 48)).toBe(0)
    // Every other row mirrored through the axis (a half turn): the band between them twists through itself.
    expect(gridCrossings(sphereRows(48, 40, (j) => j > 15 && j < 25 && j % 2 === 1), 48)).toBeGreaterThan(0)
  })

  it('keeps the same eye bridge as lining up the eyes does', () => {
    expect(MIN_EYE_BRIDGE).toBe(MIN_BRIDGE)
  })

  it('passes every preset on every base it comes on', () => {
    for (const p of PRESETS)
      for (const style of ['toony', 'realistic'] as const) {
        if (p.animalClass === 'bird' && style === 'realistic') continue
        const bases = p.animalClass === 'bird' ? (['birdRound', 'birdSleek', 'birdFace', 'birdSleekFace'] as const) : style === 'toony' ? (['classic', 'protoA', 'protoB', 'protoC', 'toony'] as const) : (['classic'] as const)
        for (const b of bases) {
          const d = presetDesign(p.id, style, b)!.design
          const c = checkShape(baseDef(d.base).build(d.params, {}))
          expect(c.problems, `${p.id} ${style} ${b}`).toEqual([])
          expect(c.bridge, `${p.id} ${style} ${b}`).toBeGreaterThanOrEqual(MIN_EYE_BRIDGE)
        }
      }
  }, 600000)

  it('fails a muzzle folded into the forehead and eye openings run together', () => {
    // A taller cat with the face moved down: the forehead overhangs the muzzle and creases it.
    const cat = presetDesign('cat', 'toony', 'classic')!.design
    const p = cat.params
    const folded = { ...p, headHeight: p.headHeight + 40, eyeHeight: p.eyeHeight - 20, muzzleVertical: p.muzzleVertical - 20, cheekHeight: p.cheekHeight - 20 }
    const c = checkShape(baseDef(cat.base).build(folded, {}))
    expect(c.problems).toContain('folds')
    expect(c.ok).toBe(false)
    const fox = presetDesign('fox', 'toony', 'classic')!.design
    const e = checkShape(baseDef(fox.base).build({ ...fox.params, eyeSpacing: 70 }, {}))
    expect(e.problems).toEqual(['eyes'])
    expect(e.bridge).toBeLessThan(MIN_EYE_BRIDGE)
  })
})
