import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping'
import { THETA_MOUTH, type SurfaceParam } from './headModel'
import type { HeadBase } from './headBase'
import { defaultFoamLayout, foamLayoutEdited, type Design, type FoamLayout, type FurFill, type Marking } from './design'
import { evaluateSeams, nameFaces, paramArea, samplePoly, seamFaces, usesMarks, type BuiltinSeamId, type FurFace, type MarkOutlines, type SeamLayout, type UV } from './furSeams'
import { type Vec3, DEG, add, clamp, cross, len, lerp, scale, smoothstep, sub } from '../geometry/vec'
import { cutDarts, evaluateDarts, type DartCut, type EvalDart } from './darts'
import { PathBuilder, mirrorPoly, mirrorRing, panelGeometry, pointInPoly, ringArea, type SeamKeyLike } from './paramPath'

export { mirrorPoly, mirrorRing, pointInPoly, pointInRing, ringArea } from './paramPath'

/**
 * Seam layout, markings and openings, all expressed as polygons in the head's
 * parameter space (u = theta, v = arc length along the head).
 */

export type Side = 'L' | 'R' | 'C'

export interface PanelDef {
  id: string
  name: string
  side: Side
  poly: Polygon
}

export interface Region {
  /** Stable id: panel-side[-marking] */
  id: string
  panelId: string
  panelName: string
  side: Side
  marking?: Marking
  /** The user's fill colour for this piece. */
  fill?: FurFill
  /** Moving jaw: the piece is on the lower jaw (below the lip line). */
  lowerJaw?: boolean
  name: string
  color: string
  geom: MultiPolygon
}

export interface HeadRegions {
  panels: PanelDef[]
  /** Fur pieces (after markings and openings). */
  fur: Region[]
  /** Foam pieces (structural panels minus eye and neck openings). */
  foam: Region[]
  eyes: { L: Ring; R: Ring }
  nose: MultiPolygon
  neck: MultiPolygon
  /**
   * A mask head's hood: everything behind the shell's edge, where there is no base (foam or
   * print) and the fur lies on a fabric hood. Empty on a helmet head.
   */
  hood: MultiPolygon
  /** Polylines (u, v) of every seam, for drawing on the 3D model. */
  seamKey: SeamKey
  /** Moving jaw only: the lower jaw region (it separates from the head along the lip line). */
  jaw: { L: Polygon; R: Polygon } | null
  /**
   * Upper lip line for the left side in (u, v), from the mouth corner to the
   * centre under the nose. With a moving jaw this is where the head and jaw part.
   */
  lip: [number, number][]
  /** The fur seams as evaluated for this head (built-in plus the user's). */
  furSeams: SeamLayout
  /** Fur seams with an end that meets no other seam, so they divide nothing there. */
  danglingSeams: string[]
  /** The fur seam layout could not be resolved and the built-in panels were used. */
  furLayoutFailed: boolean
  /** The foam seams as evaluated for this head (built-in plus the foam layout's own). */
  foamSeams: SeamLayout
  /** Foam seams with an end that meets no other seam, so they divide nothing there. */
  foamDangling: string[]
  /** The foam seam layout could not be resolved and the built-in panels were used. */
  foamLayoutFailed: boolean
  /** The foam layout's darts as evaluated for this head. */
  foamDarts: EvalDart[]
  /** Each dart (and its mirror copy) as cut from its foam piece, or why it is not cut. */
  dartCuts: DartCut[]
}

export interface SeamKey {
  thetaMuzzleTop: number
  thetaMouth: number
  thetaEyeLine: number
  zSide: number
  /** z of the seam where the muzzle panels start (kept in front of the eye openings). */
  zStopSeam: number
  /** Half-width (theta) of the head top strip where it meets the muzzle top. */
  thetaTopAtStop: number
}

const TAU = Math.PI * 2

/** Approximate surface area (mm^2) of a parameter-space polygon (grid integration). */
export function polyArea3D(model: HeadBase, poly: Polygon, res = 20): number {
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const [u, v] of poly[0]) {
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
  }
  const du = (maxU - minU) / res
  const dv = (maxV - minV) / res
  if (du <= 0 || dv <= 0) return 0
  let area = 0
  for (let j = 0; j < res; j++) {
    const v = minV + (j + 0.5) * dv
    const z = model.zOfV(v)
    const zv = model.zOfV(Math.min(1, v + dv * 0.5))
    for (let i = 0; i < res; i++) {
      const u = minU + (i + 0.5) * du
      if (!pointInPoly(u, v, poly)) continue
      const p0 = model.point(z, u)
      const Fu = scale(sub(model.point(z, u + du * 0.5), p0), 2 / du)
      const Fv = scale(sub(model.point(zv, u), p0), 2 / dv)
      area += len(cross(Fu, Fv)) * du * dv
    }
  }
  return area
}

