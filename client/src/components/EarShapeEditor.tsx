/**
 * Ear shape editor: both ears as seen from the front, flat, with handles to drag the tip (its
 * lean and the ear's height), where and how much each edge curves, and a notch. While the ears
 * match, dragging either one changes both; once they differ, each ear has its own handles.
 */
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { clamp } from '../geometry/vec'
import { earParamsFor, type EarSide, type EarSideShape } from '../model/design'
import { EarModel } from '../model/earModel'
import { earWrap, flatFrontLayers, type FrontLook } from '../model/earWrap'
import { PARAM_DEF_MAP, type HeadParams } from '../model/params'
import { earTipLook } from '../render/featureGeometry'
import { useStore } from '../state/store'
import { Choice } from './Controls'

type Handle = 'tip' | 'inner' | 'outer' | 'notch'

const W = 300
const H = 190
/** Screen x of the ears' base centres: the character's right ear on the left of the screen, as in the front view. */
const CX = [W / 2 - 72, W / 2 + 72]
const BASE_Y = H - 26
const SIDES: EarSide[] = ['right', 'left']

const HANDLE_TITLES: Record<Handle, string> = {
  tip: 'Tip: drag sideways to lean it, up or down for the ear’s height',
  inner: 'Inner edge: drag sideways to bow it out or curve it in, up or down for where it curves most',
  outer: 'Outer edge: drag sideways to bow it out or curve it in, up or down for where it curves most',
  notch: 'Notch: drag into the ear to cut a nick in its edge (either edge), up or down to move it',
}

const r2 = (v: number) => Math.round(v * 100) / 100

function bounded(key: keyof HeadParams, v: number, round = r2): number {
  const d = PARAM_DEF_MAP[key]
  return round(clamp(v, d.min, d.max))
}

/** Pixels per mm that fit both ears, each in its half of the canvas. */
function scaleFor(ears: EarModel[]): number {
  const tall = Math.max(...ears.map((e) => e.H))
  const reach = Math.max(...ears.flatMap((e) => e.outline(32).map(([x]) => Math.abs(x))))
  return Math.min((BASE_Y - 22) / tall, (W / 4 - 6) / reach, 1.6)
}

/** Ear frame (mm: x to the outer edge, y up from the base) to screen, for screen slot `i` (0 left, 1 right). */
function toScreen(k: number, i: number, x: number, y: number): [number, number] {
  const sgn = i === 1 ? 1 : -1
  return [CX[i] + sgn * x * k, BASE_Y - y * k]
}

function fromScreen(k: number, i: number, sx: number, sy: number): [number, number] {
  const sgn = i === 1 ? 1 : -1
  return [(sgn * (sx - CX[i])) / k, (BASE_Y - sy) / k]
}

function handlePoints(ear: EarModel): Record<Handle, [number, number]> {
  const p = ear.p
  const at = (s: number, side: 1 | -1): [number, number] => {
    const e = ear.edges(s)
    return [e.x0 + side * (side > 0 ? e.outer : e.inner), s * ear.H]
  }
  return {
    tip: [ear.edges(1).x0, ear.H],
    inner: at(p.earInnerPeak, -1),
    outer: at(p.earOuterPeak, 1),
    notch: at(p.earNotchAt, p.earNotch < 0 ? -1 : 1),
  }
}

