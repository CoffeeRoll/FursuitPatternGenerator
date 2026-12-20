import { beforeEach, describe, expect, it } from 'vitest'
import { activeSeamLayer, designKey, printedFoamTab, storedCheck, useStore, viewTool } from '../src/state/store'
import { furCheckKey } from '../src/hooks/useFurCheck'
import { defaultDesign, emptySeamEdit, sanitizeDesign, type FoamDart, type FurSeam } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, evaluateFoamDarts, evaluateLayerSeams } from '../src/model/regions'
import { foamPieceShades, shadeLightness } from '../src/render/paintTexture'
import { dartStarts, otherLayerShown, removeSeamById, seamKeyRows } from '../src/state/seamActions'
import type { EvalSeam } from '../src/model/furSeams'

// Seams › Foam seams edits the foam base's own seams; Fur seams and everything else the fur's.

const seam = (id: string): FurSeam => ({
  id,
  points: [
    [0.2, 0.3],
    [0.25, 0.45],
  ],
  closed: false,
  mirror: true,
  start: { seam: 'back', t: 0.4 },
  end: null,
})

beforeEach(() => {
  useStore.setState({ design: defaultDesign(), category: 'start', subTab: {}, past: [], future: [] } as never)
  useStore.getState().setSeamEditor({ selected: null, checkLayer: 'fur', showOther: false })
})

