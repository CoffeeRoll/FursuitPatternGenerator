import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { Raycaster, Vector2, Vector3, type Object3D } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { HeadBase } from '../model/headBase'
import { isPhoneMode, layoutModeNow, touchUiNow } from '../hooks/useLayoutMode'
import { evaluateFoamDarts, evaluateLayerSeams, type HeadRegions } from '../model/regions'
import { dartLines, dartV, onFoamEdge, type EvalDart } from '../model/darts'
import { pointInPoly } from '../model/paramPath'
import {
  BOUNDARY_SEAMS,
  MARK_PREFIX,
  polyProject,
  seamLines,
  splineThrough,
  type EvalSeam,
  type SeamHandle,
  type SeamLayout,
  type UV,
} from '../model/furSeams'
import { newSeamId, type FoamDart, type FurFill, type FurSeam, type SeamEnd } from '../model/design'
import { storedCheck, useStore } from '../state/store'
import { applyPick, type PickTarget } from '../model/picking'
import type { Vec3 } from '../geometry/vec'
import type { FurCheck } from '../pattern/buildPattern'
import {
  activeSeamLayer,
  blocksSeamTools,
  FAINT_SEAM_COLORS,
  FOAM_SEAM_COLORS,
  HOT_PREFIX,
  layerLayout,
  NOSE_EDGE_PREFIX,
  otherLayerShown,
  PART_PREFIX,
  pieceSelection,
  removeSeamById,
  selectedPiecePoint,
  SEAM_COLORS,
  SEWN_PARTS,
  stretchTintShown,
} from '../state/seamActions'
import { furCheckKey } from '../hooks/useFurCheck'
import { colourSeamsOf, noseEdges, type ColourSeam } from '../model/colourSeams'
import { handleRadius, isDoubleTap, tapSlop, TouchCount, type Tap } from '../viewTools'
import { useSeamDraft, type DraftCommand } from '../state/seamDraft'
import { insidePoint, keptName } from '../model/pieceNames'
import type { Marking } from '../model/design'

/** Lift of the drawn seam lines off the head surface (mm). */
const LIFT = 1.4
/** The other layer, drawn faintly, lies under the edited layer's lines. */
const FAINT_LIFT = 0.9
const SNAP_PX = 12
const PICK_PX = 9
/** How near (px) a click must land to a worst-spot marker to select it. */
const HOT_PX = 12

const COLORS = SEAM_COLORS

const mirrorUV = (p: UV): UV => [-p[0], p[1]]

interface ScreenLine {
  seam: string
  /** The mirror copy of the seam (or the right-hand edge for '@bottom'). */
  flip: boolean
  uv: UV[]
  xy: (Vector2 | null)[]
}

/** A seam end on the other side of the head: the same end, seen from the mirror. */
function flipped(x: SeamEnd | null): SeamEnd | null {
  if (!x) return null
  const y = { ...x }
  if (y.flip) delete y.flip
  else y.flip = true
  return y
}

/** A handle of a foam dart being dragged. */
interface DartDrag {
  dart: EvalDart
  handle: SeamHandle
  copy: boolean
}

interface Drag {
  seam: EvalSeam
  handle: SeamHandle
  copy: boolean
}

interface Draft {
  pts: UV[]
  start: SeamEnd | null
}

function surfacePoint(model: HeadBase, [u, v]: UV, lift = LIFT): Vec3 {
  const z = model.zOfV(v)
  const p = model.point(z, u)
  if (lift === 0) return p
  const n = model.normal(z, u)
  return [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift]
}

/** The runs of a polyline outside the head's openings. */
function splitAtOpenings(line: UV[], regions: HeadRegions | null): UV[][] {
  if (!regions) return [line]
  const holes = [[regions.eyes.L], [regions.eyes.R], ...regions.nose, ...regions.neck]
  const out: UV[][] = []
  let cur: UV[] = []
  for (const p of line) {
    if (holes.some((h) => pointInPoly(p[0], p[1], h))) {
      if (cur.length > 1) out.push(cur)
      cur = []
    } else cur.push(p)
  }
  if (cur.length > 1) out.push(cur)
  return out
}

/**
 * What a seam end on a colour or centre seam sits on: the centre line (top or bottom), or the edge of the marking
 * that makes the colour edge (of two overlapping markings, the later one: it is the one cut along that line).
 */
function colourTarget(c: ColourSeam, markings: readonly Marking[]): string | null {
  if (c.kind === 'centre') {
    const mid = c.pts[Math.floor(c.pts.length / 2)]
    return Math.abs(mid[0]) < Math.PI / 2 ? '@centre' : '@bottom'
  }
  const order = (r: ColourSeam['regions'][number]) => (r.marking ? markings.findIndex((m) => m.id === r.marking!.id) : -1)
  const [a, b] = c.regions
  const r = order(a) >= order(b) ? a : b
  return r.marking ? `${MARK_PREFIX}${r.marking.id}` : null
}

/** The centre lines of the head, (u, v), as the guides draw them: the top ('@centre') and the bottom ('@bottom'). */
function guideLine(id: '@centre' | '@bottom'): UV[] {
  const uv: UV[] = []
  for (let i = 0; i <= 60; i++) uv.push(id === '@bottom' ? [Math.PI, i / 60] : [0, i / 60])
  return uv
}

/** Does drawn seam `id` (transitively) end on seam `target`? */
function dependsOn(seams: FurSeam[], id: string, target: string, seen = new Set<string>()): boolean {
  if (id === target) return true
  if (seen.has(id)) return false
  seen.add(id)
  const s = seams.find((x) => x.id === id)
  if (!s) return false
  return [s.start?.seam, s.end?.seam].some((t) => !!t && dependsOn(seams, t, target, seen))
}

/**
 * Editing the fur seams on the 3D head: drag a seam's handles, draw new seams
 * (click points, starting and ending on seams), and fill pieces with colour.
 */
