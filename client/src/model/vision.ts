/**
 * What the wearer can see out of the head: sight lines from the wearer's eyes
 * (on the display mannequin, placed by the fit check) through the foam shell
 * and out of the eye openings.
 *
 * A sight line is clear when it leaves the inside of the foam and the outside
 * of the foam within the same eye opening, and is not stopped further out by
 * the head itself (the muzzle or cheeks). The eye openings are treated as see-
 * through: in a finished head the wearer looks through mesh (buckram) pupils
 * or a dark mesh behind the eye.
 */
import type { Ring } from 'polygon-clipping'
import { DEG, clamp, dot, sub, type Vec3 } from '../geometry/vec'
import { baseDef, type BaseDef } from './bases'
import type { BaseId, HeadBase } from './headBase'
import { pointInRing } from './paramPath'
import { TEMPLATE_EYE, pupilZ, wearerFrame } from './mannequin'
import { PARAM_DEF_MAP, type HeadParams, type ParamKey } from './params'
import type { Marking } from './design'
import { buildEyeRing, stripeSize, stripeWidth } from './regions'
import { MIN_EYE_BRIDGE, foldCount } from './shapeCheck'

export { TEMPLATE_EYE }

/** Sight directions sampled for the vision map (degrees). */
export const YAW_RANGE = 80
export const PITCH_RANGE = 60
export const VISION_STEP = 4

/** How far inside the edge of an opening (mm, front view) a sight line should pass to count as comfortable. */
export const SIGHT_MARGIN = 10

/** One sight direction: 0 blocked by the foam, 1 clear, 2 out through an opening but the head is in the way further out. */
export type Sight = 0 | 1 | 2

export interface VisionMap {
  /** Yaw angles of the columns (degrees, + to the wearer's left). */
  yaws: number[]
  /** Pitch angles of the rows (degrees, + up), top row first. */
  pitches: number[]
  /** Row-major, one entry per (pitch, yaw), for the wearer's left and right eye. */
  L: Uint8Array
  R: Uint8Array
}

export interface SightLine {
  /** The wearer's eye. */
  from: Vec3
  /** Where the straight-ahead line leaves the outside of the foam, or stops on its inside. */
  to: Vec3
  clear: boolean
}

export interface VisionReport {
  /** Straight-ahead sight lines from the wearer's left and right eye. */
  lines: { L: SightLine; R: SightLine }
  /** 'clear': both eyes see straight ahead; 'one': one of them; 'blocked': neither. */
  status: 'clear' | 'one' | 'blocked'
  /**
   * Front-view offset (mm) from the wearer's eye to the middle of the character's eye
   * opening on the same side: + means the opening is higher / further out.
   */
  offset: { x: number; y: number }
  /** In the front view, at the wearer's eye height: the inner and outer edge of the opening (x, mm), if it reaches that height. */
  edges: { inner: number; outer: number } | null
  /** The wearer's eye height and the opening's middle height (front view, mm). */
  wearerEyeY: number
  openingY: number
  /** Clear view at eye level and straight up and down (degrees, both eyes together). */
  field: { horizontal: number; vertical: number }
  map: VisionMap
}

/**
 * Where the wearer's eyes are, in head coordinates: the measured eye spacing apart, at the
 * mannequin's eye height and depth (which follow the head circumference and the face's curve).
 */
export function wearerEyes(model: HeadBase): { L: Vec3; R: Vec3 } {
  const { center, scale } = wearerFrame(model)
  const half = model.p.wearerEyeSpacing / 2
  const z = pupilZ(half / scale)
  const at = (x: number): Vec3 => [center[0] + x, center[1] + TEMPLATE_EYE[1] * scale, center[2] + z * scale]
  return { L: at(half), R: at(-half) }
}

function direction(yawDeg: number, pitchDeg: number): Vec3 {
  const y = (yawDeg * Math.PI) / 180
  const p = (pitchDeg * Math.PI) / 180
  return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]
}

const at = (o: Vec3, d: Vec3, t: number): Vec3 => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]

/**
 * An eye opening in 3D: its outline seen straight on, in the eye's tangent plane. Points are
 * tested there rather than in surface parameters, which fold over near the inner corner.
 */
