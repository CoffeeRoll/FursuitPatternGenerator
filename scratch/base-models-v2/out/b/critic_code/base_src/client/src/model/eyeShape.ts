/**
 * The outline of an eye opening, built from two lids that meet at an inner and an outer corner.
 *
 * In the eye's own frame x runs from the inner corner (−1, the nose side) to the outer corner
 * (+1), and y runs up; both are in units of the eye's half-width and half-height (`eyeSize / 2`
 * and `eyeSize · eyeAspect / 2`). Each corner can sit higher or lower, each lid can be taller or
 * flatter and peak nearer either corner, and either corner can be rounder or more pointed.
 *
 * Each lid is the line between the corners plus a bump `h · (1 − s²)^k`, where s runs from −1 at
 * the inner corner through 0 at the lid's peak to 1 at the outer corner. With k ≤ 1 the bump is
 * concave, so the opening is always convex: the 3D eye, the socket and the print parts are built
 * as fans from its centre and need that. The defaults (corners level, lids 1, peaks centred) give
 * the original ellipse-to-almond shape, so older designs keep their eyes.
 */
import { clamp, lerp } from '../geometry/vec'

export interface EyeShapeParams {
  /** Corner shape: low = rounded-square, 0 = ellipse, high = pointed almond. */
  eyeAlmond: number
  /** Positive points the inner corner and rounds the outer one; negative the other way round. */
  eyeTeardrop: number
  /** Corner heights (fractions of the half-height, + up). */
  eyeInnerCorner: number
  eyeOuterCorner: number
  /** Lid heights above (upper) and below (lower) the line between the corners (fractions of the half-height). */
  eyeUpperLid: number
  eyeLowerLid: number
  /** Where each lid is highest (upper) or lowest (lower): −1 at the inner corner, +1 at the outer. */
  eyeUpperPeak: number
  eyeLowerPeak: number
}

export const EYE_SHAPE_KEYS: readonly (keyof EyeShapeParams)[] = [
  'eyeAlmond',
  'eyeTeardrop',
  'eyeInnerCorner',
  'eyeOuterCorner',
  'eyeUpperLid',
  'eyeLowerLid',
  'eyeUpperPeak',
  'eyeLowerPeak',
]

/** The smallest total height (upper + lower lid) an opening keeps, so it never closes to a line. */
const MIN_OPEN = 0.1

/** Exponent of a lid's bump for a corner-shape value: 0.5 is an ellipse, 1 a parabola (pointed). */
function cornerExponent(c: number): number {
  return clamp(0.5 + 0.45 * c, 0.2, 1)
}

/** Lid heights with the opening kept from closing. */
function lids(p: EyeShapeParams): [number, number] {
  const u = Math.max(0, p.eyeUpperLid)
  const l = Math.max(0, p.eyeLowerLid)
  const open = u + l
  if (open >= MIN_OPEN) return [u, l]
  return open > 0 ? [(u * MIN_OPEN) / open, (l * MIN_OPEN) / open] : [MIN_OPEN / 2, MIN_OPEN / 2]
}

/** The line between the corners at x. */
export function cornerLine(p: EyeShapeParams, x: number): number {
  return lerp(p.eyeInnerCorner, p.eyeOuterCorner, (x + 1) / 2)
}

/** Height of a lid's bump at x (0 at the corners, 1 at its peak). */
function bump(p: EyeShapeParams, x: number, peak: number): number {
  const outer = x >= peak
  const s = outer ? (x - peak) / (1 - peak) : (x - peak) / (1 + peak)
  const c = outer ? p.eyeAlmond - p.eyeTeardrop : p.eyeAlmond + p.eyeTeardrop
  return Math.pow(Math.max(0, 1 - s * s), cornerExponent(c))
}

/** The upper (`upper`) or lower lid's height at x, in the eye's frame before centring. */
export function lidAt(p: EyeShapeParams, x: number, upper: boolean): number {
  const [u, l] = lids(p)
  const peak = clamp(upper ? p.eyeUpperPeak : p.eyeLowerPeak, -0.95, 0.95)
  const h = upper ? u : -l
  return cornerLine(p, x) + h * bump(p, x, peak)
}

/**
 * Outline point for angle t before centring: x = cos t, the upper lid for 0 ≤ t ≤ π and the
 * lower lid after. Corners are at t = 0 (outer) and t = π (inner).
 */
export function rawEyePoint(p: EyeShapeParams, t: number): [number, number] {
  const x = Math.cos(t)
  return [x, lidAt(p, x, Math.sin(t) >= 0)]
}

/** An eye outline, centred on its area centroid (where the iris goes). */
export class EyeOutline {
  /** The centroid, in the raw frame (subtracted from every point). */
  readonly cx: number
  readonly cy: number
  /** Extent of the centred outline (in eye units). */
  readonly top: number
  readonly bottom: number

  readonly p: EyeShapeParams