export function SeamEditor({ model, regions, check }: { model: HeadBase; regions: HeadRegions | null; check: FurCheck | null }) {
  const design = useStore((s) => s.design)
  const editor = useStore((s) => s.seamEditor)
  // The layer edited: the fur's seams, or the foam base's in Seams › Foam seams (drawn in browns).
  const layer = useStore(activeSeamLayer)
  const foam = layer === 'foam'
  const LC = foam ? FOAM_SEAM_COLORS : SEAM_COLORS
  const layout = useMemo<SeamLayout>(() => evaluateLayerSeams(model, design, layer), [model, design, layer])
  const dangling = useMemo(() => new Set((foam ? regions?.foamDangling : regions?.danglingSeams) ?? []), [regions, foam])
  const { gl, camera, scene } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null

  const [draft, setDraft] = useState<Draft | null>(null)
  // The foam's darts (none on the fur), and a dart being added: its start on an edge, waiting for the tip.
  const darts = useMemo<EvalDart[]>(() => (foam ? evaluateFoamDarts(model, design, layout) : []), [foam, model, design, layout])
  const [dartDraft, setDartDraft] = useState<{ uv: UV; start: SeamEnd | null } | null>(null)
  // Each dart as a V from its edge to its tip (both sides when mirrored); a dart that is not cut is dashed red.
  const dart3D = useMemo(() => {
    const bad = new Set((regions?.dartCuts ?? []).filter((c) => c.problem).map((c) => `${c.id}${c.mirrored ? 'm' : ''}`))
    const out: { id: string; key: string; sides: { uv: UV[]; pts: Vec3[]; nrm: Vec3[] }[]; bad: boolean }[] = []
    for (const d of darts)
      dartLines(d).forEach((line, k) => {
        if (line.length < 2) return
        const sides = dartV(model, line).map((uv) => ({
          uv,
          pts: uv.map((p) => surfacePoint(model, p, LIFT + 0.2)),
          nrm: uv.map((p) => model.normal(model.zOfV(p[1]), p[0])),
        }))
        out.push({ id: d.id, key: `${d.id}${k}`, sides, bad: bad.has(`${d.id}${k ? 'm' : ''}`) })
      })
    return out
  }, [darts, model, regions])
  const [hover, setHover] = useState<{ uv: UV; snap: boolean } | null>(null)
  // The line a seam point or end snaps onto (drawing, or dragging a drawn seam's end), lit up under the pointer.
  const [snapLine, setSnapLine] = useState<UV[] | null>(null)
  const [hoverSeam, setHoverSeam] = useState<string | null>(null)

  // The other layer, when shown faintly: its seams in use (and the foam's darts as a V), thin and pale, a little
  // below the edited layer's lines so those stay on top where the two share a seam. Never picked, no handles.
  const other = useStore(otherLayerShown)
  const faint3D = useMemo(() => {
    if (!other) return []
    const lay = evaluateLayerSeams(model, design, other)
    const out: Vec3[][] = []
    const add = (uv: UV[]) => out.push(uv.map((p) => surfacePoint(model, p, FAINT_LIFT)))
    for (const s of lay.seams) if (!s.hidden) for (const line of seamLines(s)) splitAtOpenings(line, regions).forEach(add)
    if (other === 'foam')
      for (const d of evaluateFoamDarts(model, design, lay)) for (const line of dartLines(d)) if (line.length >= 2) dartV(model, line).forEach(add)
    return out
  }, [other, model, design, regions])

  // 3D polylines for every seam (both sides)
  const lines3D = useMemo(() => {
    const out: { seam: EvalSeam; flip: boolean; uv: UV[]; pts: Vec3[]; nrm: Vec3[] }[] = []
    for (const s of layout.seams) {
      if (s.hidden && editor.selected !== s.id && editor.tool !== 'select') continue
      seamLines(s).forEach((line, i) => {
        // not drawn across the eye, nose and neck openings
        for (const uv of splitAtOpenings(line, regions)) {
          const pts: Vec3[] = []
          const nrm: Vec3[] = []
          for (const p of uv) {
            const z = model.zOfV(p[1])
            const n = model.normal(z, p[0])
            const q = model.point(z, p[0])
            pts.push([q[0] + n[0] * LIFT, q[1] + n[1] * LIFT, q[2] + n[2] * LIFT])
            nrm.push(n)
          }
          out.push({ seam: s, flip: i === 1, uv, pts, nrm })
        }
      })
    }
    return out
  }, [layout, model, regions, editor.selected, editor.tool])

  // 3D polylines for the colour and centre seams: seams of the pattern that are in no layout seam.
  // They can be selected (for their card) but not moved.
  const colour3D = useMemo(() => {
    const out: { seam: ColourSeam; pts: Vec3[]; edge: Vec3[]; nrm: Vec3[] }[] = []
    // Colour seams are the fur's: the foam layer has none.
    if (!regions || foam) return out
    for (const seam of colourSeamsOf(regions)) {
      const pts: Vec3[] = []
      const edge: Vec3[] = []
      const nrm: Vec3[] = []
      for (const p of seam.pts) {
        const z = model.zOfV(p[1])
        const n = model.normal(z, p[0])
        const q = model.point(z, p[0])
        pts.push([q[0] + n[0] * (LIFT + 0.3), q[1] + n[1] * (LIFT + 0.3), q[2] + n[2] * (LIFT + 0.3)])
        edge.push([q[0] + n[0] * LIFT, q[1] + n[1] * LIFT, q[2] + n[2] * LIFT])
        nrm.push(n)
      }
      out.push({ seam, pts, edge, nrm })
    }
    return out
  }, [regions, model, foam])

  // The cuts the pattern makes by itself across pieces that are too curved (from a check of the
  // design as it is now): dashed, selectable for their card, never moved.
  const settings = useStore((s) => s.pattern.settings)
  const checkKey = useStore((s) => storedCheck(s, layer).key)
  const liveKey = useMemo(() => furCheckKey(design, settings, layer), [design, settings, layer])
  const cuts = check && checkKey === liveKey ? check.cuts : null
  const cut3D = useMemo(() => {
    const out: { id: string; uv: UV[]; pts: Vec3[]; edge: Vec3[]; nrm: Vec3[] }[] = []
    for (const c of cuts ?? [])
      for (const line of c.lines) {
        const pts: Vec3[] = []
        const edge: Vec3[] = []
        const nrm: Vec3[] = []
        for (const p of line) {
          const z = model.zOfV(p[1])
          const n = model.normal(z, p[0])
          const q = model.point(z, p[0])
          pts.push([q[0] + n[0] * (LIFT + 0.3), q[1] + n[1] * (LIFT + 0.3), q[2] + n[2] * (LIFT + 0.3)])
          edge.push([q[0] + n[0] * LIFT, q[1] + n[1] * LIFT, q[2] + n[2] * LIFT])
          nrm.push(n)
        }
        out.push({ id: `cut:${c.key}`, uv: line, pts, edge, nrm })
      }
    return out
  }, [cuts, model])

  // The edge of the fur round the nose: drawn like a colour seam, selectable for its card, never moved.
  const nose3D = useMemo(() => {
    if (foam) return []
    const out: { id: string; uv: UV[]; pts: Vec3[]; edge: Vec3[]; nrm: Vec3[] }[] = []
    if (!regions) return out
    noseEdges(regions).forEach((line, i) => {
      const pts: Vec3[] = []
      const edge: Vec3[] = []
      const nrm: Vec3[] = []
      for (const p of line) {
        const z = model.zOfV(p[1])
        const n = model.normal(z, p[0])
        const q = model.point(z, p[0])
        pts.push([q[0] + n[0] * (LIFT + 0.3), q[1] + n[1] * (LIFT + 0.3), q[2] + n[2] * (LIFT + 0.3)])
        edge.push([q[0] + n[0] * LIFT, q[1] + n[1] * LIFT, q[2] + n[2] * LIFT])
        nrm.push(n)
      }
      out.push({ id: `${NOSE_EDGE_PREFIX}${i}`, uv: line, pts, edge, nrm })
    })
    return out
  }, [regions, model, foam])

  // The worst spot of each piece that is too curved: a red marker shown with the stretch tint, selectable
  // for its card (`hot:<piece key>`; both markers of a mirrored pair select the same card).
  const tintShown = useStore(stretchTintShown)
  const hotspots = useMemo(() => {
    if (!check || !tintShown || check.layer !== layer) return []
    const out: { id: string; pos: Vec3; nrm: Vec3 }[] = []
    const add = (key: string, uv: UV) =>
      out.push({ id: `${HOT_PREFIX}${key}`, pos: surfacePoint(model, uv, 3), nrm: model.normal(model.zOfV(uv[1]), uv[0]) })
    for (const p of check.pieces) {
      if (p.status !== 'stretch') continue
      add(p.key, p.hotspot)
      if (p.pair) add(p.key, mirrorUV(p.hotspot))
    }
    return out
  }, [check, tintShown, model, layer])

  // latest values for the DOM handlers
  const activeDraft = editor.tool === 'draw' ? draft : null
  const activeDart = editor.tool === 'dart' ? dartDraft : null
  const live = useRef({ layout, lines3D, colour3D, cut3D, nose3D, design, editor, draft: activeDraft, regions, model, controls, darts, dart3D, dartDraft: activeDart, hot3D: hotspots })
  useLayoutEffect(() => {
    live.current = { layout, lines3D, colour3D, cut3D, nose3D, design, editor, draft: activeDraft, regions, model, controls, darts, dart3D, dartDraft: activeDart, hot3D: hotspots }
  })
  // The draft, for the Finish / Undo point / Cancel buttons that stand in for the keys on touch screens.
  useEffect(() => {
    useSeamDraft.setState({ draft: activeDraft ? { kind: 'seam', points: activeDraft.pts.length } : activeDart ? { kind: 'dart', points: 1 } : null })
  }, [activeDraft, activeDart])
  useEffect(() => () => useSeamDraft.setState({ draft: null }), [])
  const drag = useRef<Drag | null>(null)
  const dartDrag = useRef<DartDrag | null>(null)

  useEffect(() => {
    const el = gl.domElement
    const host = el.parentElement ?? el
    const ray = new Raycaster()
    const ndc = new Vector2()
    const camPos = new Vector3()

    const toNdc = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      return r
    }
    const project = (p: Vec3, n: Vec3 | null, rect: DOMRect): Vector2 | null => {
      camera.getWorldPosition(camPos)
      if (n) {
        // facing the camera, or only just turned away at the silhouette
        const dx = camPos.x - p[0]
        const dy = camPos.y - p[1]
        const dz = camPos.z - p[2]
        if ((dx * n[0] + dy * n[1] + dz * n[2]) / Math.hypot(dx, dy, dz) < -0.2) return null
      }
      const v = new Vector3(p[0], p[1], p[2]).project(camera)
      if (v.z > 1) return null
      return new Vector2(((v.x + 1) / 2) * rect.width, ((1 - v.y) / 2) * rect.height)
    }
    const cursor = (e: PointerEvent | MouseEvent, rect: DOMRect) => new Vector2(e.clientX - rect.left, e.clientY - rect.top)

    /** The head point under the cursor, as (u, v), unless an ear or eye is in front. */
    const hitHead = (e: PointerEvent | MouseEvent): UV | null => {
      toNdc(e)
      ray.setFromCamera(ndc, camera)
      const targets: Object3D[] = []
      // The hair puff, cheek fluff and fur neck let the seam tools through to the head underneath.
      scene.traverse((o) => {
        if (blocksSeamTools(o.userData)) targets.push(o)
      })
      const hit = ray.intersectObjects(targets, false)[0]
      if (!hit || !hit.object.userData.headSurface || !hit.uv) return null
      return [hit.uv.x * 2 * Math.PI - Math.PI, Math.max(0, Math.min(1, hit.uv.y))]
    }

    /** The nearest part with a pick target (an ear, an eye) under the pointer, if it is nearer than the head. */
    const hitPart = (e: PointerEvent | MouseEvent): PickTarget | null => {
      toNdc(e)
      ray.setFromCamera(ndc, camera)
      const targets: Object3D[] = []
      scene.traverse((o) => {
        if (o.userData.skin) targets.push(o)
      })
      const hit = ray.intersectObjects(targets, false)[0]
      return (hit?.object.userData.pick as PickTarget | undefined) ?? null
    }

    const screenLines = (rect: DOMRect, include: (seam: string) => boolean): ScreenLine[] => {
      const { lines3D: L, colour3D: C, model: m, editor: ed, design: des } = live.current
      const out: ScreenLine[] = []
      for (const l of L) {
        if (l.seam.hidden || !include(l.seam.id)) continue
        out.push({ seam: l.seam.id, flip: l.flip, uv: l.uv, xy: l.pts.map((p, i) => project(p, l.nrm[i], rect)) })
      }
      // The colour edges (an end there sits on the marking's edge) and the centre seams (on the centre line): the
      // black lines are seams of the pattern too.
      for (const c of C) {
        const id = colourTarget(c.seam, des.markings)
        if (!id || !include(id)) continue
        out.push({ seam: id, flip: false, uv: c.seam.pts, xy: c.pts.map((p, i) => project(p, c.nrm[i], rect)) })
      }
      // the bottom centre line, and the top centre line for mirrored seams (both drawn as dotted guides)
      const extra: [string, boolean][] = [['@bottom', false]]
      if (ed.tool === 'draw' ? ed.mirror : true) extra.push(['@centre', false])
      for (const [id, flip] of extra) {
        if (!include(id)) continue
        const uv = guideLine(id as '@centre' | '@bottom')
        out.push({
          seam: id,
          flip,
          uv,
          xy: uv.map((p) => {
            const z = m.zOfV(p[1])
            return project(surfacePoint(m, p), m.normal(z, p[0]), rect)
          }),
        })
      }
      return out
    }

    /** Nearest seam line to the cursor within `px`: the point on it (u, v) and the attachment. */
    const nearestLine = (c: Vector2, lines: ScreenLine[], px: number) => {
      let best: { line: ScreenLine; uv: UV; d: number } | null = null
      for (const l of lines) {
        for (let i = 1; i < l.xy.length; i++) {
          const a = l.xy[i - 1]
          const b = l.xy[i]
          if (!a || !b) continue
          const dx = b.x - a.x
          const dy = b.y - a.y
          const l2 = dx * dx + dy * dy
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l2)) : 0
          const d = Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y)
          if (d < px && (!best || d < best.d)) {
            const ua = l.uv[i - 1]
            const ub = l.uv[i]
            best = { line: l, uv: [ua[0] + (ub[0] - ua[0]) * t, ua[1] + (ub[1] - ua[1]) * t], d }
          }
        }
      }
      return best
    }

    /** Attachment for a point on a seam line (t along the target's own polyline). */
    const attachTo = (line: ScreenLine, uv: UV, fromRight: boolean): { end: SeamEnd; uv: UV } => {
      const { layout: lay } = live.current
      // on a colour edge: the end keeps its point, which the seam engine puts on the marking's edge
      if (line.seam.startsWith(MARK_PREFIX)) return { end: { seam: line.seam, t: 0 }, uv }
      if (line.seam === '@bottom' || line.seam === '@centre') {
        const b = BOUNDARY_SEAMS[line.seam]
        const flip = line.seam === '@bottom' && fromRight
        const pr = polyProject(b.pts, [Math.abs(uv[0]), uv[1]])
        const end: SeamEnd = { seam: line.seam, t: pr.t }
        if (flip) end.flip = true
        return { end, uv: flip ? mirrorUV(pr.uv) : pr.uv }
      }
      const target = lay.byId.get(line.seam)!
      const pts = target.closed ? [...target.pts, target.pts[0]] : target.pts
      const pr = polyProject(pts, line.flip ? mirrorUV(uv) : uv)
      const end: SeamEnd = { seam: line.seam, t: pr.t }
      if (line.flip) end.flip = true
      return { end, uv: line.flip ? mirrorUV(pr.uv) : pr.uv }
    }

    const handlesOnScreen = (rect: DOMRect) => {
      const { layout: lay, editor: ed, model: m, darts: D } = live.current
      const seam = ed.selected ? lay.byId.get(ed.selected) : null
      const sel = D.find((d) => d.id === ed.selected) ?? (seam && !seam.hidden ? seam : null)
      if (!sel) return []
      const out: { handle: SeamHandle; copy: boolean; xy: Vector2 }[] = []
      for (const h of sel.handles) {
        for (const copy of sel.mirror ? [false, true] : [false]) {
          const uv = copy ? mirrorUV(h.uv) : h.uv
          const z = m.zOfV(uv[1])
          const xy = project(surfacePoint(m, uv), m.normal(z, uv[0]), rect)
          if (xy) out.push({ handle: h, copy, xy })
        }
      }
      return out
    }

    const pickHandle = (e: PointerEvent | MouseEvent) => {
      const rect = el.getBoundingClientRect()
      const c = cursor(e, rect)
      // a fingertip is wider than a cursor (a double-click is a mouse event)
      const radius = handleRadius('pointerType' in e ? e.pointerType : 'mouse')
      let best: { handle: SeamHandle; copy: boolean; d: number } | null = null
      for (const h of handlesOnScreen(rect)) {
        const d = h.xy.distanceTo(c)
        if (d < radius && (!best || d < best.d)) best = { handle: h.handle, copy: h.copy, d }
      }
      return best
    }

    const pickSeam = (e: PointerEvent | MouseEvent): string | null => {
      const rect = el.getBoundingClientRect()
      const c = cursor(e, rect)
      const { lines3D: L, colour3D: C, cut3D: K, nose3D: N } = live.current
      const lines: ScreenLine[] = L.map((l) => ({
        seam: l.seam.id,
        flip: l.flip,
        uv: l.uv,
        xy: l.pts.map((p, i) => project(p, l.nrm[i], rect)),
      }))
      for (const l of C) lines.push({ seam: l.seam.id, flip: false, uv: l.seam.pts, xy: l.pts.map((p, i) => project(p, l.nrm[i], rect)) })
      for (const l of K) lines.push({ seam: l.id, flip: false, uv: l.uv, xy: l.pts.map((p, i) => project(p, l.nrm[i], rect)) })
      for (const l of N) lines.push({ seam: l.id, flip: false, uv: l.uv, xy: l.pts.map((p, i) => project(p, l.nrm[i], rect)) })
      return nearestLine(c, lines, PICK_PX)?.line.seam ?? null
    }

    /** A part sewn on by itself under the pointer (an ear zone, the fur neck, the hair, the cheek fluff), as a
     *  selection id `part:<pick target>` for its card, which names its pattern pieces. */
    const pickPart = (e: PointerEvent | MouseEvent): string | null => {
      const part = hitPart(e)
      return part && SEWN_PARTS.has(part.kind) ? `${PART_PREFIX}${JSON.stringify(part)}` : null
    }

    /** The fur piece under the pointer (`piece:<u>,<v>`), when the head is there and no sewn-on part is in front. */
    const pickPiece = (e: PointerEvent | MouseEvent): string | null => {
      const part = hitPart(e)
      if (part && part.kind !== 'piece') return null
      const P = hitHead(e)
      const rg = live.current.regions
      if (!P || !rg?.fur.some((r) => r.geom.some((poly) => pointInPoly(P[0], P[1], poly)))) return null
      return pieceSelection(P)
    }

    /** The dart under the pointer (either side of its V), if any. */
    const pickDart = (e: PointerEvent | MouseEvent): string | null => {
      const rect = el.getBoundingClientRect()
      const lines: ScreenLine[] = live.current.dart3D.flatMap((l) =>
        l.sides.map((sd) => ({ seam: l.id, flip: false, uv: sd.uv, xy: sd.pts.map((p, i) => project(p, sd.nrm[i], rect)) })),
      )
      return nearestLine(cursor(e, rect), lines, PICK_PX)?.line.seam ?? null
    }

    /** The worst-spot marker of a too-curved piece under the pointer (`hot:<piece key>`), if any. */
    const pickHot = (e: PointerEvent | MouseEvent): string | null => {
      const rect = el.getBoundingClientRect()
      const c = cursor(e, rect)
      let best: string | null = null
      let bestD = HOT_PX
      for (const h of live.current.hot3D) {
        const d = project(h.pos, h.nrm, rect)?.distanceTo(c) ?? Infinity
        if (d < bestD) [best, bestD] = [h.id, d]
      }
      return best
    }

    /**
     * A point on an edge of a foam piece near the pointer, where a dart can start: on a foam seam (the dart then
     * follows it) or on an eye or neck opening (loose). Null when no edge is near.
     */
    const edgePoint = (e: PointerEvent | MouseEvent): { uv: UV; end: SeamEnd | null } | null => {
      const { regions: rg, model: m } = live.current
      const P = hitHead(e)
      const rect = el.getBoundingClientRect()
      const c = cursor(e, rect)
      const near = nearestLine(c, screenLines(rect, () => true), SNAP_PX)
      const rings: UV[][] = rg ? [rg.eyes.L, rg.eyes.R, ...rg.neck.flat()] : []
      const openings: ScreenLine[] = rings.map((r) => {
        const uv = [...r, r[0]]
        return { seam: '@opening', flip: false, uv, xy: uv.map((p) => project(surfacePoint(m, p), m.normal(m.zOfV(p[1]), p[0]), rect)) }
      })
      const nearOpen = nearestLine(c, openings, SNAP_PX)
      if (near && (!nearOpen || near.d <= nearOpen.d)) {
        const a = attachTo(near.line, near.uv, (P ?? near.uv)[0] < 0)
        // A seam line is an edge only where it bounds a foam piece: the centre line runs through the Head top strip.
        if (!rg || onFoamEdge(m, rg.foam, a.uv)) return { uv: a.uv, end: a.end }
      }
      return nearOpen ? { uv: nearOpen.uv, end: null } : null
    }

    // ---- dragging a dart's handle: the start slides along the edges, the tip and the middle go anywhere
    const applyDartDrag = (e: PointerEvent) => {
      const d = dartDrag.current
      if (!d) return
      const st = useStore.getState()
      const { dart, handle, copy } = d
      if (handle.role === 'start') {
        const p = edgePoint(e)
        if (!p) return
        const uv: UV = copy ? mirrorUV(p.uv) : p.uv
        const start = copy ? flipped(p.end) : p.end
        st.updateDart(dart.id, (t) => {
          const points = t.points.slice()
          points[0] = uv
          return { ...t, points, start }
        })
        return
      }
      const P0 = hitHead(e)
      if (!P0) return
      const P: UV = copy ? mirrorUV(P0) : P0
      st.updateDart(dart.id, (t) => {
        const points = t.points.slice()
        points[handle.index] = P
        return { ...t, points }
      })
    }

    // ---- adding a dart: a click on an edge, then a click where the tip goes
    const clickDart = (e: PointerEvent) => {
      const cur = live.current.dartDraft
      const st = useStore.getState()
      if (!cur) {
        const p = edgePoint(e)
        if (p) setDartDraft({ uv: p.uv, start: p.end })
        // phones show the same advice in the dock hint under the view, so the toast would only cover the draft bar
        else if (!isPhoneMode(layoutModeNow())) st.showToast(`A dart starts on a foam seam or an opening: ${touchUiNow() ? 'tap' : 'click'} on one first, then where the tip goes.`)
        return
      }
      const tip = hitHead(e)
      if (!tip) return
      const { editor: ed } = live.current
      let points: [number, number][] = [cur.uv, tip]
      let start = cur.start
      // mirrored darts are stored for the left side
      if (ed.mirror && cur.uv[0] < 0) {
        points = points.map(mirrorUV)
        start = flipped(start)
      }
      const dart: FoamDart = { id: newSeamId('dart'), points, mirror: ed.mirror, start }
      st.addDart(dart)
      st.setSeamEditor({ selected: dart.id })
      setDartDraft(null)
    }

    // ---- dragging a handle
    const applyDrag = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      const { design: des } = live.current
      const P0 = hitHead(e)
      if (!P0) return
      const P: UV = d.copy ? mirrorUV(P0) : P0
      const st = useStore.getState()
      const { seam, handle } = d
      if (seam.kind === 'builtin') {
        if (handle.role === 'mid') {
          const b = handle.base!
          st.editBuiltinSeam(seam.id, (ed) => {
            const offsets = [0, 1, 2].map((k) => ed.offsets[k] ?? [0, 0]) as [number, number][]
            offsets[handle.index] = [P[0] - b[0], P[1] - b[1]]
            return { ...ed, offsets }
          })
        } else {
          const att = handle.role === 'start' ? seam.start : seam.end
          if (att) {
            // slide along the seam it sits on
            const target = att.seam.startsWith('@')
              ? BOUNDARY_SEAMS[att.seam] && { pts: BOUNDARY_SEAMS[att.seam].pts, closed: false }
              : live.current.layout.byId.get(att.seam)
            if (!target) return
            const pts = target.closed ? [...target.pts, target.pts[0]] : target.pts
            const t = polyProject(pts, att.flip ? mirrorUV(P) : P).t
            const next = { ...att, t }
            st.editBuiltinSeam(seam.id, (ed) => (handle.role === 'start' ? { ...ed, start: next } : { ...ed, end: next }))
          } else {
            const b = handle.base!
            const off: [number, number] = [P[0] - b[0], P[1] - b[1]]
            st.editBuiltinSeam(seam.id, (ed) => (handle.role === 'start' ? { ...ed, startOffset: off } : { ...ed, endOffset: off }))
          }
        }
        return
      }
      if (seam.kind !== 'custom') return
      const isEnd = !seam.closed && (handle.role === 'start' || handle.role === 'end')
      let point = P
      let end: SeamEnd | null = null
      if (isEnd) {
        const rect = el.getBoundingClientRect()
        const seams = layerLayout(des, activeSeamLayer(useStore.getState())).seams
        const lines = screenLines(rect, (id) => id !== seam.id && !dependsOn(seams, id, seam.id))
        const near = nearestLine(cursor(e, rect), lines, SNAP_PX)
        setSnapLine(near?.line.uv ?? null)
        if (near) {
          const a = attachTo(near.line, near.uv, near.uv[0] < 0)
          end = a.end
          point = a.uv
          if (d.copy) {
            point = mirrorUV(point)
            if (end.flip) delete end.flip
            else end.flip = true
          }
        }
      }
      st.updateSeam(seam.id, (s) => {
        const points = s.points.slice()
        points[handle.index] = point
        const out: FurSeam = { ...s, points }
        if (isEnd && handle.role === 'start') out.start = end
        if (isEnd && handle.role === 'end') out.end = end
        return out
      })
    }

    // ---- drawing
    /** Where a click puts a seam point: snapped onto a nearby seam (even at the silhouette), else on the head. */
    const draftPoint = (e: PointerEvent | MouseEvent) => {
      const P = hitHead(e)
      const rect = el.getBoundingClientRect()
      const lines = screenLines(rect, () => true)
      const near = nearestLine(cursor(e, rect), lines, SNAP_PX)
      if (near) {
        const a = attachTo(near.line, near.uv, (P ?? near.uv)[0] < 0)
        return { uv: a.uv, end: a.end, line: near.line.uv }
      }
      return P ? { uv: P, end: null as SeamEnd | null, line: null } : null
    }

    const commitDraft = (pts: UV[], start: SeamEnd | null, end: SeamEnd | null, closed: boolean) => {
      const { editor: ed } = live.current
      if (pts.length < (closed ? 3 : 2)) {
        setDraft(null)
        return
      }
      let points = pts
      let s0 = start
      let s1 = end
      // mirrored seams are stored for the left side
      if (ed.mirror && points.reduce((a, p) => a + p[0], 0) < 0) {
        points = points.map(mirrorUV)
        const flipEnd = (x: SeamEnd | null): SeamEnd | null => {
          if (!x) return null
          const y = { ...x }
          if (y.flip) delete y.flip
          else y.flip = true
          return y
        }
        s0 = flipEnd(s0)
        s1 = flipEnd(s1)
      }
      const seam: FurSeam = { id: newSeamId(), points, mirror: ed.mirror, closed, start: closed ? null : s0, end: closed ? null : s1 }
      useStore.getState().addSeam(seam)
      // A closed fur loop is a new patch: it is selected, its card ready for its name. A line, and any foam seam,
      // is selected itself.
      if (closed && activeSeamLayer(useStore.getState()) === 'fur') {
        const loop = splineThrough(points, true)
        useStore.getState().setSeamEditor({ selected: pieceSelection(insidePoint([[...loop, loop[0]]])) })
        useSeamDraft.setState({ nameNew: Date.now() })
      } else useStore.getState().setSeamEditor({ selected: seam.id })
      setDraft(null)
    }

    const clickDraw = (e: PointerEvent) => {
      const cur = live.current.draft
      const rect = el.getBoundingClientRect()
      const c = cursor(e, rect)
      if (cur && cur.pts.length >= 3) {
        const first = project(surfacePoint(model, cur.pts[0]), null, rect)
        if (first && first.distanceTo(c) < SNAP_PX && !cur.start) {
          commitDraft(cur.pts, null, null, true)
          return
        }
      }
      if (cur && cur.pts.length) {
        const last = project(surfacePoint(model, cur.pts[cur.pts.length - 1]), null, rect)
        if (last && last.distanceTo(c) < (e.pointerType === 'touch' ? 12 : 4)) {
          // a double click (or double-tap): finish here
          commitDraft(cur.pts, cur.start, null, false)
          return
        }
      }
      const p = draftPoint(e)
      if (!p) return
      if (!cur) {
        setDraft({ pts: [p.uv], start: p.end })
        return
      }
      if (p.end && cur.pts.length >= 1) {
        commitDraft([...cur.pts, p.uv], cur.start, p.end, false)
        return
      }
      setDraft({ ...cur, pts: [...cur.pts, p.uv] })
    }

    // ---- filling
    const clickFill = (e: PointerEvent) => {
      const { regions: rg, editor: ed, design: des } = live.current
      const st = useStore.getState()
      // The parts sewn on as their own pieces take the paint too: the ears (both share their colours),
      // the fur neck and throat, the hair puff and the cheek fluff.
      const part = hitPart(e)
      if (part && SEWN_PARTS.has(part.kind)) {
        if (ed.erase) return
        st.checkpoint()
        st.editDesign((d) => applyPick(d, rg, part, null, { color: ed.fillColor, ...(ed.fillPile !== null ? { pile: ed.fillPile } : {}) }))
        return
      }
      const P = hitHead(e)
      if (!P || !rg) return
      const region = rg.fur.find((r) => r.geom.some((poly) => pointInPoly(P[0], P[1], poly)))
      if (!region) return
      const poly = region.geom.find((p) => pointInPoly(P[0], P[1], p))!
      const inside = (f: { u: number; v: number; mirror: boolean }) =>
        pointInPoly(f.u, f.v, poly) || (f.mirror && pointInPoly(-f.u, f.v, poly))
      const on = des.furLayout.fills.filter(inside)
      const hits = on.map((f) => f.id)
      // a piece's own name stays when it is painted afresh or its paint is rubbed out
      const name = keptName(on)
      if (ed.erase) {
        const own = name ? on.filter((f) => f.name === name).pop()! : null
        if (!own) st.removeFills(hits)
        else st.setFurFills(des.furLayout.fills.filter((f) => !hits.includes(f.id) || f.id === own.id).map((f) => (f.id === own.id ? { ...f, color: null, pile: null } : f)))
      } else {
        const fill: FurFill = { id: newSeamId('f'), u: P[0], v: P[1], color: ed.fillColor, mirror: ed.fillMirror, pile: ed.fillPile }
        if (name) fill.name = name
        st.addFill(fill, hits)
      }
    }

    // ---- pointer plumbing
    let down: { x: number; y: number; id: number } | null = null
    // Touch: the fingers down (a second one is a pinch, never a tap), the pointer a handle drag follows, the last tap
    // (for a double-tap) and the last pointer's type (a double-tap also fires dblclick in some browsers).
    const fingers = new TouchCount()
    let dragId: number | null = null
    let lastTap: Tap | null = null
    let lastType = 'mouse'
    const endDrag = (id: number) => {
      setSnapLine(null)
      drag.current = null
      dartDrag.current = null
      dragId = null
      const c = live.current.controls
      if (c) c.enabled = true
      host.releasePointerCapture?.(id)
    }
    const onDown = (e: PointerEvent) => {
      lastType = e.pointerType
      if (!fingers.down(e.pointerType, e.pointerId)) {
        down = null
        setHover(null)
        setSnapLine(null)
        return
      }
      if (e.button !== 0) return
      down = { x: e.clientX, y: e.clientY, id: e.pointerId }
      const { editor: ed, layout: lay } = live.current
      // Add dart keeps the new dart selected with its handles, so they drag there too (between darts)
      const dartHandles = ed.tool === 'dart' && !live.current.dartDraft
      if (ed.tool === 'select' || dartHandles) {
        const h = pickHandle(e)
        if (h) {
          const dart = live.current.darts.find((d) => d.id === ed.selected)
          if (!dart && dartHandles) return
          if (dart) {
            useStore.getState().checkpoint()
            dartDrag.current = { dart, handle: h.handle, copy: h.copy }
          } else {
            const seam = lay.byId.get(ed.selected!)!
            if (seam.kind === 'fixed') return
            useStore.getState().checkpoint()
            drag.current = { seam, handle: h.handle, copy: h.copy }
          }
          const c = live.current.controls
          if (c) c.enabled = false
          dragId = e.pointerId
          host.setPointerCapture?.(e.pointerId)
          e.stopPropagation()
          return
        }
      }
      // no hover on a touch screen: the snap preview shows under the finger while it is down
      if (e.pointerType === 'touch' && (ed.tool === 'draw' || ed.tool === 'dart')) hoverAt(e)
    }
    const onMove = (e: PointerEvent) => {
      if (drag.current || dartDrag.current) {
        if (e.pointerId !== dragId) return
        if (drag.current) applyDrag(e)
        else applyDartDrag(e)
        return
      }
      if (e.buttons) {
        const tool = live.current.editor.tool
        if (e.pointerType === 'touch' && down?.id === e.pointerId && (tool === 'draw' || tool === 'dart')) hoverAt(e)
        return
      }
      hoverAt(e)
    }
    const hoverAt = (e: PointerEvent) => {
      const { editor: ed } = live.current
      if (ed.tool === 'draw') {
        const p = draftPoint(e)
        setHover(p ? { uv: p.uv, snap: !!p.end } : null)
        setSnapLine(p?.line ?? null)
        el.style.cursor = 'crosshair'
      } else if (ed.tool === 'fill') {
        el.style.cursor = 'cell'
      } else if (ed.tool === 'dart') {
        // the start snaps to an edge; the tip goes anywhere on the head
        if (!live.current.dartDraft && live.current.darts.some((d) => d.id === ed.selected) && pickHandle(e)) {
          setHover(null)
          el.style.cursor = 'grab'
          return
        }
        const P = live.current.dartDraft ? hitHead(e) : null
        const p = live.current.dartDraft ? (P ? { uv: P, end: null } : null) : edgePoint(e)
        setHover(p ? { uv: p.uv, snap: !live.current.dartDraft } : null)
        el.style.cursor = 'crosshair'
      } else {
        const h = pickHandle(e)
        const s = h ? null : pickSeam(e)
        setHoverSeam(s)
        el.style.cursor = h ? 'grab' : s ? 'pointer' : ''
      }
    }
    const onUp = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if (drag.current || dartDrag.current) {
        if (e.pointerId !== dragId) return
        endDrag(e.pointerId)
        down = null
        return
      }
      if (!down || e.button !== 0 || e.pointerId !== down.id) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      down = null
      const { editor: ed } = live.current
      // On touch, one finger never turns the view with these tools: the point goes where the finger lifts.
      const aims = e.pointerType === 'touch' && (ed.tool === 'draw' || ed.tool === 'dart')
      if (aims) {
        setHover(null)
        setSnapLine(null)
      }
      if (moved > tapSlop(e.pointerType) && !aims) return
      if (ed.tool === 'draw') clickDraw(e)
      else if (ed.tool === 'fill') clickFill(e)
      else if (ed.tool === 'dart') clickDart(e)
      else if (e.pointerType === 'touch' && isDoubleTap(lastTap, { t: e.timeStamp, x: e.clientX, y: e.clientY })) {
        // the finger's double-click: add or remove a point of the selected seam
        lastTap = null
        doubleAt(e)
      } else {
        if (e.pointerType === 'touch') lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY }
        useStore.getState().setSeamEditor({
          selected: pickHot(e) ?? pickDart(e) ?? pickSeam(e) ?? (activeSeamLayer(useStore.getState()) === 'foam' ? null : (pickPart(e) ?? pickPiece(e))),
        })
      }
    }
    // A cancelled touch (the browser took it over, a call came in) is a release that does nothing more.
    const onCancel = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if ((drag.current || dartDrag.current) && e.pointerId === dragId) endDrag(e.pointerId)
      if (down?.id === e.pointerId) down = null
      if (e.pointerType === 'touch') {
        setHover(null)
        setSnapLine(null)
      }
    }
    const onLostCapture = (e: PointerEvent) => {
      if ((drag.current || dartDrag.current) && e.pointerId === dragId) endDrag(e.pointerId)
    }
    const onDouble = (e: MouseEvent) => {
      if (lastType === 'touch') return
      doubleAt(e)
    }
    const doubleAt = (e: PointerEvent | MouseEvent) => {
      const { editor: ed, layout: lay, design: des } = live.current
      if (ed.tool !== 'select' || !ed.selected) return
      const seam = lay.byId.get(ed.selected)
      const custom = layerLayout(des, activeSeamLayer(useStore.getState())).seams.find((s) => s.id === ed.selected)
      if (!seam || !custom) return
      const h = pickHandle(e)
      const st = useStore.getState()
      if (h && h.handle.role === 'mid') {
        if (custom.points.length <= (custom.closed ? 3 : 2)) return
        st.checkpoint()
        st.updateSeam(custom.id, (s) => ({ ...s, points: s.points.filter((_, i) => i !== h.handle.index) }))
        return
      }
      if (h) return
      const P0 = hitHead(e)
      if (!P0) return
      // insert a point where the cursor is on the seam
      const P = custom.mirror && P0[0] < 0 && custom.points.reduce((a, p) => a + p[0], 0) > 0 ? mirrorUV(P0) : P0
      const pts = seam.handles.map((x) => x.uv)
      const n = custom.closed ? pts.length : pts.length - 1
      let best = 0
      let bestCost = Infinity
      const dd = (a: UV, b: UV) => Math.hypot((a[0] - b[0]) * 0.35, a[1] - b[1])
      for (let i = 0; i < n; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        const cost = dd(a, P) + dd(P, b) - dd(a, b)
        if (cost < bestCost) {
          bestCost = cost
          best = i
        }
      }
      st.checkpoint()
      st.updateSeam(custom.id, (s) => {
        const points = s.points.slice()
        points.splice(best + 1, 0, P)
        return { ...s, points }
      })
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
      const { editor: ed, draft: dr, layout: lay } = live.current
      if (ed.tool === 'draw' && dr) {
        if (e.key === 'Escape') setDraft(null)
        else if (e.key === 'Enter') commitDraft(dr.pts, dr.start, null, false)
        else if (e.key === 'Backspace') {
          e.preventDefault()
          setDraft(dr.pts.length > 1 ? { ...dr, pts: dr.pts.slice(0, -1) } : null)
        }
        return
      }
      if (ed.tool === 'dart' && live.current.dartDraft && e.key === 'Escape') {
        setDartDraft(null)
        return
      }
      if (e.key === 'Escape') useStore.getState().setSeamEditor({ selected: null })
      if ((e.key === 'Delete' || e.key === 'Backspace') && ed.selected) {
        e.preventDefault()
        if (live.current.darts.some((d) => d.id === ed.selected)) useStore.getState().removeDart(ed.selected)
        else removeSeamById(ed.selected, lay, live.current.darts)
      }
    }
    host.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    el.addEventListener('dblclick', onDouble)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointercancel', onCancel)
    host.addEventListener('lostpointercapture', onLostCapture)
    // The Finish / Undo point / Cancel buttons: Enter, Backspace and Esc on the draft.
    const command = (cmd: DraftCommand) => {
      const { editor: ed, draft: dr } = live.current
      if (ed.tool === 'draw' && dr) {
        if (cmd === 'cancel') setDraft(null)
        else if (cmd === 'finish') commitDraft(dr.pts, dr.start, null, false)
        else setDraft(dr.pts.length > 1 ? { ...dr, pts: dr.pts.slice(0, -1) } : null)
      } else if (ed.tool === 'dart' && live.current.dartDraft && cmd !== 'finish') setDartDraft(null)
    }
    useSeamDraft.setState({ run: command })
    return () => {
      useSeamDraft.setState({ run: null })
      window.removeEventListener('pointercancel', onCancel)
      host.removeEventListener('lostpointercapture', onLostCapture)
      host.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      el.removeEventListener('dblclick', onDouble)
      window.removeEventListener('keydown', onKey)
      el.style.cursor = ''
      const c = live.current.controls
      if (c) c.enabled = true
    }
  }, [gl, camera, scene, model])

  const selected = editor.selected ? layout.byId.get(editor.selected) : null
  const draft_ = activeDraft
  const hover_ = editor.tool === 'draw' || editor.tool === 'dart' ? hover : null
  // whose handles show: the selected dart's, or the selected seam's while it is in use
  const selDart = darts.find((d) => d.id === editor.selected) ?? null
  const handleOwner = selDart ?? (selected && !selected.hidden ? selected : null)
  // The centre lines that seams can end on, dotted: while drawing (the top one for mirrored seams only: a seam on one
  // side crosses it) and while a seam's handles are out to drag.
  const showGuides = editor.tool === 'draw' || (editor.tool === 'select' && !!handleOwner && !selDart)
  const guideTop = editor.tool !== 'draw' || editor.mirror
  const guide3D = useMemo(() => {
    const ids: ('@centre' | '@bottom')[] = guideTop ? ['@bottom', '@centre'] : ['@bottom']
    return ids.flatMap((id) => splitAtOpenings(guideLine(id), regions).map((uv) => uv.map((p) => surfacePoint(model, p, LIFT - 0.2))))
  }, [guideTop, regions, model])
  // the line a point or an end is about to snap onto
  const snapShown = snapLine && (editor.tool === 'draw' ? !!hover_?.snap : editor.tool === 'select')
  const snap3D = useMemo(
    () => (snapShown && snapLine ? splitAtOpenings(snapLine, regions).map((uv) => uv.map((p) => surfacePoint(model, p, LIFT + 0.6))) : []),
    [snapShown, snapLine, regions, model],
  )
  // the selected fur piece (and its mirror image, when the two are cut as a pair), outlined
  const piece3D = useMemo(() => {
    const at = selectedPiecePoint(editor.selected)
    if (!at || !regions || foam) return []
    const find = (u: number, v: number) => {
      for (const r of regions.fur) for (const poly of r.geom) if (pointInPoly(u, v, poly)) return { r, poly }
      return null
    }
    const a = find(at[0], at[1])
    if (!a) return []
    const polys = [a.poly]
    const b = a.r.side !== 'C' ? find(-at[0], at[1]) : null
    if (b && b.r !== a.r && b.r.panelId === a.r.panelId && (b.r.fill?.id ?? '') === (a.r.fill?.id ?? '') && b.r.color === a.r.color) polys.push(b.poly)
    return polys.flatMap((poly) => poly.map((ring) => [...ring, ring[0]].map((p) => surfacePoint(model, p as UV, LIFT + 0.4))))
  }, [editor.selected, regions, foam, model])
  const dartDraftLine = useMemo(() => {
    if (!activeDart || !hover_) return null
    return splineThrough([activeDart.uv, hover_.uv], false).map((p) => surfacePoint(model, p, LIFT + 0.3))
  }, [activeDart, hover_, model])
  const draftLine = useMemo(() => {
    if (!draft_) return null
    const pts = hover_ ? [...draft_.pts, hover_.uv] : draft_.pts
    if (pts.length < 2) return null
    return splineThrough(pts, false).map((p) => surfacePoint(model, p, LIFT + 0.3))
  }, [draft_, hover_, model])

  return (
    <group>
      {other && faint3D.map((pts, i) => <Line key={`faint${i}`} points={pts} color={FAINT_SEAM_COLORS[other]} lineWidth={1.4} />)}
      {showGuides &&
        guide3D.map((pts, i) => <Line key={`guide${i}`} points={pts} color={COLORS.guide} lineWidth={1.6} dashed dashSize={2} gapSize={3} />)}
      {piece3D.map((pts, i) => (
        <Line key={`piece${i}`} points={pts} color={COLORS.selected} lineWidth={3.2} />
      ))}
      {colour3D.map((l) => {
        const isSel = l.seam.id === editor.selected
        const width = isSel ? 4 : hoverSeam === l.seam.id ? 3.4 : 2.2
        if (l.seam.kind === 'centre')
          return <Line key={l.seam.id} points={l.pts} color={isSel ? COLORS.selected : COLORS.fixed} lineWidth={width} />
        return (
          <group key={l.seam.id}>
            {/* the light edge writes no depth, so the dark line drawn after it is never hidden by it */}
            <Line points={l.edge} color={COLORS.colourEdge} lineWidth={width + 2.6} renderOrder={1} depthWrite={false} />
            <Line points={l.pts} color={isSel ? COLORS.selected : COLORS.colour} lineWidth={width} renderOrder={2} />
          </group>
        )
      })}
      {nose3D.map((l) => {
        const isSel = l.id === editor.selected
        const width = isSel ? 4 : hoverSeam === l.id ? 3.4 : 2.2
        return (
          <group key={l.id}>
            <Line points={l.edge} color={COLORS.colourEdge} lineWidth={width + 2.6} renderOrder={1} depthWrite={false} />
            <Line points={l.pts} color={isSel ? COLORS.selected : COLORS.colour} lineWidth={width} renderOrder={2} />
          </group>
        )
      })}
      {cut3D.map((l, i) => {
        const isSel = l.id === editor.selected
        const width = isSel ? 3.6 : hoverSeam === l.id ? 3 : 2
        return (
          <group key={`${l.id}-${i}`}>
            <Line points={l.edge} color={COLORS.colourEdge} lineWidth={width + 2.6} dashed dashSize={5} gapSize={4} renderOrder={1} depthWrite={false} />
            <Line points={l.pts} color={isSel ? COLORS.selected : COLORS.colour} lineWidth={width} dashed dashSize={5} gapSize={4} renderOrder={2} />
          </group>
        )
      })}
      {lines3D.map((l, i) => {
        const s = l.seam
        const isSel = s.id === editor.selected
        const color = isSel
          ? COLORS.selected
          : s.hidden
            ? COLORS.hidden
            : dangling.has(s.id)
              ? COLORS.dangling
              : s.kind === 'custom'
                ? LC.custom
                : s.kind === 'fixed'
                  ? COLORS.fixed
                  : LC.builtin
        const width = isSel ? 4 : hoverSeam === s.id ? 3.5 : s.hidden ? 1.5 : 2.4
        return <Line key={`${s.id}-${i}`} points={l.pts} color={color} lineWidth={width} dashed={s.hidden} dashSize={4} gapSize={3} />
      })}
      {dart3D.map((l) => {
        const isSel = l.id === editor.selected
        const color = isSel ? COLORS.selected : l.bad ? COLORS.dangling : LC.builtin
        return l.sides.map((sd, k) => (
          <Line key={`${l.key}-${k}`} points={sd.pts} color={color} lineWidth={isSel ? 3.5 : 2.6} dashed={l.bad} dashSize={4} gapSize={3} />
        ))
      })}
      {handleOwner &&
        handleOwner.handles.flatMap((h, i) =>
          (handleOwner.mirror ? [false, true] : [false]).map((copy) => {
            const uv = copy ? mirrorUV(h.uv) : h.uv
            const p = surfacePoint(model, uv, 2)
            const color = h.attached ? '#ffffff' : h.role === 'mid' ? COLORS.selected : '#ffd8a8'
            return (
              <mesh key={`h${i}${copy ? 'm' : ''}`} position={p}>
                <sphereGeometry args={[h.role === 'mid' ? 3.6 : 4.2, 16, 12]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} roughness={0.4} />
              </mesh>
            )
          }),
        )}
      {snap3D.map((pts, i) => (
        <Line key={`snap${i}`} points={pts} color={COLORS.snap} lineWidth={5} transparent opacity={0.7} />
      ))}
      {draftLine && <Line points={draftLine} color={LC.draft} lineWidth={3} dashed dashSize={5} gapSize={3} />}
      {dartDraftLine && <Line points={dartDraftLine} color={LC.builtin} lineWidth={3} dashed dashSize={5} gapSize={3} />}
      {activeDart && (
        <mesh position={surfacePoint(model, activeDart.uv, 2)}>
          <sphereGeometry args={[4.2, 14, 10]} />
          <meshStandardMaterial color={activeDart.start ? '#ffffff' : LC.builtin} />
        </mesh>
      )}
      {draft_ &&
        draft_.pts.map((p, i) => (
          <mesh key={`d${i}`} position={surfacePoint(model, p, 2)}>
            <sphereGeometry args={[i === 0 ? 4.2 : 3.2, 14, 10]} />
            <meshStandardMaterial color={i === 0 && draft_.start ? '#ffffff' : LC.draft} />
          </mesh>
        ))}
      {hover_ && (
        <mesh position={surfacePoint(model, hover_.uv, 2)}>
          <sphereGeometry args={[hover_.snap ? 4.6 : 2.6, 14, 10]} />
          <meshStandardMaterial color={hover_.snap ? '#ffffff' : LC.draft} transparent opacity={0.85} />
        </mesh>
      )}
      {hotspots.map((p, i) => {
        const sel = p.id === editor.selected
        const c = sel ? LC.selected : '#e03131'
        return (
          <mesh key={`x${i}`} position={p.pos}>
            <sphereGeometry args={[sel ? 6 : 5, 16, 12]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.5} />
          </mesh>
        )
      })}
    </group>
  )
}