interface Opening {
  c: Vec3
  n: Vec3
  e1: Vec3
  e2: Vec3
  outline: Ring
  /** How far off the tangent plane (mm) a point may be and still count as at the opening. */
  reach: number
}

function leftOpening(model: HeadBase, ring: Ring): Opening {
  const { center: c, normal: n, e1, e2, reach } = model.eye
  const outline: Ring = ring.map(([u, v]) => {
    const r = sub(model.evalUV(u, v), c)
    return [dot(r, e1), dot(r, e2)]
  })
  return { c, n, e1, e2, outline, reach: reach + model.p.foamThickness }
}

/** True when a point at the surface (or in the foam under it) lies in either eye opening. */
function inOpening(o: Opening, q: Vec3): boolean {
  // The openings mirror each other: test right-side points against the left one.
  const r = sub([Math.abs(q[0]), q[1], q[2]], o.c)
  const dn = dot(r, o.n)
  if (dn < -o.reach || dn > o.reach) return false
  return pointInRing(dot(r, o.e1), dot(r, o.e2), o.outline)
}

/** Follow one sight line out of the head. */
function trace(model: HeadBase, opening: Opening, eye: Vec3, d: Vec3): { sight: Sight; end: Vec3 } {
  const foam = model.p.foamThickness
  const tIn = model.exitDistance(eye, d, foam)
  if (tIn === null) return { sight: 0, end: eye }
  const pIn = at(eye, d, tIn)
  const tOut = model.exitDistance(pIn, d, 0)
  if (tOut === null) return { sight: 0, end: pIn }
  const pOut = at(pIn, d, tOut)
  // Through the foam within one opening: in it on the inside and the outside, on the same side.
  if (!inOpening(opening, pOut) || !inOpening(opening, pIn) || Math.sign(pIn[0]) !== Math.sign(pOut[0])) return { sight: 0, end: pIn }
  // Out of the opening: does the head (the muzzle, a cheek) stand in the way further out?
  const again = model.entryDistance(at(pOut, d, 2), d, 700)
  return { sight: again === null ? 1 : 2, end: pOut }
}

/** Front-view outline of the left eye opening. */
function frontOutline(model: HeadBase, ring: Ring): [number, number][] {
  return ring.map(([u, v]) => {
    const q = model.evalUV(u, v)
    return [q[0], q[1]]
  })
}

/** Where a horizontal line at y crosses a closed outline: the smallest and largest x, or null. */
function crossingsX(outline: [number, number][], y: number): { inner: number; outer: number } | null {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
    const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    lo = Math.min(lo, x)
    hi = Math.max(hi, x)
  }
  return lo <= hi ? { inner: lo, outer: hi } : null
}

function outlineMiddle(outline: [number, number][]): [number, number] {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const [x, y] of outline) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2]
}

/** Degrees of clear view along a run of samples through the middle (both eyes together). */
function clearSpan(count: number, clearAt: (i: number) => boolean, mid: number): number {
  if (!clearAt(mid)) return 0
  let a = mid
  let b = mid
  while (a > 0 && clearAt(a - 1)) a--
  while (b < count - 1 && clearAt(b + 1)) b++
  return (b - a + 1) * VISION_STEP
}

