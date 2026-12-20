import { describe, expect, it } from 'vitest'
import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import { HeadModel } from '../src/model/headModel'
import { buildRegions, buildSeamKey, buildPanels } from '../src/model/regions'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { evaluateSeams, paramArea, polyAt, samplePoly, seamFaces } from '../src/model/furSeams'
import { loadPresets } from './presetLoader'
import { checkMesh } from '../src/pattern/buildPattern'
import { meshPolygon } from '../src/pattern/meshPiece'

function area(g: MultiPolygon): number {
  return g.reduce((a, p) => a + paramArea(p), 0)
}

function snap(g: MultiPolygon): MultiPolygon {
  return g.map((poly) =>
    poly.map((ring) => ring.map(([u, v]) => [Math.round(u * 1e9) / 1e9, Math.round(v * 1e9) / 1e9] as [number, number])),
  )
}

function withLayout(d: Design, layout: unknown): Design {
  return sanitizeDesign({ ...d, furLayout: layout })
}

describe('fur seam layout', () => {
  it('reproduces the built-in panels when nothing is edited', () => {
    for (const { id, design } of loadPresets()) {
      for (const movingJaw of [false, true]) {
        const d = { ...design, markings: [], features: { ...design.features, movingJaw } }
        const r = buildRegions(new HeadModel(d.params), d)
        expect(r.furLayoutFailed, id).toBe(false)
        expect(r.danglingSeams, id).toEqual([])
        // every fur region matches its panel minus the openings
        for (const f of r.fur) {
          const p = r.panels.find((q) => q.id === f.panelId && q.side === f.side)
          expect(p, `${id} ${f.id}`).toBeTruthy()
          // Snapped to a fine grid: shared edges that differ in the last bits trip the clipper.
          const diff = area(polygonClipping.xor(snap(f.geom), snap([p!.poly])))
          const holes = polygonClipping.intersection(
            [p!.poly],
            polygonClipping.union([[r.eyes.L]], [[r.eyes.R]], r.nose, ...(r.neck.length ? [r.neck] : [])),
          )
          expect(Math.abs(diff - area(holes)), `${id} ${f.id} jaw=${movingJaw}`).toBeLessThan(2e-3)
        }
      }
    }
  }, 30000)

  it('covers the whole parameter map with the faces', () => {
    const d = defaultDesign()
    const model = new HeadModel(d.params)
    const key = buildSeamKey(model)
    const res = seamFaces(evaluateSeams(model, key, d.furLayout, null))
    expect(res.faces.reduce((a, p) => a + paramArea(p), 0)).toBeCloseTo(2 * Math.PI, 4)
    // 2 centre pieces + 5 per side
    expect(res.faces.length).toBe(12)
  })

  it('removing a seam merges the pieces on both sides', () => {
    const d = withLayout(defaultDesign(), { edits: { eyeLine: { hidden: true } } })
    const r = buildRegions(new HeadModel(d.params), d)
    const names = r.fur.filter((f) => f.side === 'L').map((f) => f.name)
    expect(names).toContain('Cheek + Brow')
    expect(names).not.toContain('Brow')
    expect(r.fur.length).toBe(defaultCount() - 2)
  })

  it('a dangling seam is reported and removed from the pieces', () => {
    // hiding the side seam leaves the eye line with a loose end
    const d = withLayout(defaultDesign(), { edits: { side: { hidden: true } } })
    const r = buildRegions(new HeadModel(d.params), d)
    expect(r.danglingSeams).toContain('eyeLine')
  })

  it('a drawn seam from seam to seam splits a piece and follows the seams it meets', () => {
    const base = defaultDesign()
    const model = new HeadModel(base.params)
    const key = buildSeamKey(model)
    const layout0 = evaluateSeams(model, key, base.furLayout, null)
    const side = layout0.byId.get('side')!
    const topStrip = layout0.byId.get('topStrip')!
    // a seam across the back of the head: from the top strip to the side seam
    const a = polyAt(topStrip.pts, 0.75)
    const b = polyAt(side.pts, 0.6)
    const d = withLayout(base, {
      seams: [
        {
          id: 'c1',
          points: [a, [(a[0] + b[0]) / 2 + 0.2, (a[1] + b[1]) / 2], b],
          mirror: true,
          closed: false,
          start: { seam: 'topStrip', t: 0.75 },
          end: { seam: 'side', t: 0.6 },
        },
      ],
    })
    const r = buildRegions(model, d)
    expect(r.danglingSeams).toEqual([])
    const back = r.fur.filter((f) => f.side === 'L' && f.panelId.startsWith('back'))
    expect(back.length).toBe(2)
    expect(new Set(back.map((f) => f.name)).size).toBe(2)
    // moving the side seam drags the drawn seam's end along
    const moved = withLayout(base, {
      ...d.furLayout,
      edits: {
        side: {
          offsets: [
            [0, 0.05],
            [0, 0.05],
            [0, 0.05],
          ],
        },
      },
    })
    const l2 = evaluateSeams(model, key, moved.furLayout, null)
    const end = l2.byId.get('c1')!.pts.at(-1)!
    const sidePts = l2.byId.get('side')!.pts
    const near = Math.min(...sidePts.map((p) => Math.hypot(p[0] - end[0], p[1] - end[1])))
    expect(near).toBeLessThan(0.02)
    expect(Math.abs(end[1] - b[1])).toBeGreaterThan(0.02)
  })

  it('a closed patch becomes its own piece with a hole in the piece around it', () => {
    const base = defaultDesign()
    const model = new HeadModel(base.params)
    const key = buildSeamKey(model)
    const back = buildPanels(model, key).find((p) => p.id === 'back' && p.side === 'L')!
    // a small loop in the middle of the back panel
    let cu = 0
    let cv = 0
    for (const [u, v] of back.poly[0]) {
      cu += u
      cv += v
    }
    cu /= back.poly[0].length
    cv /= back.poly[0].length
    const pts: [number, number][] = []
    for (let i = 0; i < 6; i++) pts.push([cu + 0.25 * Math.cos((i * Math.PI) / 3), cv + 0.06 * Math.sin((i * Math.PI) / 3)])
    const d = withLayout(
      { ...base, markings: [] },
      {
        seams: [{ id: 'p1', points: pts, mirror: true, closed: true }],
        fills: [{ id: 'f1', u: cu, v: cv, color: '#aa2200', mirror: true }],
      },
    )
    const r = buildRegions(model, d)
    const patch = r.fur.filter((f) => f.fill?.id === 'f1')
    expect(patch.length).toBe(2)
    expect(patch[0].name).toBe('Back of head · patch')
    expect(patch.every((f) => f.color === '#aa2200')).toBe(true)
    const around = r.fur.find((f) => f.side === 'L' && f.panelId === 'back' && !f.fill)!
    expect(around.geom[0].length).toBe(2) // outline + the patch's hole
  })

  it('fills colour one side only when not mirrored', () => {
    const base = { ...defaultDesign(), markings: [] }
    const model = new HeadModel(base.params)
    const back = buildRegions(model, base).fur.find((f) => f.id === 'back-L')!
    const pts = samplePoly(back.geom[0])
    const inside = pts[Math.floor(pts.length / 2)]
    const d = withLayout(base, { fills: [{ id: 'f1', u: inside[0], v: inside[1], color: '#123456', mirror: false, pile: 30 }] })
    const r = buildRegions(model, d)
    const filled = r.fur.filter((f) => f.fill)
    expect(filled.length).toBe(1)
    expect(filled[0].side).toBe('L')
  })

  it('keeps old designs without a fur layout loading', () => {
    const d = sanitizeDesign({ ...defaultDesign(), furLayout: undefined })
    expect(d.furLayout).toEqual({ edits: {}, seams: [], fills: [] })
    const bad = sanitizeDesign({ ...defaultDesign(), furLayout: { seams: [{ points: [[0, 0]] }, { points: 'x' }], fills: [{ u: 'a' }] } })
    expect(bad.furLayout.seams).toEqual([])
    expect(bad.furLayout.fills).toEqual([])
  })
})