  constructor(p: EyeShapeParams) {
    this.p = p
    const n = 256
    let area = 0
    let sx = 0
    let sy = 0
    const pts: [number, number][] = []
    for (let i = 0; i < n; i++) pts.push(rawEyePoint(p, (2 * Math.PI * i) / n))
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i]
      const [x1, y1] = pts[(i + 1) % n]
      const cr = x0 * y1 - x1 * y0
      area += cr
      sx += (x0 + x1) * cr
      sy += (y0 + y1) * cr
    }
    this.cx = Math.abs(area) > 1e-9 ? sx / (3 * area) : 0
    this.cy = Math.abs(area) > 1e-9 ? sy / (3 * area) : cornerLine(p, 0)
    this.top = Math.max(...pts.map(([, y]) => y)) - this.cy
    this.bottom = Math.min(...pts.map(([, y]) => y)) - this.cy
  }

  /** Outline point for angle t, centred (x along the eye's width, y up). */
  at(t: number): [number, number] {
    const [x, y] = rawEyePoint(this.p, t)
    return [x - this.cx, y - this.cy]
  }

  /** Farthest the outline reaches from the centre (mm) for half-width a and half-height b. */
  reach(a: number, b: number): number {
    let r = Math.max(a, b)
    for (let i = 0; i < 128; i++) {
      const [x, y] = this.at((2 * Math.PI * i) / 128)
      r = Math.max(r, Math.hypot(a * x, b * y))
    }
    return r
  }
}

/** A named starting point for the eye shape. */
export interface EyeShapePreset {
  id: string
  name: string
  hint: string
  shape: EyeShapeParams
}

const BASE: EyeShapeParams = {
  eyeAlmond: 0.15,
  eyeTeardrop: 0,
  eyeInnerCorner: 0,
  eyeOuterCorner: 0,
  eyeUpperLid: 1,
  eyeLowerLid: 1,
  eyeUpperPeak: 0,
  eyeLowerPeak: 0,
}

const preset = (id: string, name: string, hint: string, shape: Partial<EyeShapeParams>): EyeShapePreset => ({
  id,
  name,
  hint,
  shape: { ...BASE, ...shape },
})

export const EYE_SHAPE_PRESETS: EyeShapePreset[] = [
  preset('round', 'Round', 'A plain oval: friendly and toony', { eyeAlmond: 0 }),
  preset('almond', 'Almond', 'Pointed corners, as on most realistic eyes', { eyeAlmond: 0.85 }),
  preset('toony', 'Toony', 'Tall and rounded with a flatter bottom lid', { eyeAlmond: -0.35, eyeLowerLid: 0.45, eyeLowerPeak: -0.1 }),
  preset('angry', 'Angry', 'Upper lid slanting down to the nose', {
    eyeAlmond: 0.35,
    eyeTeardrop: 0.35,
    eyeInnerCorner: -0.25,
    eyeOuterCorner: 0.2,
    eyeUpperLid: 0.45,
    eyeUpperPeak: 0.55,
    eyeLowerLid: 0.95,
  }),
  preset('sad', 'Sad', 'Upper lid rising to the nose: puppy-dog eyes', {
    eyeAlmond: 0.25,
    eyeInnerCorner: 0.25,
    eyeOuterCorner: -0.3,
    eyeUpperLid: 0.75,
    eyeUpperPeak: -0.45,
    eyeLowerLid: 0.85,
    eyeLowerPeak: 0.15,
  }),
  preset('sleepy', 'Sleepy', 'Heavy, flat upper lid', { eyeAlmond: 0.3, eyeUpperLid: 0.25, eyeLowerLid: 1, eyeLowerPeak: 0.05 }),
  preset('cat', 'Cat', 'Long almond with a raised outer corner', {
    eyeAlmond: 0.9,
    eyeInnerCorner: -0.1,
    eyeOuterCorner: 0.2,
    eyeUpperPeak: 0.1,
    eyeLowerPeak: -0.1,
  }),
  preset('anime', 'Anime', 'Big upper lid peaking outward, pointed outer corner', {
    eyeAlmond: 0.2,
    eyeTeardrop: -0.55,
    eyeOuterCorner: 0.15,
    eyeUpperLid: 1.1,
    eyeUpperPeak: 0.3,
    eyeLowerLid: 0.7,
    eyeLowerPeak: -0.2,
  }),
  preset('teardrop', 'Teardrop', 'Round outer end, pointed toward the nose', {
    eyeAlmond: 0.3,
    eyeTeardrop: 0.8,
    eyeInnerCorner: -0.1,
    eyeUpperPeak: 0.2,
    eyeLowerPeak: 0.2,
  }),
]

/** The preset matching these shape values, if any. */
export function activeEyeShapePreset(p: EyeShapeParams): EyeShapePreset | null {
  return EYE_SHAPE_PRESETS.find((pr) => EYE_SHAPE_KEYS.every((k) => Math.abs(pr.shape[k] - p[k]) < 1e-6)) ?? null
}