export function computeVision(model: HeadBase, step = VISION_STEP): VisionReport {
  const ringL = buildEyeRing(model)
  const opening = leftOpening(model, ringL)
  const eyes = wearerEyes(model)
  const yaws: number[] = []
  const pitches: number[] = []
  for (let y = -YAW_RANGE; y <= YAW_RANGE + 1e-9; y += step) yaws.push(y)
  for (let p = PITCH_RANGE; p >= -PITCH_RANGE - 1e-9; p -= step) pitches.push(p)
  const map: VisionMap = { yaws, pitches, L: new Uint8Array(yaws.length * pitches.length), R: new Uint8Array(yaws.length * pitches.length) }
  for (let j = 0; j < pitches.length; j++)
    for (let i = 0; i < yaws.length; i++) {
      const d = direction(yaws[i], pitches[j])
      map.L[j * yaws.length + i] = trace(model, opening, eyes.L, d).sight
      map.R[j * yaws.length + i] = trace(model, opening, eyes.R, d).sight
    }

  const ahead: Vec3 = [0, 0, 1]
  const line = (eye: Vec3): SightLine => {
    const t = trace(model, opening, eye, ahead)
    return { from: eye, to: t.end, clear: t.sight !== 0 }
  }
  const lines = { L: line(eyes.L), R: line(eyes.R) }
  const n = (lines.L.clear ? 1 : 0) + (lines.R.clear ? 1 : 0)

  const outline = frontOutline(model, ringL)
  const [mx, my] = outlineMiddle(outline)
  const eyeY = eyes.L[1]

  const i0 = yaws.findIndex((y) => Math.abs(y) < 1e-9)
  const j0 = pitches.findIndex((p) => Math.abs(p) < 1e-9)
  const W = yaws.length
  const seen = (k: number) => map.L[k] === 1 || map.R[k] === 1
  return {
    lines,
    status: n === 2 ? 'clear' : n === 1 ? 'one' : 'blocked',
    offset: { x: mx - eyes.L[0], y: my - eyeY },
    edges: crossingsX(outline, eyeY),
    wearerEyeY: eyeY,
    openingY: my,
    field: {
      horizontal: clearSpan(W, (i) => seen(j0 * W + i), i0),
      vertical: clearSpan(pitches.length, (j) => seen(j * W + i0), j0),
    },
    map,
  }
}

/**
 * What changes to line the eye openings up: the head grows taller above the face so the wearer
 * sits higher (`headroom`: the face keeps its shape and place), or the whole face (eyes, muzzle
 * and cheeks) or the eyes alone move.
 */
export type AlignMode = 'headroom' | 'face' | 'eyes'

export interface EyeAlignment {
  /** What was moved: 'face' can fall back to 'eyes' when moving the whole face cannot do it cleanly. */
  mode: AlignMode
  params: HeadParams
  /**
   * How far the openings moved up relative to the wearer's eyes (mm, + up), and how much the eye
   * spacing changed (mm). With `headroom` the openings stay put on the face and the wearer rises:
   * `moved` is minus that, and `taller` how much taller the head grew.
   */
  moved: number
  spacing: number
  taller: number
  /** True when both of the wearer's eyes see straight ahead afterwards. */
  reached: boolean
  /** True when a slider's limit held the change back. */
  limited: boolean
  /**
   * True when every way of lining up the openings that was tried would pull them onto the
   * muzzle or into each other (eyes too large for the face): nothing is changed then.
   */
  crowded: boolean
  /** How much the eyes grew (mm of eye width, − smaller): when moving them alone could not line them up. */
  resized: number
  /** True when the places that would line the openings up all crease the head: nothing is changed then. */
  folds: boolean
}

function moveFace(params: HeadParams, mode: AlignMode, dy: number, ds: number, base: BaseDef): { params: HeadParams; limited: boolean } {
  const bounded = (key: ParamKey, v: number) => {
    const d = base.paramDefMap[key] ?? PARAM_DEF_MAP[key]
    return clamp(v, d.min, d.max)
  }
  // The sliders that move with the face (heights in the front view) and the one for headroom.
  const FACE_KEYS = base.roles.faceMove
  const tall = base.roles.headroom
  const p = { ...params }
  let limited = false
  if (mode === 'headroom') {
    // The head grows taller evenly about its middle: moving the face down by half of that keeps
    // the chin and jaw where they were on the face and puts all of it above the eyes, where it
    // lifts the wearer (who sits under the top). Only ever more room, never less.
    const want = 2 * Math.round(Math.max(0, -dy) / 2)
    if (tall) p[tall] = bounded(tall, params[tall] + want)
    const grew = tall ? p[tall] - params[tall] : 0
    if (Math.abs(grew - want) > 0.01) limited = true
    for (const k of FACE_KEYS) {
      p[k] = bounded(k, params[k] - grew / 2)
      if (Math.abs(p[k] - (params[k] - grew / 2)) > 0.01) limited = true
    }
  } else {
    for (const k of mode === 'face' ? FACE_KEYS : (['eyeHeight'] as ParamKey[])) {
      p[k] = bounded(k, params[k] + dy)
      if (Math.abs(p[k] - (params[k] + dy)) > 0.01) limited = true
    }
  }
  p.eyeSpacing = bounded('eyeSpacing', params.eyeSpacing + ds)
  if (Math.abs(p.eyeSpacing - (params.eyeSpacing + ds)) > 0.01) limited = true
  return { params: p, limited }
}