/** An ellipse drawn on the surface around a parameter point, as a ring in (u, v). */
export function surfaceEllipse(
  model: HeadBase,
  center: SurfaceParam,
  e1: Vec3,
  e2: Vec3,
  origin: Vec3,
  a: number,
  b: number,
  shape: (t: number) => [number, number] = (t) => [Math.cos(t), Math.sin(t)],
  n = 72,
): Ring {
  const ring: Ring = []
  const steps = 6
  for (let i = 0; i < n; i++) {
    const t = (TAU * i) / n
    const [x, y] = shape(t)
    // March out from the centre: Gauss-Newton only converges from a nearby start
    // where the surface folds (e.g. at the stop between muzzle and forehead).
    let guess = center
    for (let k = 1; k <= steps; k++) {
      const r = k / steps
      const q = add(add(origin, scale(e1, a * x * r)), scale(e2, b * y * r))
      guess = model.project(q, guess, k === steps ? 12 : 6)
    }
    ring.push([guess.theta, model.vOfZ(guess.z)])
  }
  ring.push([ring[0][0], ring[0][1]])
  return ring
}

// ------------------------------------------------------------ layout
export function buildSeamKey(model: HeadBase): SeamKey {
  const thetaMT = model.layout?.thetaMuzzleTop ?? 36 * DEG
  const thetaMouth = model.layout?.thetaMouth ?? THETA_MOUTH
  const thetaEyeLine = clamp(model.eye.param.theta, thetaMT + 8 * DEG, thetaMouth - 14 * DEG)
  const span = model.zFront - model.zBack
  const zSide = clamp(
    Math.min(model.ear.param.z - 12, model.eye.param.z - model.eye.a - 28),
    model.zBack + 0.16 * span,
    model.zSeamCorner - 25,
  )
  // Keep the eye openings inside the brow/cheek panels: push the stop seam in front
  // of the eye and narrow the top strip so it passes between the eyes.
  let eyeZMax = -Infinity
  let eyeThetaMin = Infinity
  for (const [t, v] of buildEyeRing(model)) {
    eyeZMax = Math.max(eyeZMax, model.zOfV(v))
    eyeThetaMin = Math.min(eyeThetaMin, Math.abs(t))
  }
  const zStopSeam = clamp(eyeZMax + 10, model.zStop, model.zFront - 0.5 * (model.zFront - model.zStop))
  const thetaTopAtStop = clamp(eyeThetaMin - 5 * DEG, 12 * DEG, thetaMT)
  return { thetaMuzzleTop: thetaMT, thetaMouth, thetaEyeLine, zSide, zStopSeam, thetaTopAtStop }
}

export function buildPanels(model: HeadBase, key: SeamKey): PanelDef[] {
  const zT = model.zFront
  const zB = model.zBack
  const zS = key.zStopSeam
  const zMC = model.zMouthCorner
  const zSC = model.zSeamCorner
  const { thetaMuzzleTop: tMT, thetaMouth: tMo, thetaEyeLine: tEL, zSide } = key
  const { tts, seam, tELs, zSeamEL } = panelGeometry(model, key)
  const P = () => new PathBuilder(model)

  const muzzleTop = P()
    .alongZ(() => tMT, zT, zS)
    .alongTheta(zS, tMT, -tMT)
    .alongZ(() => -tMT, zS, zT)
    .alongTheta(zT, -tMT, tMT)
    .ring()

  // The muzzle sides meet down the philtrum, from the nose to where the lip splits; the
  // lower jaw starts at the lip line.
  const lip = model.lip.params
  const zSplit = lip[lip.length - 1].z
  const muzzleSide = P()
    .alongZ(() => tMT, zS, zT)
    .alongTheta(zT, tMT, Math.PI)
    .alongZ(() => Math.PI, zT, zSplit)
    .through(lip.slice().reverse())
    .alongZ(() => tMo, zMC, zSC)
    .curve((t) => seam(1 - t))
    .ring()

  const jaw = P()
    .through(lip)
    .alongZ(() => Math.PI, zSplit, zMC)
    .alongTheta(zMC, Math.PI, tMo)
    .ring()

  const topStrip = P()
    .alongZ((z) => tts(z), zB, zS)
    .alongTheta(zS, tMT, -tMT)
    .alongZ((z) => -tts(z), zS, zB)
    .alongTheta(zB, -tts(zB), tts(zB))
    .ring()

  const brow = P()
    .alongZ((z) => tts(z), zS, zSide)
    .alongTheta(zSide, tts(zSide), tEL)
    .alongZ(() => tEL, zSide, zSeamEL)
    .curve((t) => seam(tELs * (1 - t)), 30)
    .ring()

  const cheek = P()
    .alongZ(() => tEL, zSeamEL, zSide)
    .alongTheta(zSide, tEL, Math.PI)
    .alongZ(() => Math.PI, zSide, zMC)
    .alongTheta(zMC, Math.PI, tMo)
    // under the snout, from the mouth corner back to the seam behind the muzzle
    .alongZ(() => tMo, zMC, zSC)
    .curve((t) => seam(1 - t * (1 - tELs)), 30)
    .ring()

  const back = P()
    .alongZ((z) => tts(z), zSide, zB)
    .alongTheta(zB, tts(zB), Math.PI)
    .alongZ(() => Math.PI, zB, zSide)
    .alongTheta(zSide, Math.PI, tts(zSide))
    .ring()

  const panels: PanelDef[] = [
    { id: 'muzzleTop', name: 'Muzzle top', side: 'C', poly: [muzzleTop] },
    { id: 'topStrip', name: 'Head top strip', side: 'C', poly: [topStrip] },
  ]
  const sided: [string, string, Ring][] = [
    ['muzzleSide', 'Muzzle side', muzzleSide],
    ['jaw', 'Lower jaw', jaw],
    ['brow', 'Brow', brow],
    ['cheek', 'Cheek', cheek],
    ['back', 'Back of head', back],
  ]
  for (const [id, name, ring] of sided) {
    panels.push({ id, name, side: 'L', poly: [ring] })
    panels.push({ id, name, side: 'R', poly: [mirrorRing(ring)] })
  }
  return panels
}