describe('the foam seams layer', () => {
  it('Fur seams edits the fur, Foam seams the foam, Check the layer shown last, other tabs the fur', () => {
    const st = useStore.getState
    st().setCategory('seams', 'layout')
    expect(activeSeamLayer(st())).toBe('fur')
    st().setCategory('seams', 'foam')
    expect(activeSeamLayer(st())).toBe('foam')
    st().setCategory('seams', 'check')
    expect(activeSeamLayer(st())).toBe('foam')
    st().setSeamEditor({ checkLayer: 'fur' })
    expect(activeSeamLayer(st())).toBe('fur')
    st().setCategory('seams', 'foam')
    st().setCategory('color')
    expect(activeSeamLayer(st())).toBe('fur')
  })

  it('a printed base has no foam seams: its Foam seams sub-tab edits nothing (Orbit only), Fur seams the fur', () => {
    const st = useStore.getState
    st().setCategory('seams', 'foam')
    expect(printedFoamTab(st())).toBe(false)
    useStore.setState({ design: { ...st().design, features: { ...st().design.features, baseType: 'printed' } } })
    expect(printedFoamTab(st())).toBe(true)
    st().setCategory('seams', 'foam')
    expect(activeSeamLayer(st())).toBe('fur')
    expect(st().tool).toBe('orbit')
    for (const t of ['move', 'draw', 'paint'] as const) {
      st().setTool(t)
      expect(st().tool).toBe('orbit')
    }
    // a tool left on by another way in (an undo that changes the base) still does nothing there
    useStore.setState({ tool: 'move' })
    expect(viewTool(st())).toBe('orbit')
    st().setCategory('seams', 'layout')
    expect(printedFoamTab(st())).toBe(false)
    expect(viewTool(st())).toBe('move')
    expect(activeSeamLayer(st())).toBe('fur')
  })

  it('Paint gives way to Move seam on the foam, and a seam selected on one layer is let go on the other', () => {
    const st = useStore.getState
    st().setCategory('seams', 'layout')
    st().setTool('paint')
    st().setSeamEditor({ selected: 'back' })
    st().setCategory('seams', 'foam')
    expect(st().tool).toBe('move')
    expect(st().seamEditor.selected).toBeNull()
    // Paint stays off while the foam is shown, in Foam seams and in Check of the foam pieces
    st().setTool('paint')
    expect(st().tool).toBe('move')
    st().setCategory('seams', 'check')
    st().setTool('paint')
    expect(st().tool).toBe('move')
    st().setCategory('seams', 'layout')
    st().setTool('paint')
    expect(st().tool).toBe('paint')
  })

  it("the key lists the foam's own lines: no colour edges, no centre seams; the pattern's own cuts as on the fur", () => {
    const seam = (kind: EvalSeam['kind'], hidden = false) => ({ kind, hidden }) as EvalSeam
    const all = { seams: [seam('builtin'), seam('custom'), seam('builtin', true)], dangling: 1, centre: true, cuts: true }
    expect(seamKeyRows({ ...all, layer: 'foam' })).toEqual(['seam', 'drawn', 'cut', 'hidden', 'open'])
    expect(seamKeyRows({ ...all, layer: 'fur' })).toEqual(['seam', 'drawn', 'fixed', 'colour', 'cut', 'hidden', 'open'])
    // the moving jaw's cut is the foam's one fixed line
    expect(seamKeyRows({ seams: [seam('builtin'), seam('fixed')], dangling: 0, centre: false, cuts: false, layer: 'foam' })).toEqual(['seam', 'fixed'])
  })

  it('the other layer shows faintly on Fur seams and Foam seams only when asked, on a foam base, and stays on for the session', () => {
    const st = useStore.getState
    const before = st().design
    st().setCategory('seams', 'layout')
    expect(st().seamEditor.showOther).toBe(false)
    expect(otherLayerShown(st())).toBeNull()
    st().setSeamEditor({ showOther: true })
    expect(otherLayerShown(st())).toBe('foam')
    st().setCategory('seams', 'foam')
    expect(otherLayerShown(st())).toBe('fur')
    // Check, the other tabs and a printed base show one layer
    st().setCategory('seams', 'check')
    expect(otherLayerShown(st())).toBeNull()
    st().setCategory('color')
    expect(otherLayerShown(st())).toBeNull()
    st().setCategory('seams', 'layout')
    expect(otherLayerShown(st())).toBe('foam')
    useStore.setState({ design: { ...st().design, features: { ...st().design.features, baseType: 'printed' } } })
    expect(otherLayerShown(st())).toBeNull()
    useStore.setState({ design: before })
    // a view setting, not part of the design: no undo step, no design change
    expect(st().design).toBe(before)
    expect(st().past).toHaveLength(0)
    // the key names the faint layer last
    expect(seamKeyRows({ seams: [], dangling: 1, centre: false, cuts: false, layer: 'foam', other: true })).toEqual(['seam', 'open', 'other'])
  })

  it('foam edits change only the foam layout, and undoing them gives back the design without one', () => {
    const st = useStore.getState
    const before = st().design
    st().setCategory('seams', 'foam')
    st().checkpoint()
    st().editBuiltinSeam('back', (e) => ({ ...e, hidden: true }))
    st().addSeam(seam('s1'))
    st().updateSeam('s1', (s) => ({ ...s, mirror: false }))
    const d = st().design
    expect(d.furLayout).toEqual(before.furLayout)
    expect(d.foamLayout?.edits.back?.hidden).toBe(true)
    expect(d.foamLayout?.seams.map((s) => [s.id, s.mirror])).toEqual([['s1', false]])
    // the stored design keeps the foam layout
    expect(sanitizeDesign(JSON.parse(JSON.stringify(d))).foamLayout).toEqual(d.foamLayout)
    st().removeSeam('s1', {})
    st().resetBuiltinSeam('back')
    expect('foamLayout' in st().design).toBe(false)
    st().undo()
    st().undo()
    expect(st().design.foamLayout?.seams.length).toBe(1)
  })

  it('fur edits never touch the foam layout', () => {
    const st = useStore.getState
    st().setCategory('seams', 'foam')
    st().addSeam(seam('f1'))
    const foam = st().design.foamLayout
    st().setCategory('seams', 'layout')
    st().addSeam(seam('u1'))
    st().editBuiltinSeam('back', (e) => ({ ...e, hidden: true }))
    expect(st().design.foamLayout).toEqual(foam)
    expect(st().design.furLayout.seams.map((s) => s.id)).toEqual(['u1'])
  })

  it('Copy fur seams to foam copies the seams and built-in edits, not the fills, in one undo step; Reset foam seams clears them', () => {
    const st = useStore.getState
    st().setCategory('seams', 'layout')
    st().addSeam(seam('u1'))
    st().editBuiltinSeam('back', (e) => ({ ...e, hidden: true }))
    st().addFill({ id: 'fill1', u: 0.1, v: 0.5, color: '#ff0000', mirror: true, pile: null }, [])
    st().setCategory('seams', 'foam')
    const before = st().design
    st().copyFurSeamsToFoam()
    const foam = st().design.foamLayout!
    expect(foam.seams).toEqual(before.furLayout.seams)
    expect(foam.edits).toEqual(before.furLayout.edits)
    expect('fills' in foam).toBe(false)
    expect(st().design.furLayout).toEqual(before.furLayout)
    // a copy, not a shared reference
    expect(foam.seams[0]).not.toBe(before.furLayout.seams[0])
    st().undo()
    expect(st().design).toEqual(before)
    st().redo()
    st().resetFoamLayout()
    expect('foamLayout' in st().design).toBe(false)
  })

  it('Foam seams paints each foam piece in a foam shade of its own: pieces that meet differ, a mirrored pair shares one', () => {
    for (const foamLayout of [undefined, { edits: { topStrip: { ...emptySeamEdit(), hidden: true } }, seams: [], darts: [] }]) {
      const d = sanitizeDesign({ ...defaultDesign(), foamLayout })
      const foam = buildRegions(designHead(d), d).foam
      const shades = foamPieceShades(foam)
      expect(foam.every((r) => /^#[0-9a-f]{6}$/.test(shades.get(r.id) ?? ''))).toBe(true)
      expect(new Set(shades.values()).size).toBeGreaterThanOrEqual(3)
      const pair = (id: string) => id.replace(/-[LR](?=-|$)/, '')
      const verts = foam.map((r) => new Set(r.geom.flat(2).map(([u, v]) => `${u.toFixed(6)},${v.toFixed(6)}`)))
      for (let a = 0; a < foam.length; a++)
        for (let b = a + 1; b < foam.length; b++) {
          if (pair(foam[a].id) === pair(foam[b].id)) expect(shades.get(foam[a].id)).toBe(shades.get(foam[b].id))
          else if ([...verts[a]].some((k) => verts[b].has(k))) expect(shades.get(foam[a].id), `${foam[a].id} / ${foam[b].id}`).not.toBe(shades.get(foam[b].id))
        }
    }
  })

  it('a closed foam seam (a patch) stands out from the piece around it', () => {
    const d0 = defaultDesign()
    const cheek = buildRegions(designHead(d0), d0).foam.find((r) => r.id === 'cheek-L')!
    const ring = cheek.geom[0][0]
    const [cu, cv] = [0, 1].map((k) => ring.reduce((a, p) => a + p[k], 0) / ring.length)
    const loop: FurSeam = {
      id: 'loop',
      points: Array.from({ length: 6 }, (_, i) => [cu + 0.06 * Math.cos((i * Math.PI) / 3), cv + 0.03 * Math.sin((i * Math.PI) / 3)] as [number, number]),
      closed: true,
      mirror: true,
      start: null,
      end: null,
    }
    const d = sanitizeDesign({ ...defaultDesign(), foamLayout: { edits: {}, seams: [loop], darts: [] } })
    const foam = buildRegions(designHead(d), d).foam
    expect(foam.find((r) => r.id === 'cheek-L')!.geom[0].length).toBe(2) // the cheek has the patch as a hole
    const shades = foamPieceShades(foam)
    const gap = Math.abs(shadeLightness(shades.get('cheek.patch-L')!) - shadeLightness(shades.get('cheek-L')!))
    expect(gap).toBeGreaterThan(10)
    expect(shades.get('cheek.patch-R')).toBe(shades.get('cheek.patch-L'))
  })
})

describe('the seam checks and caches of the two layers', () => {
  const result = (layer: 'fur' | 'foam') => ({ layer, pieces: [], cuts: [] }) as never
  it('a check of the foam pieces never replaces the check of the fur that the status chips read', () => {
    const st = useStore.getState
    const settings = st().pattern.settings
    const furKey = furCheckKey(st().design, settings)
    st().setFurCheck({ result: result('fur'), key: furKey })
    // a visit to Seams > Foam seams or Check > Foam pieces stores the foam's check apart
    st().setFurCheck({ busy: true }, 'foam')
    st().setFurCheck({ result: result('foam'), key: furCheckKey(st().design, settings, 'foam'), busy: false }, 'foam')
    // back on another tab, the chips still read the fur's check of the design as it is
    expect([st().furCheck.key, st().furCheck.result?.layer, st().furCheck.busy]).toEqual([furKey, 'fur', false])
    expect(storedCheck(st(), 'fur')).toBe(st().furCheck)
    expect(storedCheck(st(), 'foam').result?.layer).toBe('foam')
  })

  it('a foam edit changes the pattern key and the foam check key only; fur, fill, marking and colour edits the fur check key only', () => {
    const settings = { quality: 'draft', autoSplit: 0.12 }
    const d = sanitizeDesign(defaultDesign())
    const keys = (x: typeof d) => ({ pattern: designKey(x), fur: furCheckKey(x, settings), foam: furCheckKey(x, settings, 'foam') })
    const base = keys(d)
    const foamEdits = [
      sanitizeDesign({ ...d, foamLayout: { edits: {}, seams: [seam('f1')], darts: [] } }),
      sanitizeDesign({ ...d, foamLayout: { edits: { side: { ...emptySeamEdit(), hidden: true } }, seams: [], darts: [] } }),
    ]
    for (const x of foamEdits) {
      const k = keys(x)
      expect([k.pattern !== base.pattern, k.foam !== base.foam, k.fur === base.fur]).toEqual([true, true, true])
    }
    const fill = { id: 'f', u: 0.5, v: 0.5, color: '#123456', mirror: true, pile: null }
    const furEdits = [
      { ...d, furLayout: { ...d.furLayout, seams: [seam('u1')] } },
      { ...d, furLayout: { ...d.furLayout, edits: { side: { ...emptySeamEdit(), hidden: true } } } },
      { ...d, furLayout: { ...d.furLayout, fills: [fill] } },
      { ...d, markings: d.markings.map((m, i) => (i === 0 ? { ...m, enabled: !m.enabled } : m)) },
      { ...d, colors: { ...d.colors, base: '#010203' } },
    ]
    expect(d.markings.length).toBeGreaterThan(0)
    for (const x of furEdits) {
      const k = keys(x as typeof d)
      expect([k.pattern !== base.pattern, k.fur !== base.fur, k.foam === base.foam]).toEqual([true, true, true])
    }
  })
})

describe('foam darts in the store', () => {
  const dart = (id: string, start: FoamDart['start'], points: [number, number][] = [[0.3, 0.4], [0.35, 0.5]]): FoamDart => ({
    id,
    points,
    mirror: true,
    start,
  })
  const darts = () => useStore.getState().design.foamLayout?.darts ?? []
  const evaluated = () => {
    const d = useStore.getState().design
    const model = designHead(d)
    const layout = evaluateLayerSeams(model, d, 'foam')
    return { layout, darts: evaluateFoamDarts(model, d, layout) }
  }

  it('adds, moves and removes a dart in one undo step each, on the foam only; Reset foam seams removes the darts', () => {
    const st = useStore.getState
    st().setCategory('seams', 'foam')
    const fur = st().design.furLayout
    st().addDart(dart('d1', null))
    expect(darts()).toEqual([dart('d1', null)])
    expect(st().design.furLayout).toEqual(fur)
    st().checkpoint()
    st().updateDart('d1', (t) => ({ ...t, points: [t.points[0], [0.4, 0.55]] }))
    expect(darts()[0].points[1]).toEqual([0.4, 0.55])
    st().undo()
    expect(darts()[0].points[1]).toEqual([0.35, 0.5])
    st().setSeamEditor({ selected: 'd1' })
    st().removeDart('d1')
    // a layout that only had the dart is the built-in one again
    expect('foamLayout' in st().design).toBe(false)
    expect(st().seamEditor.selected).toBe(null)
    st().undo()
    expect(darts()).toHaveLength(1)
    st().resetFoamLayout()
    expect('foamLayout' in st().design).toBe(false)
    st().undo()
    expect(darts()).toHaveLength(1)
  })

  it('a dart whose seam is removed or hidden lets go of it and keeps its place, in the same undo step', () => {
    const st = useStore.getState
    st().setCategory('seams', 'foam')
    st().addSeam(seam('u1'))
    st().addDart(dart('onDrawn', { seam: 'u1', t: 0.5 }))
    st().addDart(dart('onBuiltin', { seam: 'side', t: 0.6 }))
    st().addDart(dart('loose', null))
    const before = st().design
    let ev = evaluated()
    const at = dartStarts(ev.darts)
    removeSeamById('u1', ev.layout, ev.darts)
    const [a, b, c] = darts()
    expect(a.start).toBe(null)
    expect(a.points[0]).toEqual(at.onDrawn)
    expect(a.points[0]).not.toEqual([0.3, 0.4])
    expect(b).toEqual(before.foamLayout!.darts[1])
    expect(c).toEqual(before.foamLayout!.darts[2])
    // the detached dart lies where it lay: it is still cut from the same place
    expect(evaluated().darts[0].pts[0]).toEqual(at.onDrawn)
    st().undo()
    expect(st().design).toEqual(before)

    ev = evaluated()
    removeSeamById('side', ev.layout, ev.darts)
    expect(st().design.foamLayout!.edits.side.hidden).toBe(true)
    expect(darts()[1].start).toBe(null)
    expect(darts()[1].points[0]).toEqual(at.onBuiltin)
    expect(darts()[0].start).toEqual({ seam: 'u1', t: 0.5 })
    st().undo()
    expect(st().design).toEqual(before)
  })

  it('Copy fur seams to foam keeps the darts, letting go of the seams it removes or hides', () => {
    const st = useStore.getState
    st().setCategory('seams', 'foam')
    st().addSeam(seam('u1'))
    st().addDart(dart('onDrawn', { seam: 'u1', t: 0.5 }))
    st().addDart(dart('onBuiltin', { seam: 'side', t: 0.6 }))
    st().addDart(dart('onEyeLine', { seam: 'eyeLine', t: 0.4 }))
    st().setCategory('seams', 'layout')
    st().editBuiltinSeam('side', (e) => ({ ...e, hidden: true }))
    st().setCategory('seams', 'foam')
    const at = dartStarts(evaluated().darts)
    st().copyFurSeamsToFoam(at)
    const [a, b, c] = darts()
    expect([a.start, a.points[0]]).toEqual([null, at.onDrawn])
    expect([b.start, b.points[0]]).toEqual([null, at.onBuiltin])
    expect(c.start).toEqual({ seam: 'eyeLine', t: 0.4 })
    expect(st().design.foamLayout!.seams).toEqual([])
  })

  it('Keep as a seam on Check adds its seams to the layer checked, in one undo step', () => {
    const st = () => useStore.getState()
    useStore.setState({ design: { ...st().design, features: { ...st().design.features, baseType: 'foam' } } })
    st().setCategory('seams', 'check')
    st().setSeamEditor({ checkLayer: 'foam' })
    expect(activeSeamLayer(st())).toBe('foam')
    const before = st().design
    st().addSeams([seam('k1'), seam('k2')])
    expect(st().design.foamLayout!.seams.map((s) => s.id)).toEqual(['k1', 'k2'])
    expect(st().design.furLayout).toEqual(before.furLayout)
    st().undo()
    expect(st().design).toEqual(before)
    st().setSeamEditor({ checkLayer: 'fur' })
    st().addSeams([seam('k3')])
    expect(st().design.furLayout!.seams.map((s) => s.id)).toContain('k3')
    expect(st().design.foamLayout).toEqual(before.foamLayout)
  })

  it('the seams chip opens Check on the fur pieces, and a foam-only tool gives way', () => {
    const st = () => useStore.getState()
    useStore.setState({ design: { ...st().design, features: { ...st().design.features, baseType: 'foam' } } })
    st().setCategory('seams', 'foam')
    st().setTool('dart')
    expect(st().tool).toBe('dart')
    // what the chip does (App.tsx StatusChips): the fur layer first, then the tab
    st().setSeamEditor({ checkLayer: 'fur', selected: null })
    st().setCategory('seams', 'check')
    expect(activeSeamLayer(st())).toBe('fur')
    expect(st().tool).toBe('move')
  })

  it('Copy fur seams to foam keeps a dart on the foam jaw cut of a moving jaw, though the fur hides that seam', () => {
    const st = () => useStore.getState()
    const d = defaultDesign()
    d.features = { ...d.features, baseType: 'foam', movingJaw: true }
    d.furLayout = { ...d.furLayout, edits: { ...d.furLayout.edits, jawBack: { ...emptySeamEdit(), hidden: true } } }
    const dart: FoamDart = { id: 'dj', points: [[0.5, 0.5], [0.45, 0.45]], mirror: true, start: { seam: 'jawBack', t: 0.5 } }
    d.foamLayout = { edits: {}, seams: [], darts: [dart] }
    useStore.setState({ design: d })
    st().copyFurSeamsToFoam({ dj: [0.5, 0.5] })
    expect(st().design.foamLayout!.darts[0].start).toEqual({ seam: 'jawBack', t: 0.5 })
    // without a moving jaw the hidden seam lets the dart go
    useStore.setState({ design: { ...d, features: { ...d.features, movingJaw: false } } })
    st().copyFurSeamsToFoam({ dj: [0.5, 0.5] })
    expect(st().design.foamLayout!.darts[0].start).toBeNull()
  })
})