/** Narrowest the bridge between the two eye openings may get (mm, front view, half of it each side). */
export const MIN_BRIDGE = MIN_EYE_BRIDGE

/** How much longer than the eye's own outline an opening may be on the head before it counts as torn. */
const OUTLINE_STRETCH = 1.1

/**
 * True when the eye opening sits cleanly on the face: it stays clear of the centre line
 * (a bridge between the eyes) and its outline on the head is about as long as the eye shape's.
 * Eyes pushed too close together or onto the side of a small muzzle fail: the opening
 * folds over the surface and the two openings run into each other.
 */
export function eyeOpeningClean(model: HeadBase, ring: Ring = buildEyeRing(model)): boolean {
  const pts = ring.map(([u, v]) => model.evalUV(u, v))
  let onHead = 0
  for (let i = 0; i < pts.length; i++) {
    if (pts[i][0] < MIN_BRIDGE / 2) return false
    const q = pts[(i + 1) % pts.length]
    onHead += Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1], q[2] - pts[i][2])
  }
  const { a, b } = model.eye
  let shape = 0
  const n = 180
  let prev = model.eyeShape(0)
  for (let i = 1; i <= n; i++) {
    const s = model.eyeShape((2 * Math.PI * i) / n)
    shape += Math.hypot((s[0] - prev[0]) * a, (s[1] - prev[1]) * b)
    prev = s
  }
  return onHead <= shape * OUTLINE_STRETCH
}

/** Sight lines in a small fan around straight ahead (both eyes) that get out; straight ahead counts most. */
const FAN = [-8, -4, 0, 4, 8]
function sightScore(model: HeadBase): { score: number; ahead: boolean; clean: boolean } {
  const ring = buildEyeRing(model)
  const opening = leftOpening(model, ring)
  const eyes = wearerEyes(model)
  let score = 0
  let ahead = true
  for (const pitch of FAN)
    for (const yaw of FAN) {
      const d = direction(yaw, pitch)
      const w = yaw === 0 && pitch === 0 ? 10 : 1
      for (const eye of [eyes.L, eyes.R]) {
        const clear = trace(model, opening, eye, d).sight !== 0
        if (clear) score += w
        else if (w > 1) ahead = false
      }
    }
  return { score, ahead, clean: eyeOpeningClean(model, ring) }
}

/** How far the middle of the eye openings sits above the wearer's eyes (front view, mm; below is negative). */
export function openingAboveEyes(model: HeadBase): number {
  const [, my] = outlineMiddle(frontOutline(model, buildEyeRing(model)))
  return my - wearerEyes(model).L[1]
}

/** Where to start: centre the openings on the wearer's eyes, and bring their inner edges past them. */
function firstGuess(model: HeadBase): { dy: number; ds: number } {
  const eye = wearerEyes(model).L
  const outline = frontOutline(model, buildEyeRing(model))
  const [, my] = outlineMiddle(outline)
  const e = crossingsX(outline, my)
  let ds = 0
  if (e) {
    const margin = Math.min(SIGHT_MARGIN, (e.outer - e.inner) / 4)
    if (eye[0] < e.inner + margin) ds = 2 * (eye[0] - (e.inner + margin))
    else if (eye[0] > e.outer - margin) ds = 2 * (eye[0] - (e.outer - margin))
  }
  return { dy: eye[1] - my, ds }
}

/** An eye alignment for a whole design: the new face, and the blaze resized to follow the eyes. */
export interface DesignAlignment extends EyeAlignment {
  blaze: MarkingResize[]
}

/** `alignEyes` for a design: also keeps a blaze in proportion to the eyes' new spacing. */
export function alignDesignEyes(design: { base?: BaseId; params: HeadParams; markings: Marking[] }, mode: AlignMode = 'face'): DesignAlignment {
  const r = alignEyes(design.params, mode, design.base)
  const moved = r.moved !== 0 || r.spacing !== 0 || r.resized !== 0
  return { ...r, blaze: moved ? blazeFollowingEyes(design.markings, design.params, r.params, design.base) : [] }
}