// ---------------------------------------------------------- openings
export function buildEyeRing(model: HeadBase): Ring {
  const e = model.eye
  return surfaceEllipse(model, e.param, e.e1, e.e2, e.center, e.a, e.b, (t) => model.eyeShape(t), 96)
}

export function buildNose(model: HeadBase): MultiPolygon {
  const clean = model.noseOutline()
  const ring: Ring = [[-Math.PI, 0], [Math.PI, 0]]
  for (let i = clean.length - 1; i >= 0; i--) ring.push([clean[i][0], clean[i][1]])
  for (let i = 1; i < clean.length; i++) ring.push([-clean[i][0], clean[i][1]])
  ring.push([-Math.PI, 0])
  return [[ring]]
}

/**
 * The hood of a mask head in (u, v): everything behind the shell's edge. Empty on a helmet head.
 * `lead` starts it that much (in v) in front of the edge.
 */
export function buildHood(model: HeadBase, lead = 0): MultiPolygon {
  const edge = model.shellEdge
  if (!edge) return []
  const behind = (th: number, v: number) => edge.behind(model.evalUV(th, v))
  const n = 90
  const half: Ring = []
  for (let i = 0; i <= n; i++) {
    const th = (Math.PI * i) / n
    // The first crossing from the front, then a bisection.
    let lo = 0
    let hi = 1
    for (let j = 1; j <= 120; j++) {
      if (behind(th, j / 120) >= 0) {
        hi = j / 120
        break
      }
      lo = j / 120
    }
    for (let it = 0; it < 18; it++) {
      const mid = (lo + hi) / 2
      if (behind(th, mid) >= 0) hi = mid
      else lo = mid
    }
    half.push([th, Math.max(0, hi - lead)])
  }
  const ring: Ring = []
  for (let i = n; i >= 1; i--) ring.push([-half[i][0], half[i][1]])
  for (const q of half) ring.push(q)
  ring.push([Math.PI, 1], [-Math.PI, 1])
  return [[ring]]
}

/** The places with no base on them: the eye and neck openings, and a mask's hood. */
export function baseHoles(regions: Pick<HeadRegions, 'eyes' | 'neck' | 'hood'>): MultiPolygon {
  const eyes: MultiPolygon = [[regions.eyes.L], [regions.eyes.R]]
  return polygonClipping.union(eyes, ...(regions.neck.length ? [regions.neck] : []), ...(regions.hood.length ? [regions.hood] : []))
}