function defaultCount(): number {
  const d = defaultDesign()
  return buildRegions(new HeadModel(d.params), d).fur.length
}

describe('fur seam check', () => {
  it('grades every piece and finds the high-stretch one when seams are removed', async () => {
    const { checkFurPieces } = await import('../src/pattern/buildPattern')
    const base = { ...defaultDesign(), markings: [] }
    const ok = checkFurPieces(base)
    expect(ok.layoutFailed).toBe(false)
    expect(ok.pieces.length).toBeGreaterThan(5)
    // left/right pairs are listed once
    expect(ok.pieces.some((p) => p.side === 'R')).toBe(false)
    expect(ok.pieces.every((p) => p.status !== 'failed')).toBe(true)
    // one big piece for the whole back and sides of the head
    const big = withLayout(base, { edits: { side: { hidden: true }, eyeLine: { hidden: true }, topStrip: { hidden: true } } })
    const bad = checkFurPieces(big)
    const worst = bad.pieces.reduce((a, p) => (p.stretch > a.stretch ? p : a))
    expect(worst.stretch).toBeGreaterThan(Math.max(...ok.pieces.map((p) => p.stretch)))
    expect(worst.status).toBe('stretch')
    console.log(
      'check ms',
      Math.round(ok.millis),
      Math.round(bad.millis),
      ok.pieces.map((p) => `${p.name} ${(p.stretch * 100).toFixed(0)}% ${p.width.toFixed(0)}mm`).join(', '),
      '| worst',
      worst.name,
      (worst.stretch * 100).toFixed(0),
    )
  })
})

