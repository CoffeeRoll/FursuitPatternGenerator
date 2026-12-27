/**
 * Eye shape editor: the pair of eyes as seen from the front, with handles to drag the corners
 * up and down and each lid's peak up, down and sideways, plus a row of shape presets.
 */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { DEG, clamp } from '../geometry/vec'
import {
  EYE_SHAPE_PRESETS,
  EyeOutline,
  activeEyeShapePreset,
  cornerLine,
  lidAt,
  rawEyePoint,
  type EyeShapeParams,
} from '../model/eyeShape'
import { PARAM_DEF_MAP, type HeadParams } from '../model/params'
import { useStore } from '../state/store'

type Handle = 'inner' | 'outer' | 'upper' | 'lower'

const W = 300
const H = 170
/** Screen x of the eye centres (the character's right eye on the left of the screen). */
const CX = [W / 2 - 76, W / 2 + 76]
const CY = H / 2

interface View {
  /** Pixels per mm. */
  k: number
  a: number
  b: number
  cos: number
  sin: number
}

function viewFor(p: HeadParams): View {
  const a = p.eyeSize / 2
  const b = a * p.eyeAspect
  // Fit the eye's nominal size, not its lids, so the scale holds still while dragging them.
  const k = Math.min(60 / a, 62 / (1.25 * b))
  return { k, a, b, cos: Math.cos(p.eyeTilt * DEG), sin: Math.sin(p.eyeTilt * DEG) }
}

/** Eye frame (x to the outer corner, y up, eye units) to screen, for eye `side` (0 left, 1 right on screen). */
function toScreen(v: View, side: number, x: number, y: number): [number, number] {
  const X = x * v.a
  const Y = y * v.b
  const xr = X * v.cos - Y * v.sin
  const yr = X * v.sin + Y * v.cos
  const sgn = side === 1 ? 1 : -1
  return [CX[side] + sgn * xr * v.k, CY - yr * v.k]
}

function fromScreen(v: View, side: number, sx: number, sy: number): [number, number] {
  const sgn = side === 1 ? 1 : -1
  const xr = (sgn * (sx - CX[side])) / v.k
  const yr = -(sy - CY) / v.k
  const X = xr * v.cos + yr * v.sin
  const Y = -xr * v.sin + yr * v.cos
  return [X / v.a, Y / v.b]
}

function outlinePath(p: EyeShapeParams, map: (x: number, y: number) => [number, number], n = 96): string {
  let d = ''
  for (let i = 0; i < n; i++) {
    const [x, y] = rawEyePoint(p, (2 * Math.PI * i) / n)
    const [sx, sy] = map(x, y)
    d += `${i ? 'L' : 'M'}${sx.toFixed(1)},${sy.toFixed(1)}`
  }
  return d + 'Z'
}

const r2 = (v: number) => Math.round(v * 100) / 100

function bounded(key: keyof EyeShapeParams, v: number): number {
  const d = PARAM_DEF_MAP[key]
  return r2(clamp(v, d.min, d.max))
}

/** The shape change for dragging `h` to (x, y) in the eye's frame. */
function dragTo(p: HeadParams, h: Handle, x: number, y: number): Partial<HeadParams> {
  switch (h) {
    case 'inner':
      return { eyeInnerCorner: bounded('eyeInnerCorner', y) }
    case 'outer':
      return { eyeOuterCorner: bounded('eyeOuterCorner', y) }
    case 'upper': {
      const peak = bounded('eyeUpperPeak', x)
      return { eyeUpperPeak: peak, eyeUpperLid: bounded('eyeUpperLid', y - cornerLine(p, peak)) }
    }
    case 'lower': {
      const peak = bounded('eyeLowerPeak', x)
      return { eyeLowerPeak: peak, eyeLowerLid: bounded('eyeLowerLid', cornerLine(p, peak) - y) }
    }
  }
}

function handlePoints(p: HeadParams): Record<Handle, [number, number]> {
  return {
    inner: [-1, p.eyeInnerCorner],
    outer: [1, p.eyeOuterCorner],
    upper: [p.eyeUpperPeak, lidAt(p, p.eyeUpperPeak, true)],
    lower: [p.eyeLowerPeak, lidAt(p, p.eyeLowerPeak, false)],
  }
}

const HANDLE_TITLES: Record<Handle, string> = {
  inner: 'Inner corner: drag up or down',
  outer: 'Outer corner: drag up or down',
  upper: 'Upper lid: drag up or down for its height, sideways for where it peaks',
  lower: 'Lower lid: drag up or down for its depth, sideways for where it dips',
}