export function buildNeck(model: HeadBase): MultiPolygon {
  const p = model.p
  const wh = model.wearerHead()
  const aN = wh.radii[0] + p.neckOpeningExtra / 2
  const bN = wh.radii[2] + p.neckOpeningExtra / 2
  const zc = wh.center[2]
  const z0 = Math.max(zc - bN, model.zBack + 8)
  const z1 = Math.min(zc + bN, model.zFront - 8)
  if (z1 - z0 < 10) return []
  const ring: Ring = []
  const n = 60
  ring.push([Math.PI, model.vOfZ(z0)])
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n)
    const t = (z - zc) / bN
    const hw = aN * Math.sqrt(Math.max(0, 1 - t * t))
    const th = Math.max(model.bottomLocate(hw, z), Math.PI / 2 + 0.04)
    ring.push([th, model.vOfZ(z)])
  }
  ring.push([Math.PI, model.vOfZ(z1)])
  ring.push([Math.PI, model.vOfZ(z0)])
  const open: MultiPolygon = [[ring], [mirrorRing(ring)]]
  // The hood from a hair in front of the shell's edge, so that the opening's outline crosses the
  // hood's instead of lying on it (outlines that lie on each other make the clipping fail).
  const hood = buildHood(model, 0.004)
  if (!hood.length) return open
  // On the hood, only what is under the base of the skull is open: the ring above reaches up the
  // back of the head there (the hood is small round its back pole), which the hood covers.
  const low = hoodLow(model)
  if (!low.length) return polygonClipping.difference(open, hood)
  const kept = polygonClipping.difference(hood, low)
  const all = polygonClipping.union(open, polygonClipping.intersection(low, hood))
  return kept.length ? polygonClipping.difference(all, kept) : all
}

/** How far down the hood of a mask head goes, as a share of the wearer's head below its middle. */
const HOOD_DEPTH = 0.62

/**
 * On a mask head, what lies below the base of the wearer's skull: the hood is open there (it ends
 * round the neck), so that part of it joins the neck opening.
 */
function hoodLow(model: HeadBase): MultiPolygon {
  const wh = model.wearerHead()
  const yCut = wh.center[1] - HOOD_DEPTH * wh.radii[1]
  // Per slice, the angle below which the slice is under the cut; slices wholly above it are left out.
  const n = 120
  const right: Ring = []
  for (let j = 1; j < n; j++) {
    const v = j / n
    const z = model.zOfV(v)
    let lo = 0.3 * Math.PI
    let hi = Math.PI
    if (model.point(z, hi)[1] >= yCut) continue
    if (model.point(z, lo)[1] < yCut) hi = lo
    else
      for (let it = 0; it < 20; it++) {
        const mid = (lo + hi) / 2
        if (model.point(z, mid)[1] < yCut) hi = mid
        else lo = mid
      }
    right.push([(lo + hi) / 2, v])
  }
  if (right.length < 2) return []
  // Closed past the bottom centre line, so that its edge does not lie on the hood's there.
  const over = Math.PI + 0.2
  right.push([over, right[right.length - 1][1]], [over, right[0][1]])
  return [[right], [mirrorRing(right)]]
}

// ---------------------------------------------------------- markings
/** Half-width (degrees around the head) of a centre stripe at sizes 0 and 1. */
export const STRIPE_WIDTH: readonly [number, number] = [3, 26]

/** Centre stripe half-width (degrees) for a marking size. */
export function stripeWidth(size: number): number {
  return lerp(STRIPE_WIDTH[0], STRIPE_WIDTH[1], size)
}

/** The marking size that gives a centre stripe this half-width (degrees), within 0..1. */
export function stripeSize(width: number): number {
  return clamp((width - STRIPE_WIDTH[0]) / (STRIPE_WIDTH[1] - STRIPE_WIDTH[0]), 0, 1)
}

function both(ring: Ring): MultiPolygon {
  return [[ring], [mirrorRing(ring)]]
}

