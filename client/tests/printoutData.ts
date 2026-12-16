import type { PatternPiece } from '../src/pattern/buildPattern'
import type { PatternRequest, Pt } from '../src/printout/types'

/** Small synthetic pattern pieces so layout and rendering can be tested without building a head. */

export const rect = (w: number, h: number): Pt[] => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h],
]

export const circle = (cx: number, cy: number, r: number, n = 48): Pt[] =>
  Array.from({ length: n }, (_, i): Pt => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)])

export function piece(id: string, group: 'fur' | 'foam' | 'template', outline: Pt[], sa = 6.35, holes: Pt[][] = []): PatternPiece {
  return {
    id,
    name: id,
    group,
    material: group === 'foam' ? 'Foam' : 'Fur',
    color: '#8a8f99',
    colorName: 'Grey',
    quantity: 2,
    mirrored: true,
    seamAllowance: sa,
    outline,
    holes,
    notches: [{ x: outline[0][0], y: outline[0][1], nx: 0, ny: -1 }],
    labels: [{ x: 10, y: 10, text: 'A', size: 9 }],
    arrow: { x: 20, y: 20, dx: 0, dy: -1, length: 30 },
    guides: [],
    anchor: [20, 20],
    info: ['Cut 2 (mirror pair)'],
    stats: { area: 0, meanStretch: 0, maxStretch: 0 },
  } as PatternPiece
}

/** A repeatable random number generator (mulberry32). */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function request(furPieces = 8, paper = 'letter'): PatternRequest {
  const rnd = rng(7)
  const pieces: PatternPiece[] = []
  for (let i = 0; i < furPieces; i++) pieces.push(piece(`fur${i}`, 'fur', rect(60 + Math.floor(rnd() * 240), 40 + Math.floor(rnd() * 200))))
  pieces.push(piece('brow', 'fur', rect(180, 120), 6.35, [circle(90, 60, 25)]))
  pieces.push(piece('foam0', 'foam', rect(200, 150), 0))
  pieces.push(piece('eye', 'template', circle(30, 30, 25), 0))
  return {
    title: 'Test head',
    units: 'in',
    paper: { size: paper, orientation: 'portrait', marginMm: 10, overlapMm: 0 },
    groups: ['fur', 'foam', 'template'],
    pieces,
    seams: [{ label: 'A', a: 'fur0', b: 'fur1', length: 120, group: 'fur' }],
    notes: ['A note'],
    dimensions: { width: 250, height: 285, length: 380 },
  }
}
