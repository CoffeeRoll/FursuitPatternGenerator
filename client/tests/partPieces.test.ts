import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { skirtPanels } from '../src/model/neckSkirt'
import type { PickTarget } from '../src/model/picking'
import { buildPattern } from '../src/pattern/buildPattern'
import { partPieces } from '../src/pattern/partPieces'
import { buildEarParts } from '../src/render/featureGeometry'
import { loadStyledPresets } from './presetLoader'

/**
 * The Seams tab's card for a part sewn on by itself (an ear zone, the hair puff, the cheek fluff, the fur neck
 * and its throat panel) names the pattern pieces it becomes: on every preset, those names are exactly the
 * pattern's pieces of those parts, and every part the 3D view draws names at least one piece.
 */
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

/** Pattern pieces of the parts sewn on by themselves, by the start of their names. */
const PART_PIECE = /^(Ear back|Ear front|Inner ear|Ear fluff|Hair \(|Cheek fluff \(|Upper neck|Lower neck|Neck )/
/** A pattern piece's name without its side or count. */
const base = (name: string) => name.replace(/ \((left|right|\d+)\)$/, '')

/** The preset with every part on: fur neck (with a throat panel if asked), hair puff, cheek fluff, ear fluff. */
function dressed(d: Design, throat: boolean): Design {
  const out = structuredClone(d)
  out.skirt = { ...out.skirt, enabled: true, throat: throat ? (out.skirt.throat ?? '#8a5a3c') : null }
  out.hair = { ...out.hair, enabled: true }
  out.cheekFluff = { ...out.cheekFluff, enabled: true }
  out.earFluff = { ...out.earFluff, enabled: true }
  return out
}

/** Every part the Seams tab draws and lets you click, as its pick target. */
function targets(design: Design): PickTarget[] {
  const model = designHead(design)
  const out: PickTarget[] = []
  for (const side of ['left', 'right'] as const)
    for (const part of new Set(buildEarParts(model, design, side).map((p) => p.role))) out.push({ kind: 'ear', part, side })
  out.push({ kind: 'hair' }, { kind: 'cheekFluff' }, { kind: 'skirt' })
  if (skirtPanels(design.skirt).some((p) => p.throat)) out.push({ kind: 'throat' })
  return out
}

describe('pattern pieces named by the part cards', () => {
  for (const style of ['toony', 'realistic'] as const)
    for (const p of loadStyledPresets(style))
      it(`${style}/${p.id}`, () => {
        const design = dressed(p.design, style === 'toony')
        const pieces = new Set(
          buildPattern(design, draft)
            .pieces.map((q) => q.name)
            .filter((n) => PART_PIECE.test(n))
            .map(base),
        )
        // name -> whether the pattern may cut it into parts (" · <tag>")
        const named = new Map<string, boolean>()
        for (const t of targets(design)) {
          const pp = partPieces(design, t)
          expect(pp?.names.length ?? 0, JSON.stringify(t)).toBeGreaterThan(0)
          for (const n of pp!.names) {
            named.set(n, pp!.mayCut)
            const found = pieces.has(n) || (pp!.mayCut && [...pieces].some((q) => q.startsWith(`${n} · `)))
            expect(found, `${JSON.stringify(t)} names ${n}; the pattern has ${[...pieces].join(', ')}`).toBe(true)
          }
        }
        for (const q of pieces) {
          const covered = named.has(q) || [...named].some(([n, cut]) => cut && q.startsWith(`${n} · `))
          expect(covered, `${q} is named by no part card`).toBe(true)
        }
      }, 30_000)
})