describe('fur seam check meshing', () => {
  it('tries a piece again at normal quality when it does not mesh at draft quality', () => {
    // A small piece: at draft spacing its outline keeps only its three corners, one triangle.
    const plane = { eval: (u: number, v: number): [number, number, number] => [u, v, 0], orientation: 1 as const }
    const small: [number, number][] = [[0, 0], [5, 0], [2.5, 4.33], [0, 0]]
    expect(meshPolygon(plane, [small], { boundary: 6, interior: 12 }).mesh.triangles.length).toBeLessThan(4)
    const { pm, flat } = checkMesh(plane, [small])
    expect(pm.mesh.triangles.length).toBeGreaterThanOrEqual(4)
    expect(flat.uv.length).toBe(2 * pm.mesh.positions.length)
    // A piece that meshes at neither quality still fails.
    expect(() => checkMesh(plane, [[[0, 0], [10, 0], [20, 0], [0, 0]]])).toThrow()
  })
})

describe('fur seams in the pattern', () => {
  it('cuts drawn and filled pieces, with the moving jaw lip still open', async () => {
    const { buildPattern } = await import('../src/pattern/buildPattern')
    const base = { ...defaultDesign(), markings: [], features: { ...defaultDesign().features, movingJaw: true } }
    const model = new HeadModel(base.params)
    const key = buildSeamKey(model)
    const lay = evaluateSeams(model, key, base.furLayout, null)
    const side = lay.byId.get('side')!
    const topStrip = lay.byId.get('topStrip')!
    const a = polyAt(topStrip.pts, 0.8)
    const b = polyAt(side.pts, 0.5)
    const d = withLayout(base, {
      seams: [{ id: 'c1', points: [a, b], mirror: true, start: { seam: 'topStrip', t: 0.8 }, end: { seam: 'side', t: 0.5 } }],
      fills: [{ id: 'f1', u: b[0] + 0.3, v: Math.min(0.97, b[1] + 0.15), color: '#c0392b', mirror: true }],
    })
    const r = buildRegions(model, d)
    expect(r.danglingSeams).toEqual([])
    // the lip line is a fixed seam that cannot be moved
    expect(r.furSeams.byId.get('lip')?.kind).toBe('fixed')
    expect(r.furSeams.byId.has('mouth')).toBe(false)
    const res = buildPattern(d, { seamAllowance: 6, quality: 'draft', autoSplit: 0 })
    expect(res.warnings.filter((w) => w.startsWith('Could not'))).toEqual([])
    const fur = res.pieces.filter((p) => p.group === 'fur')
    const red = fur.filter((p) => p.color === '#c0392b')
    expect(red.length).toBe(1)
    expect(red[0].quantity).toBe(2)
    expect(red[0].name).toMatch(/^Back of head/)
    // the jaw pieces keep their lip edges
    const labels = fur.flatMap((p) => p.labels.map((l) => l.text))
    expect(labels).toContain('Lower lip edge')
    expect(labels).toContain('Upper lip edge')
    // foam is untouched by the fur seams
    const plain = buildPattern(base, { seamAllowance: 6, quality: 'draft', autoSplit: 0 })
    expect(res.pieces.filter((p) => p.group === 'foam').map((p) => p.name)).toEqual(
      plain.pieces.filter((p) => p.group === 'foam').map((p) => p.name),
    )
    expect(fur.length).toBeGreaterThan(plain.pieces.filter((p) => p.group === 'fur').length)
  })

  it('pairs an unmirrored fill with no twin', () => {
    const base = { ...defaultDesign(), markings: [] }
    const model = new HeadModel(base.params)
    const back = buildRegions(model, base).fur.find((f) => f.id === 'back-L')!
    const pts = samplePoly(back.geom[0])
    const p = pts[Math.floor(pts.length / 2)]
    const d = withLayout(base, { fills: [{ id: 'f1', u: p[0], v: p[1], color: '#123456', mirror: false }] })
    const r = buildRegions(model, d)
    const backs = r.fur.filter((f) => f.panelId === 'back')
    expect(backs.map((f) => `${f.side}:${f.color}`).sort()).toEqual(['L:#123456', `R:${base.colors.base}`].sort())
  })
})
