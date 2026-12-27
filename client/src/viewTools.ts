import type { ViewTool } from './state/store'
import type { SeamLayer } from './model/regions'

/** The longest hint the phone view's bottom line shows (it is one line, cut with an ellipsis past the view's width). */
export const TOUCH_HINT_MAX = 60

/**
 * The one-line hint at the bottom of the 3D view on phones: what a finger does with the current tool, on the layer
 * the seam tools change (the fur seams or the foam base's seams). The longer help sits in the Tool menu.
 * `shell`: Seams › Foam seams on a printed base, where there is nothing to edit.
 */
export function touchHint(tool: ViewTool, layer: SeamLayer, shell = false): string {
  if (shell) return 'Printed base: no seams here; drag to turn the head'
  const foam = layer === 'foam'
  switch (tool) {
    case 'paint':
      return 'Tap a piece to fill it with the colour above'
    case 'draw':
      return foam ? 'Foam: tap to add seam points; end on a seam' : 'Tap to add seam points; end on the start or a seam'
    case 'move':
      return foam ? 'Foam: drag a handle to move it; tap a seam' : 'Drag a handle to move it; tap a seam to select it'
    case 'dart':
      return 'Tap a foam seam, then where the dart’s tip goes'
    default:
      return foam ? 'Foam base: pick Tool › Move seam, Draw seam or Add dart' : 'Drag to turn the head; tap a part to edit it'
  }
}

/** Travel (px) above which a press is a drag, not a tap: a mouse keeps its 5 px, a finger wobbles more. */
export const MOUSE_SLOP = 5
export const TOUCH_SLOP = 10
/** How near (px) a press must land to a seam or dart handle to grab it: a fingertip is wider than a cursor. */
export const MOUSE_HANDLE_PX = 12
export const TOUCH_HANDLE_PX = 22
/** Two taps within this time (ms) and distance (px) are a double-tap (the finger's double-click). */
export const DOUBLE_TAP_MS = 350
export const DOUBLE_TAP_PX = 24

export const tapSlop = (pointerType: string): number => (pointerType === 'touch' ? TOUCH_SLOP : MOUSE_SLOP)
export const handleRadius = (pointerType: string): number => (pointerType === 'touch' ? TOUCH_HANDLE_PX : MOUSE_HANDLE_PX)

export interface Tap {
  t: number
  x: number
  y: number
}

/** Whether `cur` is the second tap of a double-tap that began with `prev`. */
export function isDoubleTap(prev: Tap | null, cur: Tap): boolean {
  if (!prev) return false
  const dt = cur.t - prev.t
  return dt >= 0 && dt <= DOUBLE_TAP_MS && Math.hypot(cur.x - prev.x, cur.y - prev.y) <= DOUBLE_TAP_PX
}

/**
 * The fingers down on the 3D view, to tell a one-finger tap from a pinch: once a second finger lands the pending tap
 * is dropped, so a pinch never paints, picks or adds a point. Mouse and pen presses are not counted.
 */
export class TouchCount {
  private ids = new Set<number>()
  /** Records a press; true when it is the only finger down (a mouse or pen press is always alone). */
  down(pointerType: string, id: number): boolean {
    if (pointerType !== 'touch') return true
    this.ids.add(id)
    return this.ids.size === 1
  }
  up(pointerType: string, id: number): void {
    if (pointerType === 'touch') this.ids.delete(id)
  }
  get size(): number {
    return this.ids.size
  }
}

/**
 * The Realistic render's starting quality: Draft (75k strands, fewer passes) on a phone-sized touch screen, so a
 * phone does not freeze; Standard everywhere else, as before. The person can still pick any quality.
 */
export function realisticQualityFor(coarse: boolean, minSide: number): 'draft' | 'standard' {
  return coarse && minSide < 600 ? 'draft' : 'standard'
}

export function initialRealisticQuality(): 'draft' | 'standard' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'standard'
  const s = window.screen
  const minSide = s ? Math.min(s.width, s.height) : Infinity
  return realisticQualityFor(window.matchMedia('(pointer: coarse)').matches, minSide)
}

/** How far (px) a finger on a slider must move sideways before the value follows it. */
export const SLIDER_SLOP = 4

/** A finger on a slider: where it landed, whether the value follows it yet, and what has come since it landed. */
export interface SliderTouch {
  x: number
  y: number
  live: boolean
  moves: number
  inputs: number
}

export const sliderTouchStart = (x: number, y: number): SliderTouch => ({ x, y, live: false, moves: 0, inputs: 0 })

/**
 * The finger moved. The value starts to follow it once it has gone more than SLIDER_SLOP px sideways, and more
 * sideways than up or down (a vertical swipe scrolls the panel instead). True at the moment it starts to follow:
 * the caller takes the undo checkpoint then.
 */
export function sliderTouchMove(t: SliderTouch, x: number, y: number): boolean {
  t.moves++
  if (t.live) return false
  const dx = Math.abs(x - t.x)
  if (dx > SLIDER_SLOP && dx >= Math.abs(y - t.y)) {
    t.live = true
    return true
  }
  return false
}

/**
 * The browser changed the slider's value under the finger. 'accept' once the value follows the finger; 'reject'
 * for the jump to where the finger landed (the first change, before any sideways move). A browser that drags the
 * thumb natively without sending pointer moves sends a second change with no move seen: that starts the drag
 * ('start': take the checkpoint, then accept), so the slider still works there.
 */
export function sliderTouchInput(t: SliderTouch): 'accept' | 'start' | 'reject' {
  if (t.live) return 'accept'
  t.inputs++
  if (t.moves === 0 && t.inputs > 1) {
    t.live = true
    return 'start'
  }
  return 'reject'
}