export function buildMarkingGeom(model: HeadBase, m: Marking): MultiPolygon {
  const zT = model.zFront
  const zB = model.zBack
  const span = zT - zB
  const muzLen = Math.max(10, zT - model.zFace)
  const C = model.C
  const P = () => new PathBuilder(model)
  switch (m.type) {
    case 'muzzle': {
      const z0 = lerp(zT - 0.3 * muzLen - 10, model.zSeamCorner - 0.1 * C, m.size)
      const zf = (th: number) => z0 - m.extent * 0.3 * C * (1 - Math.cos(th)) * 0.5
      const ring = P()
        .curve((t) => {
          const th = lerp(-Math.PI, Math.PI, t)
          return [th, zf(th)]
        }, 120)
        .alongTheta(zT, Math.PI, -Math.PI)
        .ring()
      return [[ring]]
    }
    case 'lowerFace': {
      const ta = lerp(150, 62, m.size) * DEG
      const tb = lerp(160, 70, m.size) * DEG
      const zEnd = lerp(model.zSeamCorner - 0.05 * C, zB + 0.3 * span, m.extent)
      const tail = 0.14 * C
      const f = (z: number) => lerp(ta, tb, smoothstep(zT, zEnd, z))
      const ring = P()
        .alongZ(f, zT, zEnd)
        .curve((t) => [lerp(tb, Math.PI, Math.sin((t * Math.PI) / 2)), zEnd - tail * (1 - Math.cos((t * Math.PI) / 2))], 24)
        .alongZ(() => Math.PI, zEnd - tail, zT)
        .alongTheta(zT, Math.PI, ta)
        .ring()
      return both(ring)
    }
    case 'mask': {
      const e = model.eye
      const a = e.a * (1.35 + m.size * 0.9) + 6
      const b = e.b * (1.3 + m.size * 0.8) + 8
      const origin = add(e.center, scale(e.e1, m.extent * a * 0.45))
      const r = surfaceEllipse(model, e.param, e.e1, e.e2, origin, a, b, (t) => {
        const [x, y] = [Math.cos(t), Math.sin(t)]
        return [x, y * (1 - 0.25 * m.extent * x)]
      })
      return both(r)
    }
    case 'stripe': {
      const w = stripeWidth(m.size) * DEG
      const z2 = lerp(model.zStop - 0.2 * C, zB + 0.04 * span, m.extent)
      const taper = Math.max(12, 0.25 * C)
      const wf = (z: number) => w * Math.sqrt(smoothstep(z2, z2 + taper, z)) + 1e-4
      const ring = P()
        .alongZ(wf, zT, z2)
        .alongZ((z) => -wf(z), z2, zT)
        .alongTheta(zT, -wf(zT), wf(zT))
        .ring()
      return [[ring]]
    }
    case 'browSpots': {
      const e = model.eye
      const up: Vec3 = e.e2
      const origin = add(e.center, scale(up, e.b * model.eyeOutline.top + 10 + m.extent * 28))
      const guess = model.project(origin, e.param)
      const r = 7 + m.size * 20
      const ring = surfaceEllipse(model, guess, e.e1, e.e2, origin, r * 1.15, r * 0.85, undefined, 48)
      return both(ring)
    }
    case 'cheekPatch': {
      const cp = model.cheekParam
      const fr = model.tangentFrame(cp)
      const base = model.cheekRadius
      const b = base * (0.3 + 0.45 * m.size)
      const a = b * (1 + m.extent * 0.8)
      const ring = surfaceEllipse(model, cp, fr.e1, fr.e2, fr.center, a, b, undefined, 64)
      return both(ring)
    }
    case 'earTips':
      return []
  }
}

// ---------------------------------------------------------- mouth
/**
 * Upper lip line (left side) in (u, v), from the mouth corner to where the lip splits under
 * the nose (see `HeadBase.lip`). With a moving jaw this is where the head and jaw part.
 */
export function buildLip(model: HeadBase): [number, number][] {
  return model.lip.params.map((q) => [q.theta, model.vOfZ(q.z)])
}

/** Lower jaw region (left side): the jaw panel below the lip line. */
function buildJawRegion(model: HeadBase, key: SeamKey, lip: [number, number][]): Polygon {
  const vCorner = model.vOfZ(model.zMouthCorner)
  const ring: Ring = lip.map(([u, v]) => [u, v] as [number, number])
  ring.push([Math.PI, vCorner])
  // (the ring closes back to lip[0], the mouth corner)
  void key
  // orient counter-clockwise like the other panels
  const r = ringArea(ring.concat([ring[0]])) < 0 ? ring.slice().reverse() : ring
  r.push([r[0][0], r[0][1]])
  return [r]
}

function sideMask(side: 'left' | 'right'): MultiPolygon {
  const u0 = side === 'left' ? 0 : -Math.PI - 0.01
  const u1 = side === 'left' ? Math.PI + 0.01 : 0
  return [[[[u0, -0.01], [u1, -0.01], [u1, 1.01], [u0, 1.01], [u0, -0.01]]]]
}

// ---------------------------------------------------------- assembly
const MIN_PIECE_AREA = 120 // mm^2

function clean(geom: MultiPolygon, model: HeadBase): { big: MultiPolygon; small: MultiPolygon } {
  const big: MultiPolygon = []
  const small: MultiPolygon = []
  for (const poly of geom) {
    if (polyArea3D(model, poly) >= MIN_PIECE_AREA) big.push(poly)
    else small.push(poly)
  }
  return { big, small }
}