/** The inner corner of the eye opening seen from the front: its distance from the centre line and height (mm). */
export function eyeInnerCorner(model: HeadBase, ring: Ring = buildEyeRing(model)): { x: number; y: number } {
  let best = { x: Infinity, y: 0 }
  for (const [u, v] of ring) {
    const q = model.evalUV(u, v)
    if (Math.abs(q[0]) < best.x) best = { x: Math.abs(q[0]), y: q[1] }
  }
  return best
}

/** A new size for a marking. */
export interface MarkingResize {
  id: string
  size: number
}

/**
 * Half-width (mm, seen from the front) of a centre stripe `width` radians wide, at height y:
 * where the stripe's edge crosses that height on the front of the head.
 */
function stripeHalfWidth(model: HeadBase, width: number, y: number): number {
  const n = 160
  let best: { x: number; z: number } | null = null
  let prev = model.evalUV(width, 0)
  for (let i = 1; i <= n; i++) {
    const q = model.evalUV(width, i / n)
    if ((prev[1] - y) * (q[1] - y) <= 0 && prev[1] !== q[1]) {
      const t = (y - prev[1]) / (q[1] - prev[1])
      const z = prev[2] + t * (q[2] - prev[2])
      if (!best || z > best.z) best = { x: Math.abs(prev[0] + t * (q[0] - prev[0])), z }
    }
    prev = q
  }
  return best ? best.x : 0
}

/**
 * Centre stripes (blazes) resized to follow the eyes from `from` to `to`, so the blaze keeps its
 * share of the space between the eyes: seen from the front, level with the inner corners of the
 * eyes, the blaze's width and the gap to each eye keep their proportions.
 *
 * The stripe has one angular width from the nose to the back of the head, and eyes moved down
 * beside a narrower muzzle would need a wider angle (a wider blaze over the forehead) to keep
 * its width there. So the change is held to the eyes' own: a blaze never widens when the eyes
 * come closer together, never narrows when they move apart, and never changes by more than the
 * distance between the inner corners of the eyes does. Only stripes that change are returned.
 */
export function blazeFollowingEyes(markings: Marking[], from: HeadParams, to: HeadParams, base?: BaseId): MarkingResize[] {
  const stripes = markings.filter((m) => m.enabled && m.type === 'stripe')
  if (!stripes.length) return []
  const a = baseDef(base).build(from, {})
  const b = baseDef(base).build(to, {})
  const ca = eyeInnerCorner(a)
  const cb = eyeInnerCorner(b)
  const ratio = cb.x / ca.x
  const out: MarkingResize[] = []
  for (const m of stripes) {
    const w = stripeWidth(m.size) * DEG
    const target = (stripeHalfWidth(a, w, ca.y) / ca.x) * cb.x
    // The stripe's front-view half-width grows with its angle around the head: bisect.
    let lo = 0
    let hi = Math.PI / 2
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (stripeHalfWidth(b, mid, cb.y) < target) lo = mid
      else hi = mid
    }
    const [min, max] = ratio < 1 ? [w * ratio, w] : [w, w * ratio]
    const size = Math.round(stripeSize(clamp(lo, min, max) / DEG) * 100) / 100
    if (Math.abs(size - m.size) >= 0.005) out.push({ id: m.id, size })
  }
  return out
}

/**
 * Moves the eye openings (with the muzzle and cheeks, for `face`; the head made taller above
 * the face, for `headroom`) and changes their spacing so the wearer's eyes look out through
 * them: the change that gives the widest clear fan of sight around straight ahead, the smallest
 * change among equals, and never one that folds the head. When that way will not do, the eyes
 * alone move (the result's `mode` says so); when no place will do for them either, they are
 * resized as well: smaller when they would wrap round the face or run into each other where the
 * wearer's eyes are, larger when the openings are too small to see out of.
 */