/** Eye outline with its iris, for the editor and the preset cards. */
function EyeDrawing({
  p,
  map,
  id,
  irisR,
  colors,
}: {
  p: EyeShapeParams
  map: (x: number, y: number) => [number, number]
  id: string
  irisR: number
  colors: { sclera: string; iris: string; pupil: string }
}) {
  const path = outlinePath(p, map)
  const o = new EyeOutline(p)
  const [ix, iy] = map(o.cx, o.cy)
  return (
    <>
      <clipPath id={id}>
        <path d={path} />
      </clipPath>
      <path d={path} fill={colors.sclera} />
      <g clipPath={`url(#${id})`}>
        <circle cx={ix} cy={iy} r={irisR} fill={colors.iris} />
        <circle cx={ix} cy={iy} r={irisR * 0.48} fill={colors.pupil} />
        <circle cx={ix - irisR * 0.35} cy={iy - irisR * 0.38} r={irisR * 0.18} fill="rgba(255,255,255,0.9)" />
      </g>
      <path d={path} fill="none" stroke="#2a2626" strokeWidth={2.2} strokeLinejoin="round" />
    </>
  )
}

export function EyeShapeEditor() {
  const p = useStore((s) => s.design.params)
  const colors = useStore((s) => s.design.colors)
  const setParams = useStore((s) => s.setParams)
  const checkpoint = useStore((s) => s.checkpoint)
  const svg = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ handle: Handle; side: number } | null>(null)
  const v = viewFor(p)
  const active = activeEyeShapePreset(p)
  const irisPx = p.irisSize * Math.min(v.a, v.b) * v.k
  const sclera = { sclera: colors.sclera, iris: colors.iris, pupil: colors.pupil }

  const local = (e: ReactPointerEvent, side: number): [number, number] => {
    const el = svg.current!
    const box = el.getBoundingClientRect()
    const sx = ((e.clientX - box.left) / box.width) * W
    const sy = ((e.clientY - box.top) / box.height) * H
    return fromScreen(v, side, sx, sy)
  }
  const start = (handle: Handle, side: number) => (e: ReactPointerEvent) => {
    e.preventDefault()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    checkpoint()
    setDrag({ handle, side })
  }
  const move = (e: ReactPointerEvent) => {
    if (!drag) return
    const [x, y] = local(e, drag.side)
    const change = dragTo(p, drag.handle, x, y)
    if (Object.entries(change).some(([k, val]) => p[k as keyof HeadParams] !== val)) setParams(change)
  }
  const pts = handlePoints(p)

  return (
    <div className="eye-editor">
      <span className="choice-label">Eye shape</span>
      <div className="ear-grid eye-grid">
        {EYE_SHAPE_PRESETS.map((pr) => {
          const pv: View = { k: 26 / v.a, a: v.a, b: v.b, cos: 1, sin: 0 }
          const map = (x: number, y: number): [number, number] => [40 + x * pv.a * pv.k, 22 - y * pv.b * pv.k]
          return (
            <button
              key={pr.id}
              type="button"
              className={`ear-card ${active?.id === pr.id ? 'active' : ''}`}
              title={pr.hint}
              onClick={() => {
                checkpoint()
                setParams(pr.shape)
              }}
            >
              <svg className="eye-preview" viewBox="0 0 80 44" aria-hidden>
                <EyeDrawing p={pr.shape} map={map} id={`eye-preset-${pr.id}`} irisR={p.irisSize * Math.min(pv.a, pv.b) * pv.k} colors={sclera} />
              </svg>
              <span>{pr.name}</span>
            </button>
          )
        })}
      </div>
      <svg
        ref={svg}
        className={`eye-canvas ${drag ? 'dragging' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerMove={move}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
        onLostPointerCapture={() => setDrag(null)}
        role="group"
        aria-label="Eye shape: drag the handles"
      >
        <text x={W / 2} y={14} className="eye-canvas-label" textAnchor="middle">
          nose
        </text>
        <line x1={W / 2} y1={20} x2={W / 2} y2={H - 8} className="eye-canvas-mid" />
        {[0, 1].map((side) => (
          <g key={side}>
            <EyeDrawing p={p} map={(x, y) => toScreen(v, side, x, y)} id={`eye-edit-${side}`} irisR={irisPx} colors={sclera} />
            <line
              {...(() => {
                const [x1, y1] = toScreen(v, side, -1, p.eyeInnerCorner)
                const [x2, y2] = toScreen(v, side, 1, p.eyeOuterCorner)
                return { x1, y1, x2, y2 }
              })()}
              className="eye-corner-line"
            />
            {(Object.keys(pts) as Handle[]).map((h) => {
              const [x, y] = toScreen(v, side, pts[h][0], pts[h][1])
              return (
                <circle
                  key={h}
                  cx={x}
                  cy={y}
                  r={7}
                  className={`eye-handle eye-handle-${h} ${drag?.handle === h && drag.side === side ? 'active' : ''}`}
                  onPointerDown={start(h, side)}
                >
                  <title>{HANDLE_TITLES[h]}</title>
                </circle>
              )
            })}
          </g>
        ))}
      </svg>
      <p className="muted small">
        Drag the dots: the corners up or down, each lid up or down and sideways to move its peak. Both eyes change together.
        Size, height/width and tilt are the sliders below.
      </p>
    </div>
  )
}