export function buildRegions(model: HeadBase, design: Design): HeadRegions {
  const key = buildSeamKey(model)
  const panels = buildPanels(model, key)
  const eyeL = buildEyeRing(model)
  const eyeR = mirrorRing(eyeL)
  const nose = buildNose(model)
  const neck = buildNeck(model)
  const hood = buildHood(model)
  const lip = buildLip(model)

  // Moving jaw: the jaw panel stops at the lip line under the nose; the part of
  // the nose base it used to cover moves to the muzzle side panel.
  let jaw: HeadRegions['jaw'] = null
  if (design.features.movingJaw) {
    const jL = buildJawRegion(model, key, lip)
    jaw = { L: jL, R: mirrorPoly(jL) }
    for (const pnl of panels) {
      if (pnl.side === 'C') continue
      const j = pnl.side === 'L' ? jL : jaw.R
      if (pnl.id === 'muzzleSide') {
        const jawPanel = panels.find((q) => q.id === 'jaw' && q.side === pnl.side)!
        const extra = polygonClipping.difference(jawPanel.poly, j)
        const merged = polygonClipping.union(pnl.poly, ...(extra.length ? [extra] : []))
        pnl.poly = merged.reduce((best, p) => (Math.abs(ringArea(p[0])) > Math.abs(ringArea(best[0])) ? p : best), merged[0])
      }
    }
    // muzzle side must be merged from the original jaw panel, so trim the jaw last
    for (const pnl of panels) {
      if (pnl.id === 'jaw' && pnl.side !== 'C') pnl.poly = pnl.side === 'L' ? jL : jaw.R
    }
  }
  const eyes: MultiPolygon = [[eyeL], [eyeR]]

  const furHoles = polygonClipping.union(eyes, nose, ...(neck.length ? [neck] : []))
  const foamHoles = baseHoles({ eyes: { L: eyeL, R: eyeR }, neck, hood })

  // Foam pieces: the panels themselves until the foam seams are edited (so a design whose foam seams were never
  // edited keeps exactly its foam pieces from before the foam layout), then the faces between the foam seams,
  // traced and named like the fur's. With a moving jaw the jaw cut (the lip line and the jaw back) is fixed.
  const lipSeam = design.features.movingJaw ? (lip as UV[]) : null
  const {
    seams: foamSeams,
    foam,
    dangling: foamDangling,
    failed: foamLayoutFailed,
  } = foamRegionsFor({ model, key, panels, holes: foamHoles, lip: lipSeam }, design.foamLayout)

  // Darts: thin wedges cut from the foam pieces, from the edge to the tip (only an edited foam layout has darts).
  const foamDarts = evaluateDarts(foamSeams, design.foamLayout?.darts ?? [])
  const dartCuts = foamDarts.length ? cutDarts(model, foam, foamDarts) : []

  // Fur pieces come from the fur seam layout (the built-in seams follow the panels). Seams can end on the edge of a
  // marking: that edge then divides the pieces as well.
  const markGeoms = markingGeoms(model, design)
  const furSeams = evaluateSeams(model, key, design.furLayout, lipSeam, [], markGeoms)
  let faces: FurFace[]
  let danglingSeams: string[] = []
  let furLayoutFailed = false
  try {
    const res = furFaces(model, furSeams, panels)
    faces = res.faces
    danglingSeams = res.dangling
  } catch {
    furLayoutFailed = true
    faces = panels.map((p) => ({ id: p.id, name: p.name, side: p.side, poly: p.poly }))
  }
  const inJaw = (poly: Polygon) => onLowerJaw(jaw, [poly])
  let fur: Region[] = []
  for (const f of faces) {
    let furGeom: MultiPolygon
    try {
      furGeom = clean(polygonClipping.difference(f.poly, furHoles), model).big
    } catch {
      continue
    }
    if (furGeom.length) {
      fur.push({
        id: `${f.id}-${f.side}`,
        panelId: f.id,
        panelName: f.name,
        side: f.side,
        lowerJaw: inJaw(f.poly),
        name: f.name,
        color: design.colors.base,
        geom: furGeom,
      })
    }
  }

  for (const mk of design.markings) {
    const mg = markGeoms.get(mk.id)
    if (!mg) continue
    const next: Region[] = []
    for (const r of fur) {
      let inter: MultiPolygon
      try {
        inter = polygonClipping.intersection(r.geom, mg)
      } catch {
        next.push(r)
        continue
      }
      const { big } = clean(inter, model)
      if (!big.length) {
        next.push(r)
        continue
      }
      const rest = clean(polygonClipping.difference(r.geom, big), model)
      // Fold slivers of the remaining base colour into the marking.
      // (The clipping library can fail on near-degenerate slivers: then the slivers stay out.)
      let markGeom = big
      if (rest.small.length) {
        try {
          markGeom = polygonClipping.union(big, rest.small)
        } catch {
          markGeom = big
        }
      }
      if (rest.big.length) next.push({ ...r, geom: rest.big })
      next.push({
        id: `${r.panelId}-${r.side}-${mk.id}`,
        panelId: r.panelId,
        panelName: r.panelName,
        side: r.side,
        marking: mk,
        name: `${r.panelName} · ${mk.name}`,
        color: mk.color,
        geom: markGeom,
      })
    }
    fur = next
  }
  // Overlapping markings can leave two regions of one colour on the same panel
  // (e.g. a chin patch cut from both the plain cheek and a muzzle marking):
  // merge them so each is one piece.
  const merged: Region[] = []
  for (const r of fur) {
    const same = merged.find((q) => q.id === r.id)
    if (!same) {
      merged.push(r)
      continue
    }
    try {
      same.geom = polygonClipping.union(same.geom, r.geom)
    } catch {
      merged.push({ ...r, id: `${r.id}~${merged.length}` })
    }
  }
  fur = applyFills(merged, design.furLayout.fills)

  return {
    panels,
    fur,
    foam,
    eyes: { L: eyeL, R: eyeR },
    nose,
    neck,
    hood,
    seamKey: key,
    jaw,
    lip,
    furSeams,
    danglingSeams,
    furLayoutFailed,
    foamSeams,
    foamDangling,
    foamLayoutFailed,
    foamDarts,
    dartCuts,
  }
}