/** The shape change for dragging `h` of an ear with params `p` to (x, y) mm in its frame. */
function dragTo(p: HeadParams, h: Handle, x: number, y: number): Partial<EarSideShape> {
  if (h === 'tip') {
    const height = bounded('earHeight', y, Math.round)
    return { earHeight: height, earTipLean: bounded('earTipLean', x / (p.earWidth / 2)) }
  }
  // The other handles work at a height along the ear.
  const ear = new EarModel(p)
  if (h === 'notch') {
    const at = bounded('earNotchAt', y / ear.H)
    const plain = new EarModel({ ...p, earNotch: 0 }).edges(at)
    const out = x >= plain.x0
    const edge = out ? plain.outer : plain.inner
    const depth = edge > 1e-6 ? 1 - Math.abs(x - plain.x0) / edge : 0
    const notch = Math.max(0, depth)
    return { earNotchAt: at, earNotch: bounded('earNotch', out ? notch : -notch) }
  }
  const inner = h === 'inner'
  const peakKey = inner ? 'earInnerPeak' : 'earOuterPeak'
  const curveKey = inner ? 'earInnerCurve' : 'earOuterCurve'
  const s = bounded(peakKey, y / ear.H)
  // At its peak height the curve applies in full; dividing by the edge with no curve (but any
  // notch) leaves just the curve.
  const e = new EarModel({ ...p, [peakKey]: s, [curveKey]: 0 }).edges(s)
  const reach = inner ? e.x0 - x : x - e.x0
  const plain = inner ? e.inner : e.outer
  const curve = plain > 1e-6 ? reach / plain - 1 : 0
  return { [peakKey]: s, [curveKey]: bounded(curveKey, curve) }
}

function ringPath(pts: [number, number][], map: (x: number, y: number) => [number, number]): string {
  return (
    pts
      .map(([x, y], i) => {
        const [sx, sy] = map(x, y)
        return `${i ? 'L' : 'M'}${sx.toFixed(1)},${sy.toFixed(1)}`
      })
      .join('') + 'Z'
  )
}

function outlinePath(ear: EarModel, map: (x: number, y: number) => [number, number]): string {
  // Plenty of points so a notch keeps its point.
  return ringPath(ear.outline(ear.p.earNotch ? 160 : 64), map)
}