export function alignEyes(params: HeadParams, mode: AlignMode = 'face', base?: BaseId): EyeAlignment {
  const r = searchAlignment(params, mode, base)
  if (r.reached) return publicAlignment(r)
  // Moving the whole face can crowd large eyes onto a small muzzle; it, or more head room, can
  // crease the head where the muzzle meets the forehead; head room cannot bring the openings
  // down. The eyes alone may still go.
  const eyes = mode === 'eyes' ? r : searchAlignment(params, 'eyes', base)
  if (eyes.reached) return publicAlignment(eyes)
  // Resized, the eyes move with the face unless only the eyes were to move, or the face moving creases the head.
  const sized = resizedAlignment(params, mode === 'eyes' || r.folds || eyes.folds ? 'eyes' : 'face', base, r.wraps || eyes.wraps)
  return publicAlignment(sized ?? { ...r, crowded: r.crowded && eyes.crowded, folds: r.folds || eyes.folds })
}

function publicAlignment(r: Internal): EyeAlignment {
  const { wraps: _wraps, ...out } = r
  return out
}

/**
 * Eye sizes to try, as shares of the current width (at most three, each one a short search):
 * smaller first when the eyes wrap round the face, larger first otherwise.
 */
const SHRINK = [0.85, 0.72, 0.6]
const GROW = [1.2, 1.4]
const SIZES_TRIED = 3

/**
 * The line-up with the eyes resized: the first size (in order of how much it changes them) at
 * which a place for the openings lets the wearer see straight ahead. Null when none does.
 */
function resizedAlignment(params: HeadParams, mode: AlignMode, base: BaseId | undefined, wraps: boolean): Internal | null {
  const def = baseDef(base).paramDefMap.eyeSize ?? PARAM_DEF_MAP.eyeSize
  const sizes = new Set<number>()
  for (const f of wraps ? [...SHRINK, ...GROW] : [...GROW, ...SHRINK]) {
    const want = params.eyeSize * f
    const size = clamp(Math.round(want / def.step) * def.step, def.min, def.max)
    if (Math.abs(size - params.eyeSize) < def.step || sizes.has(size)) continue
    if (sizes.size >= SIZES_TRIED) break
    sizes.add(size)
    const r = searchAlignment({ ...params, eyeSize: size }, mode, base, true)
    if (r.reached) return { ...r, resized: size - params.eyeSize, limited: r.limited || want < def.min || want > def.max }
  }
  return null
}

/** True when both of the wearer's eyes see straight ahead through eye openings that sit cleanly on the face. */
export function seesAhead(model: HeadBase): boolean {
  const s = sightScore(model)
  return s.ahead && s.clean
}

/**
 * One step of lining up, with no search: the face (or the eyes alone) moved and the eye spacing
 * changed by the first guess at where the openings should be. Null when it would change nothing.
 */
export function firstGuessLineUp(params: HeadParams, mode: 'face' | 'eyes', base: BaseId | undefined, model: HeadBase): HeadParams | null {
  const g = firstGuess(model)
  const dy = Math.round(g.dy)
  const ds = Math.round(g.ds / 2) * 2
  if (dy === 0 && ds === 0) return null
  return moveFace(params, mode, dy, ds, baseDef(base)).params
}

/** Places checked for folds, after the best one folds the head. */
const FOLD_CHECKS = 6

/** With more head room, a fan of sight this share of the best one is good enough to keep the eye spacing. */
const NEAR_BEST = 0.8

/** A line-up as the search found it: also whether a place that sees straight ahead was only turned down as unclean. */
interface Internal extends EyeAlignment {
  wraps: boolean
}