/**
 * Each marking that cuts the fur, as it lies on the head (one-sided markings on their side only), by marking id:
 * the areas the fur regions are cut by, and the edges that seams can end on.
 */
export function markingGeoms(model: HeadBase, design: Pick<Design, 'markings'>): Map<string, MultiPolygon> {
  const out = new Map<string, MultiPolygon>()
  for (const mk of design.markings) {
    if (!mk.enabled || mk.type === 'earTips') continue
    let mg: MultiPolygon
    try {
      mg = buildMarkingGeom(model, mk)
      if (mk.side !== 'both') mg = polygonClipping.intersection(mg, sideMask(mk.side))
    } catch {
      continue
    }
    if (mg.length) out.set(mk.id, mg)
  }
  return out
}

/** What the foam pieces are cut from besides the foam seams: the head, its panels and its openings. */
export interface FoamContext {
  model: HeadBase
  key: SeamKeyLike
  /** The built-in panels (with a moving jaw, as the jaw cut leaves them). */
  panels: PanelDef[]
  /** The eye and neck openings. */
  holes: MultiPolygon
  /** The moving jaw's lip line (left side), or null. */
  lip: UV[] | null
}

/**
 * The foam pieces of a foam layout: the panels themselves while it is the built-in one (undefined, or `traced`
 * false and unedited), so a design whose foam seams were never edited keeps exactly its foam pieces from before
 * the foam layout; else the faces between the foam seams, traced and named like the fur's. With a moving jaw the
 * jaw cut (the lip line and the jaw back) is fixed.
 */
export function foamRegionsFor(
  ctx: FoamContext,
  layout: FoamLayout | undefined,
  traced = false,
): { seams: SeamLayout; foam: Region[]; dangling: string[]; failed: boolean } {
  const { model, key, panels, holes, lip } = ctx
  const seams = evaluateSeams(model, key, layout ?? defaultFoamLayout(), lip, lip ? FOAM_JAW_FIXED : [])
  let faces: FurFace[] = panels.map((p) => ({ id: p.id, name: p.name, side: p.side, poly: p.poly }))
  let dangling: string[] = []
  let failed = false
  if (traced || foamLayoutEdited(layout)) {
    try {
      const res = furFaces(model, seams, panels)
      faces = res.faces
      dangling = res.dangling
    } catch {
      failed = true
    }
  }
  const foam: Region[] = []
  for (const f of faces) {
    let geom: MultiPolygon
    try {
      geom = clean(polygonClipping.difference(f.poly, holes), model).big
    } catch {
      continue
    }
    if (geom.length) foam.push({ id: `${f.id}-${f.side}`, panelId: f.id, panelName: f.name, side: f.side, name: f.name, color: '#e8d36a', geom })
  }
  return { seams, foam, dangling, failed }
}

/** Smallest fur piece kept on its own (mm^2); smaller faces join a neighbour. */
const MIN_FACE_AREA = 150

/** Pieces of the parameter map between the fur seams, named after the panels they cover. */
export function furFaces(
  model: HeadBase,
  layout: SeamLayout,
  panels: PanelDef[],
): { faces: FurFace[]; dangling: string[] } {
  const res = seamFaces(layout)
  let polys = res.faces
  const total = polys.reduce((a, p) => a + paramArea(p), 0)
  if (!polys.length || Math.abs(total - 2 * Math.PI) > 2e-3) throw new Error('Fur seams do not cover the head')
  // Slivers (e.g. two seams drawn almost on top of each other) join the neighbour they share most with.
  for (let guard = 0; guard < 50; guard++) {
    const areas = polys.map((p) => polyArea3D(model, p, 12))
    const i = areas.findIndex((a) => a < MIN_FACE_AREA)
    if (i < 0 || polys.length < 2) break
    const key = (p: [number, number]) => `${p[0].toFixed(9)},${p[1].toFixed(9)}`
    const mine = new Set(polys[i][0].map(key))
    let best = -1
    let bestShared = 0
    polys.forEach((p, j) => {
      if (j === i) return
      let shared = 0
      for (const ring of p) for (const q of ring) if (mine.has(key(q))) shared++
      if (shared > bestShared) {
        bestShared = shared
        best = j
      }
    })
    if (best < 0) {
      polys = polys.filter((_, j) => j !== i)
      continue
    }
    const merged = polygonClipping.union([polys[i]], [polys[best]])
    const big = merged.reduce((a, p) => (paramArea(p) > paramArea(a) ? p : a), merged[0])
    polys = polys.filter((_, j) => j !== i && j !== best)
    polys.push(big)
  }
  return { faces: nameFaces(polys, panels, layout.marks), dangling: [...res.dangling] }
}