export function EarShapeEditor() {
  const design = useStore((s) => s.design)
  const earEdit = useStore((s) => s.earEdit)
  const setEarEdit = useStore((s) => s.setEarEdit)
  const setEarParams = useStore((s) => s.setEarParams)
  const checkpoint = useStore((s) => s.checkpoint)
  const svg = useRef<SVGSVGElement>(null)
  // `off`: from the pointer to the handle's centre (mm) when grabbed, so a handle doesn't jump to the pointer.
  const [drag, setDrag] = useState<{ handle: Handle; slot: number; k: number; off: [number, number] } | null>(null)
  const differ = !!design.earRight
  const params = SIDES.map((side) => earParamsFor(design, side))
  const ears = params.map((p) => new EarModel(p))
  // The fronts (border, inner ear, tip, tuft) change only with the ears' shape, the band and the colours.
  const looks: FrontLook[] = SIDES.map((side) => ({
    back: design.colors.earOuter,
    inner: design.colors.innerEar,
    tip: earTipLook(design, side),
    fluff: design.earFluff,
  }))
  const frontsKey = JSON.stringify([params, looks])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fronts = useMemo(() => ears.map((ear, slot) => flatFrontLayers(ear, earWrap(params[slot]), looks[slot])), [frontsKey])
  // Hold the scale still while dragging (the tip changes the ear's height).
  const k = drag?.k ?? scaleFor(ears)

  const local = (e: ReactPointerEvent, slot: number): [number, number] => {
    const box = svg.current!.getBoundingClientRect()
    const sx = ((e.clientX - box.left) / box.width) * W
    const sy = ((e.clientY - box.top) / box.height) * H
    return fromScreen(k, slot, sx, sy)
  }
  const start = (handle: Handle, slot: number) => (e: ReactPointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    checkpoint()
    if (differ) setEarEdit(SIDES[slot])
    const [px, py] = local(e, slot)
    const [hx, hy] = handlePoints(ears[slot])[handle]
    setDrag({ handle, slot, k, off: [hx - px, hy - py] })
  }
  const move = (e: ReactPointerEvent) => {
    if (!drag) return
    const [x, y] = local(e, drag.slot)
    const p = params[drag.slot]
    const change = dragTo(p, drag.handle, x + drag.off[0], y + drag.off[1])
    if (Object.entries(change).some(([key, v]) => p[key as keyof HeadParams] !== v)) setEarParams(SIDES[drag.slot], change)
  }

  return (
    <div className="eye-editor ear-editor">
      <svg
        ref={svg}
        className={`eye-canvas ${drag ? 'dragging' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={move}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        onLostPointerCapture={() => setDrag(null)}
        role="group"
        aria-label="Ear shape: drag the handles"
      >
        <line x1={W / 2} y1={10} x2={W / 2} y2={H - 6} className="eye-canvas-mid" />
        <line x1={8} y1={BASE_Y} x2={W - 8} y2={BASE_Y} className="eye-canvas-mid" />
        {ears.map((ear, slot) => {
          const side = SIDES[slot]
          const map = (x: number, y: number) => toScreen(k, slot, x, y)
          const pts = handlePoints(ear)
          const editing = differ && earEdit === side
          return (
            <g key={side} className={`ear-edit ${editing ? 'editing' : ''}`} onPointerDown={() => differ && setEarEdit(side)}>
              {fronts[slot].map((l, i) => (
                <path
                  key={i}
                  d={ringPath(l.ring, map)}
                  fill={l.color}
                  stroke={l.zone === 'fluff' ? 'rgba(0,0,0,0.25)' : l.color}
                  strokeWidth={l.zone === 'fluff' ? 0.8 : 0.5}
                  strokeLinejoin="round"
                />
              ))}
              <path d={outlinePath(ear, map)} fill="none" stroke="#2a2626" strokeWidth={1.6} strokeLinejoin="round" />
              <text x={CX[slot]} y={H - 8} className={`eye-canvas-label ${editing ? 'ear-editing-label' : ''}`} textAnchor="middle">
                {side === 'left' ? 'Left ear' : 'Right ear'}
                {differ ? '' : ' (both)'}
              </text>
              {(Object.keys(pts) as Handle[]).map((h) => {
                const [x, y] = map(pts[h][0], pts[h][1])
                const active = drag?.handle === h && drag.slot === slot
                const cls = `eye-handle ear-handle-${h} ${active ? 'active' : ''}`
                return h === 'notch' ? (
                  <rect
                    key={h}
                    x={x - 5}
                    y={y - 5}
                    width={10}
                    height={10}
                    transform={`rotate(45 ${x} ${y})`}
                    className={cls}
                    onPointerDown={start(h, slot)}
                  >
                    <title>{HANDLE_TITLES[h]}</title>
                  </rect>
                ) : (
                  <circle key={h} cx={x} cy={y} r={7} className={cls} onPointerDown={start(h, slot)}>
                    <title>{HANDLE_TITLES[h]}</title>
                  </circle>
                )
              })}
            </g>
          )
        })}
      </svg>
      <p className="muted small">
        Drag the dots: the tip sideways to lean it and up or down for the height, each edge sideways to bow it out or curve it in.
        Drag the diamond into the ear to cut a notch. {differ ? 'Each ear changes on its own.' : 'Both ears change together.'}
      </p>
    </div>
  )
}

/** "Matching / Different" ears, and which ear the controls edit while they differ. */
export function EarSidePicker() {
  const differ = useStore((s) => !!s.design.earRight)
  const earEdit = useStore((s) => s.earEdit)
  const setEarEdit = useStore((s) => s.setEarEdit)
  const setEarsMatch = useStore((s) => s.setEarsMatch)
  return (
    <div className="ear-sides">
      <Choice
        label="Ears"
        value={differ ? 'different' : 'matching'}
        options={[
          { value: 'matching', label: 'Matching', title: 'Both ears the same shape, mirrored' },
          { value: 'different', label: 'Different', title: 'Give each ear its own shape and angles' },
        ]}
        onChange={(v) => setEarsMatch(v === 'matching')}
      />
      {differ && (
        <>
          <Choice
            label="Editing"
            value={earEdit}
            options={[
              { value: 'left', label: 'Left ear', title: 'The character’s left ear (on the right in the front view)' },
              { value: 'right', label: 'Right ear', title: 'The character’s right ear (on the left in the front view)' },
            ]}
            onChange={setEarEdit}
          />
          <p className="muted small">
            The styles and sliders below change the {earEdit} ear; spread and front / back are shared. Choosing Matching keeps the
            ear you are editing on both sides.
          </p>
        </>
      )}
    </div>
  )
}