/** The search for one mode. `quick` tries fewer places, mostly around the first guess (for each eye size tried). */
function searchAlignment(params: HeadParams, mode: AlignMode, base?: BaseId, quick = false): Internal {
  // No flat-eye option here (as before): the line-up is measured on the plain head.
  const build = (q: HeadParams) => baseDef(base).build(q, {})
  const model0 = build(params)
  const start = sightScore(model0)
  const g = firstGuess(model0)
  type Try = { dy: number; ds: number; score: number; ahead: boolean; clean: boolean; params: HeadParams; limited: boolean }
  const tried = new Map<string, Try>()
  const attempt = (dy: number, ds: number): Try => {
    // More head room can only lift the wearer, which brings the openings down relative to them.
    dy = mode === 'headroom' ? Math.min(0, Math.round(dy)) : Math.round(dy)
    ds = Math.round(ds / 2) * 2
    const key = `${dy},${ds}`
    const seen = tried.get(key)
    if (seen) return seen
    const m = moveFace(params, mode, dy, ds, baseDef(base))
    const r = dy === 0 && ds === 0 ? start : sightScore(build(m.params))
    const t = { dy, ds, ...r, ...m }
    tried.set(key, t)
    return t
  }
  const cost = (t: Try) => Math.abs(t.dy) + Math.abs(t.ds) / 2
  // A torn opening never wins; then a clear view straight ahead, a wider fan, a smaller change.
  const better = (a: Try, b: Try) =>
    a.clean !== b.clean ? a.clean : a.ahead !== b.ahead ? a.ahead : a.score !== b.score ? a.score > b.score : cost(a) < cost(b)
  const start0 = attempt(0, 0)
  let best = start0
  // Spacings: the first guess's (narrower when the inner edges are outside the wearer's eyes),
  // either side of it, unchanged, and wider (to keep large eyes off a small muzzle).
  const spacings = quick
    ? [...new Set([g.ds - 8, g.ds, g.ds + 8, 0, 16].map((d) => Math.round(d / 2) * 2))]
    : [...new Set([g.ds - 12, g.ds, g.ds + 12, 0, 12, 24].map((d) => Math.round(d / 2) * 2))]
  for (const dy of quick ? [-6, 0, 6] : [-12, -6, 0, 6, 12])
    for (const ds of spacings) {
      const t = attempt(g.dy + dy, ds)
      if (better(t, best)) best = t
    }
  // Refine around the best.
  for (let step = quick ? 2 : 3; step >= 1; step -= 2)
    for (const [dy, ds] of [[step, 0], [-step, 0], [0, 2 * step], [0, -2 * step]]) {
      const t = attempt(best.dy + dy, best.ds + ds)
      if (better(t, best)) best = t
    }
  // More head room keeps the face as it is: of the ways that see straight ahead with nearly
  // the best fan of sight, take the one that changes the eye spacing least (then the height).
  if (mode === 'headroom' && best.ahead && best.clean) {
    const good = [...tried.values()].filter((t) => t.ahead && t.clean && t.score >= best.score * NEAR_BEST)
    good.sort((a, b) => Math.abs(a.ds) - Math.abs(b.ds) || Math.abs(a.dy) - Math.abs(b.dy))
    best = good[0]
  }
  // A place that folds the head is no good either (moving a muzzle down can crease it at the
  // stop): the best of the next few that see straight ahead without folding it, if any.
  // (On a head that already folds, moving the eyes is not what folds it: no check then.)
  let folds = false
  if (best !== start0 && best.ahead && best.clean && foldCount(build(best.params), 1) > 0 && foldCount(model0, 1) === 0) {
    const others = [...tried.values()].filter((t) => t !== best && t !== start0 && t.ahead && t.clean)
    others.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0))
    const flat = others.slice(0, FOLD_CHECKS).find((t) => foldCount(build(t.params), 1) === 0)
    if (flat) best = flat
    else {
      best = start0
      folds = true
    }
  }
  // No clean way to do it: leave the head as it is.
  const crowded = !best.clean && !folds
  if (crowded) best = start0
  const tallKey = baseDef(base).roles.headroom
  return {
    mode,
    params: best.params,
    moved: best.dy,
    spacing: best.ds,
    taller: tallKey ? best.params[tallKey] - params[tallKey] : 0,
    reached: best.ahead && best.clean,
    limited: best.limited,
    crowded,
    resized: 0,
    folds,
    wraps: [...tried.values()].some((t) => t.ahead && !t.clean),
  }
}

/** The wearer offset that brings the wearer's eyes level with the middle of the eye openings. */
export function wearerOffsetForEyes(params: HeadParams, vision: VisionReport): { wearerOffsetY: number; limited: boolean } {
  const want = params.wearerOffsetY + (vision.openingY - vision.wearerEyeY)
  const got = clamp(want, PARAM_DEF_MAP.wearerOffsetY.min, PARAM_DEF_MAP.wearerOffsetY.max)
  return { wearerOffsetY: Math.round(got), limited: Math.abs(got - want) > 0.5 }
}
