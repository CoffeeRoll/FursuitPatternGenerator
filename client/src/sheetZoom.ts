/**
 * Zoom and pan of a pattern sheet in the full-screen sheet viewer (phones and tablets). The sheet fills a box of
 * w x h px at scale 1; a view moves it by (x, y) px and scales it by s about the box's top left corner.
 */
export interface ZoomView {
  s: number
  x: number
  y: number
}

export interface Pt {
  x: number
  y: number
}

export const ZOOM_MIN = 1
export const ZOOM_MAX = 6
/** The scale a double-tap zooms in to. */
export const ZOOM_DOUBLE = 2.5
export const WHOLE_SHEET: ZoomView = { s: 1, x: 0, y: 0 }

const clampScale = (s: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s))

/** Keeps the scale within its limits and the sheet over the whole box, so no empty edge shows. */
export function clampView(v: ZoomView, w: number, h: number): ZoomView {
  const s = clampScale(v.s)
  return { s, x: Math.min(0, Math.max(w - w * s, v.x)), y: Math.min(0, Math.max(h - h * s, v.y)) }
}

/** One finger moved by (dx, dy): the sheet follows it. */
export function panView(v: ZoomView, dx: number, dy: number, w: number, h: number): ZoomView {
  return clampView({ s: v.s, x: v.x + dx, y: v.y + dy }, w, h)
}

/**
 * Two fingers moved from (a0, b0) to (a1, b1): the sheet scales by the change in their distance, and the point of
 * the sheet that was under their midpoint stays under it.
 */
export function pinchView(v: ZoomView, a0: Pt, b0: Pt, a1: Pt, b1: Pt, w: number, h: number): ZoomView {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y)
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y)
  const s = clampScale(d0 > 0 ? (v.s * d1) / d0 : v.s)
  const k = s / v.s
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }
  return clampView({ s, x: m1.x - (m0.x - v.x) * k, y: m1.y - (m0.y - v.y) * k }, w, h)
}

/** A double-tap at (px, py): zoom in there to ZOOM_DOUBLE, or back out to the whole sheet when zoomed. */
export function doubleTapView(v: ZoomView, px: number, py: number, w: number, h: number): ZoomView {
  if (v.s > ZOOM_MIN + 0.01) return WHOLE_SHEET
  const k = ZOOM_DOUBLE / v.s
  return clampView({ s: ZOOM_DOUBLE, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, w, h)
}