/** The user's fills: the piece under each fill point takes its colour (and pile, and name). */
function applyFills(fur: Region[], fills: FurFill[]): Region[] {
  let out = fur
  for (const f of fills) {
    const points: [number, number][] = [[f.u, f.v]]
    if (f.mirror && Math.abs(f.u) > 1e-6) points.push([-f.u, f.v])
    for (const [u, v] of points) {
      const ri = out.findIndex((r) => r.geom.some((poly) => pointInPoly(u, v, poly)))
      if (ri < 0) continue
      const r = out[ri]
      const pi = r.geom.findIndex((poly) => pointInPoly(u, v, poly))
      const filled: Region = {
        ...r,
        id: `${r.id}-${f.id}`,
        fill: f,
        name: f.name ?? r.name,
        color: f.color ?? r.color,
        geom: [r.geom[pi]],
      }
      const rest = r.geom.filter((_, j) => j !== pi)
      out = [...out.slice(0, ri), ...(rest.length ? [{ ...r, geom: rest }] : []), filled, ...out.slice(ri + 1)]
    }
  }
  return out
}

/** The fur seams of a design on a head (what buildRegions uses), for the seam editor. */
export function evaluateFurSeams(model: HeadBase, design: Design): SeamLayout {
  return evaluateLayerSeams(model, design, 'fur')
}

/** The fur or foam seams of a design on a head (what buildRegions uses), for the seam editor. */
export function evaluateLayerSeams(model: HeadBase, design: Design, layer: SeamLayer): SeamLayout {
  const key = buildSeamKey(model)
  const lip = design.features.movingJaw ? (buildLip(model) as UV[]) : null
  if (layer === 'foam') return evaluateFoamSeams(model, key, design, lip)
  // the markings' outlines only when a seam ends on one (they take a moment to build)
  const marks: MarkOutlines | undefined = usesMarks(design.furLayout) ? markingGeoms(model, design) : undefined
  return evaluateSeams(model, key, design.furLayout, lip, [], marks)
}

/** The foam layout's darts on a head (what buildRegions cuts), for the seam editor. */
export function evaluateFoamDarts(model: HeadBase, design: Design, seams = evaluateLayerSeams(model, design, 'foam')): EvalDart[] {
  return evaluateDarts(seams, design.foamLayout?.darts ?? [])
}

/**
 * The built-in foam seams that the foam layout cannot move or hide with a moving jaw: the jaw back, the hinge
 * side of the jaw cut (the lip line, its top, is fixed in both layers). The jaw is a part of its own, so the
 * foam must be cut all the way round it.
 */
export const FOAM_JAW_FIXED: readonly BuiltinSeamId[] = ['jawBack']

/** The foam seams of a design (its foam layout, or the built-in seams), with the jaw cut fixed for a moving jaw. */
function evaluateFoamSeams(model: HeadBase, key: SeamKeyLike, design: Design, lip: UV[] | null): SeamLayout {
  return evaluateSeams(model, key, design.foamLayout ?? defaultFoamLayout(), lip, lip ? FOAM_JAW_FIXED : [])
}

/** The eye and neck openings as polygons in (u, v): the holes cut from the foam and fur pieces. */
export function openingPolys(regions: Pick<HeadRegions, 'eyes' | 'neck'>): Polygon[] {
  return [[regions.eyes.L], [regions.eyes.R], ...regions.neck]
}

/**
 * Whether a piece lies mostly on the moving jaw (`jaw` null: there is none), by area: points on the piece's
 * edge can all lie on the jaw's edge when a marking covers the whole jaw.
 */
export function onLowerJaw(jaw: HeadRegions['jaw'] | undefined, geom: MultiPolygon): boolean {
  if (!jaw) return false
  let total = 0
  for (const poly of geom) total += paramArea(poly)
  if (total <= 0) return false
  let on = 0
  try {
    for (const q of polygonClipping.intersection(geom, [jaw.L, jaw.R])) on += paramArea(q)
  } catch {
    const pts = geom.flatMap((poly) => samplePoly(poly, 8))
    return pts.filter(([u, v]) => pointInPoly(u, v, u >= 0 ? jaw.L : jaw.R)).length > pts.length / 2
  }
  return on > 0.5 * total
}

/** The two seam layouts: the fur's (fur pieces, in colours) and the foam base's. */
export type SeamLayer = 'fur' | 'foam'
