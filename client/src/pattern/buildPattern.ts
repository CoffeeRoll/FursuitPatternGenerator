import polylabel from 'polylabel'
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping'
import { earParamsFor, earsDiffer, type Design, type Marking } from '../model/design'
import { earTipFor, earTipZone } from '../render/featureGeometry'
import type { HeadModel } from '../model/headModel'
import { designHead } from '../model/designHead'
import { EarModel } from '../model/earModel'
import { earWrap, fluffRing, fluffTop, innerTipSplits, insetRing } from '../model/earWrap'
import { buildRegions, mirrorPoly, onLowerJaw, pointInPoly, pointInRing, ringArea, surfaceEllipse, type HeadRegions, type Region, type Side, type SeamLayer } from '../model/regions'
import type { SeamLayout } from '../model/furSeams'
import { buildMouth } from '../model/mouth'
import { type Vec3, cross, dot, normalize, sub } from '../geometry/vec'
import { mouthPieces, type FlatPiece } from './mouthPieces'
import { buildSkirt, skirtPanels } from '../model/neckSkirt'
import { HairModel, locksOf, puffOf, type HairPuff } from '../model/hair'
import { CheekFluffModel } from '../model/cheekFluff'
import { hairBaseModel, type HairBaseModel, type HairLocks } from '../model/hairLocks'
import {
  groupQuantity,
  lockCutList,
  rootNap,
  lockOutline,
  rootPlaneSurface,
  spikeHalfOutline,
  stiffenerOutline,
  teardropOutline,
  patternLockShapes,
  type LockPlace,
} from './lockPieces'
import { flattenMesh, type FlattenResult } from './flatten'
import { meshPolygon, type ParamSurface, type PieceMesh } from './meshPiece'
import { dartSideAt } from '../model/darts'
import { colorName } from './colorNames'
import { textWidth } from '../printout/fontMetrics'
import { RHO_HOLE, RHO_PLATE, SOCKET_SEGMENTS, eyeFrameToWorld, eyeOutlineXY } from '../model/followMe'
import { HEAD_FUR_FLOW, pileText, regionPile } from '../model/fur'

export type PieceGroup = 'fur' | 'foam' | 'template'

export interface PatternPoint {
  x: number
  y: number
}

export interface PatternNotch extends PatternPoint {
  /** Outward unit normal (away from the piece material). */
  nx: number
  ny: number
}

export interface PatternLabel extends PatternPoint {
  text: string
  size: number
}

export interface PatternPiece {
  id: string
  name: string
  group: PieceGroup
  material: string
  color: string
  colorName: string
  quantity: number
  mirrored: boolean
  seamAllowance: number
  /** Seam (stitch) line, counter-clockwise, millimetres, y up. */
  outline: [number, number][]
  /** Openings inside the piece (clockwise). */
  holes: [number, number][][]
  notches: PatternNotch[]
  labels: PatternLabel[]
  arrow: { x: number; y: number; dx: number; dy: number; length: number } | null
  /** Thin reference lines (iris, lip line, centre line), not cut. */
  guides: [number, number][][]
  anchor: [number, number]
  info: string[]
  stats: { area: number; meanStretch: number; maxStretch: number }
}

/** Angled cut for a foam seam, in degrees from square, per edge. */
export interface SeamBevel {
  min: number
  max: number
  /** An inside (concave) corner: the inside face of the foam is the larger one. */
  inside: boolean
}

export interface SeamInfo {
  group: PieceGroup
  label: string
  /** The two pieces' names. */
  a: string
  b: string
  /** The two pieces' ids (a mirror pair's other side has its piece's id). */
  ids?: [string, string]
  length: number
  bevel?: SeamBevel
}

/**
 * A pattern piece's place on the finished head (head coordinates, mm), for pictures of the
 * build: its triangles, and whether the piece is cut as a mirror pair, so a mirrored copy goes
 * on the other side too.
 */
export interface PieceShape {
  id: string
  positions: Float32Array
  indices: Uint32Array
  mirror: boolean
}

export interface PatternResult {
  pieces: PatternPiece[]
  /** Where each piece sits on the head (pieces drawn straight in 2D, like the mouth's, have none). */
  shapes?: PieceShape[]
  seams: SeamInfo[]
  warnings: string[]
  dimensions: { width: number; height: number; length: number }
  /** Foam thickness (mm) the foam pieces were made for, when there are any. */
  foamThickness?: number
  /** Moving jaw: the ids of the foam pieces on the lower jaw (by area), which is built as a part of its own. */
  jawFoam?: string[]
  /** The foam pieces with darts (only when there are any): each dart is glued closed before the pieces are joined. */
  darts?: PieceDarts[]
  millis: number
  /** Hair built from locks: each lock's label, piece, layer and direction, in sewing order (for the guide). */
  locks?: LockPlace[]
  /**
   * Nap direction of the sewn fur on the head, for the 3D preview (only with
   * options.flow). Nine numbers per triangle: u0 v0 u1 v1 u2 v2 in head
   * parameter space, then the unit 3D direction the piece's arrow points to.
   */
  flow?: Float32Array
}

/** The darts of one foam piece in the pattern. */
export interface PieceDarts {
  pieceId: string
  piece: string
  quantity: number
  /** Each dart, as labelled on the piece ("Dart 1"), with its length and how wide it opens at the edge (mm). */
  darts: { name: string; length: number; opening: number }[]
}

export interface PatternOptions {
  seamAllowance: number
  quality: 'draft' | 'normal' | 'fine'
  /** Split head pieces whose stretch exceeds this fraction into two (0 = off). */
  autoSplit?: number
  /** Also return the fur nap per head triangle (see PatternResult.flow). */
  flow?: boolean
  /** Return only the flow: skip ears, foam, templates, seams and layout. */
  flowOnly?: boolean
}

export const DEFAULT_PATTERN_OPTIONS: PatternOptions = { seamAllowance: 6.35, quality: 'normal', autoSplit: 0.12 }

// ---------------------------------------------------------------------------

interface Work {
  key: string
  baseKey: string
  group: PieceGroup
  surfaceId: string
  name: string
  material: string
  color: string
  quantity: number
  mirrored: boolean
  seamAllowance: number
  pm: PieceMesh
  flat: FlattenResult
  ringPos: Vec3[][]
  furDir: ((p: Vec3) => Vec3) | null
  /** Foam pieces with darts: which side of which dart a point of the outline lies on ('Dart 1|a|40'), or null. */
  dart?: (u: number, v: number) => string | null
  opening: (u: number, v: number) => string
  side: Side
  panelId?: string
  /** Moving jaw: the piece is on the lower jaw. */
  lowerJaw?: boolean
  /** Reference lines in the surface's parameter space, mapped onto the flat piece. */
  guidesParam?: [number, number][][]
  /** Optional text printed along each of guidesParam's lines. */
  guideNames?: string[]
  /** Short placement marks among guidesParam (a hair lock's root): labelled however short. */
  guideMarks?: boolean[]
  /** Where a mark's notch goes (the middle of a lock's root, in the surface's parameter space), or null: none on this piece. */
  guideNotches?: ([number, number] | null)[]
  extraInfo?: string[]
  /** Fur pile (mm), printed on the piece. */
  pile?: number
}

interface Ghost {
  key: string
  baseKey: string
  surfaceId: string
  group: PieceGroup
  name: string
  rings: Vec3[][]
}

/** Prefix for the pseudo-neighbour of an edge that is cut open (e.g. the lip line). */
const CUT = '\u0000cut:'
/** Pseudo-neighbour of an edge along a side of a dart ('Dart 1|a|40': name, side, length). */
const DART = '\u0000dart:'
/** Half the width of one character of a 6 pt edge label, and half its height, in mm (the PDF's Helvetica, the SVG's 2.2 mm text). */
export const DART_LABEL_HALF_CHAR = 0.55
export const DART_LABEL_HALF_HEIGHT = 1.2

/** Whether the segment a-b enters the box x0..x1, y0..y1 (Liang-Barsky clipping). */
function segmentInBox(a: readonly [number, number], b: readonly [number, number], x0: number, y0: number, x1: number, y1: number): boolean {
  let t0 = 0
  let t1 = 1
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  for (const [p, q] of [
    [-dx, a[0] - x0],
    [dx, x1 - a[0]],
    [-dy, a[1] - y0],
    [dy, y1 - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return false
    } else if (p < 0) t0 = Math.max(t0, q / p)
    else t1 = Math.min(t1, q / p)
    if (t0 > t1) return false
  }
  return true
}

/** Shared seam runs shorter than this (mm) get no letter or notches. */
const MIN_LETTERED_SEAM = 15

const QUALITY = {
  draft: { boundary: 6, interior: 12, arap: 15 },
  normal: { boundary: 4, interior: 8, arap: 25 },
  fine: { boundary: 3, interior: 6, arap: 40 },
}

function headSurface(model: HeadModel): ParamSurface {
  return { eval: (u, v) => model.evalUV(u, v), orientation: 1 }
}

/**
 * The middle of the foam wall: the head surface is the outside of the foam, so
 * this lies half the foam thickness inside it. Bent foam keeps its length along
 * the middle (the outside stretches, the inside squashes), so foam pieces are
 * flattened from here.
 */
function foamMidSurface(model: HeadModel, thickness: number): ParamSurface {
  const h = thickness / 2
  return {
    eval: (u, v) => {
      const z = model.zOfV(v)
      const p = model.point(z, u)
      const n = model.normal(z, u)
      return [p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h]
    },
    orientation: 1,
  }
}

/** Foam thickness as millimetres and the nearest sixteenth of an inch when it is one. */
export function foamThicknessText(mm: number): string {
  const sixteenths = Math.round((mm / 25.4) * 16)
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const metric = `${Number(mm.toFixed(1))} mm`
  if (!sixteenths || Math.abs((sixteenths * 25.4) / 16 - mm) > 0.25) return `${metric} (${(mm / 25.4).toFixed(2)}")`
  const whole = Math.floor(sixteenths / 16)
  const rest = sixteenths % 16
  const d = g(rest, 16) || 1
  const frac = rest ? `${rest / d}/${16 / d}` : ''
  return `${metric} (${whole ? `${whole}${frac ? ' ' + frac : ''}` : frac}")`
}

export function bevelText(b: SeamBevel): string {
  const min = Math.round(b.min)
  const max = Math.round(b.max)
  const angle = min === max ? `${max}°` : min === 0 ? `up to ${max}°` : `${min}-${max}°`
  return `bevel ${angle}${b.inside ? ' in' : ''}`
}

/** Bevels are rounded to this many degrees and left out below it. */
const BEVEL_STEP = 5

/**
 * How much a foam seam has to turn the corner by itself. Foam bends smoothly
 * over distances well beyond its thickness, but not around a tight fillet or a
 * crease. Across the seam, compare the turn of the surface over the short span
 * [-D, D] with what the curvature just beside it ([-2D, -D] and [D, 2D]) would
 * give; the excess is the corner the two edges have to make. Each edge is cut
 * at half of it.
 */
function measureBevel(model: HeadModel, thickness: number, samples: { u: number; v: number; along: Vec3 }[]): SeamBevel | undefined {
  const { creases, inside } = bevelCreases(model, thickness, samples)
  if (!creases.length) return undefined
  creases.sort((a, b) => a - b)
  const at = (q: number) => creases[Math.min(creases.length - 1, Math.floor(q * creases.length))]
  const max = toBevel(at(0.8))
  // A seam is beveled when most of it turns a real corner (10° or more), or a good part of it a sharp one.
  if (toBevel(at(0.5)) < BEVEL_STEP && max < 2 * BEVEL_STEP) return undefined
  return { min: toBevel(at(0.2)), max, inside: inside * 2 > samples.length }
}

/** A crease (radians) as the bevel of each edge: half of it, in degrees, rounded to BEVEL_STEP. */
const toBevel = (crease: number) => Math.round((crease * 90) / Math.PI / BEVEL_STEP) * BEVEL_STEP

/** The corner the seam has to make at each sample (radians), and how many samples make an inside corner. */
function bevelCreases(model: HeadModel, thickness: number, samples: { u: number; v: number; along: Vec3 }[]): { creases: number[]; inside: number } {
  const D = Math.max(8, 1.5 * thickness)
  const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))))
  const walk = (start: { z: number; theta: number }, dir: Vec3, dist: number) => {
    let param = start
    let d = dir
    const step = 3
    for (let s = 0; s < dist - 1e-6; s += step) {
      const len = Math.min(step, dist - s)
      const p = model.point(param.z, param.theta)
      const n = model.normal(param.z, param.theta)
      d = normalize(tangentProject(d, n), d)
      param = model.project([p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len], param, 6)
    }
    return { param, n: model.normal(param.z, param.theta) }
  }
  const creases: number[] = []
  let inside = 0
  for (const sm of samples) {
    const start = { z: model.zOfV(sm.v), theta: sm.u }
    const n0 = model.normal(start.z, start.theta)
    const across = normalize(cross(sm.along, n0), [0, 1, 0])
    const back: Vec3 = [-across[0], -across[1], -across[2]]
    const p1 = walk(start, across, D)
    const p2 = walk(p1.param, across, D)
    const m1 = walk(start, back, D)
    const m2 = walk(m1.param, back, D)
    const middle = angle(m1.n, p1.n)
    const beside = angle(m2.n, m1.n) + angle(p1.n, p2.n)
    creases.push(Math.max(0, middle - beside))
    // Normals that turn toward each other across the seam make an inside corner.
    if (dot(sub(p1.n, m1.n), across) < 0) inside++
  }
  return { creases, inside }
}

/**
 * Foam seams whose edges must be cut at a very steep bevel (the foam check): each glued seam of the
 * foam layout (not the moving jaw's cut, which is not glued), sampled about every 15 mm as the
 * pattern samples its seams, with the bevel the pattern would print ("bevel up to N°").
 */
export function steepBevels(model: HeadModel, thickness: number, layout: SeamLayout, limit = FOAM_STEEP_BEVEL): SteepBevel[] {
  const out: SteepBevel[] = []
  for (const seam of layout.seams) {
    if (seam.hidden || seam.kind === 'fixed' || seam.pts.length < 2) continue
    const pts = seam.closed ? [...seam.pts, seam.pts[0]] : seam.pts
    const pos = pts.map(([u, v]) => model.point(model.zOfV(v), u))
    const seg = pos.slice(1).map((p, i) => Math.hypot(p[0] - pos[i][0], p[1] - pos[i][1], p[2] - pos[i][2]))
    const L = seg.reduce((a, b) => a + b, 0)
    if (L < 10) continue
    const count = Math.max(3, Math.round(L / 15))
    const samples: { u: number; v: number; along: Vec3 }[] = []
    let acc = 0
    let next = 0
    seg.forEach((l, i) => {
      while (next < count && acc + l >= (L * (next + 0.5)) / count) {
        const f = l > 0 ? ((L * (next + 0.5)) / count - acc) / l : 0
        const [u0, v0] = pts[i]
        const [u1, v1] = pts[i + 1]
        samples.push({ u: u0 + (u1 - u0) * f, v: v0 + (v1 - v0) * f, along: normalize(sub(pos[i + 1], pos[i]), [0, 0, 1]) })
        next++
      }
      acc += l
    })
    const bevel = measureBevel(model, thickness, samples)
    if (!bevel || bevel.max < limit) continue
    const { creases } = bevelCreases(model, thickness, samples)
    const worst = creases.indexOf(Math.max(...creases))
    const at = samples[Math.max(0, worst)]
    out.push({ id: seam.id, name: seam.name, max: bevel.max, at: [at.u, at.v], pair: seam.mirror })
  }
  return out
}

function tangentProject(d: Vec3, n: Vec3): Vec3 {
  const k = dot(d, n)
  return [d[0] - n[0] * k, d[1] - n[1] * k, d[2] - n[2] * k]
}

function minDistToRing(u: number, v: number, ring: Ring): number {
  let best = Infinity
  for (const [a, b] of ring) {
    const d = Math.hypot(a - u, b - v)
    if (d < best) best = d
  }
  return best
}

/** 2D direction field from a 3D field, averaged over the flattened triangles. */
function averageDirection2D(work: Work): [number, number] | null {
  if (!work.furDir) return null
  const { positions, triangles } = work.pm.mesh
  const uv = work.flat.uv
  let sx = 0
  let sy = 0
  for (const [i, j, k] of triangles) {
    const P0 = positions[i]
    const E1 = sub(positions[j], P0)
    const E2 = sub(positions[k], P0)
    const n = normalize(cross(E1, E2))
    const c: Vec3 = [
      (P0[0] + positions[j][0] + positions[k][0]) / 3,
      (P0[1] + positions[j][1] + positions[k][1]) / 3,
      (P0[2] + positions[j][2] + positions[k][2]) / 3,
    ]
    const d = tangentProject(work.furDir(c), n)
    // Solve d = a E1 + b E2 (least squares)
    const g11 = dot(E1, E1)
    const g12 = dot(E1, E2)
    const g22 = dot(E2, E2)
    const r1 = dot(d, E1)
    const r2 = dot(d, E2)
    const det = g11 * g22 - g12 * g12
    if (Math.abs(det) < 1e-12) continue
    const a = (r1 * g22 - r2 * g12) / det
    const b = (g11 * r2 - g12 * r1) / det
    const area = Math.sqrt(det) / 2
    const dx = a * (uv[2 * j] - uv[2 * i]) + b * (uv[2 * k] - uv[2 * i])
    const dy = a * (uv[2 * j + 1] - uv[2 * i + 1]) + b * (uv[2 * k + 1] - uv[2 * i + 1])
    const l = Math.hypot(dx, dy)
    if (l < 1e-9) continue
    sx += (dx / l) * area
    sy += (dy / l) * area
  }
  const l = Math.hypot(sx, sy)
  return l > 1e-9 ? [sx / l, sy / l] : null
}

function signedArea2(pts: [number, number][]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

function percentile(values: Float64Array, weights: number[], q: number): number {
  const idx = Array.from(values.keys()).sort((a, b) => values[a] - values[b])
  const total = weights.reduce((s, w) => s + w, 0)
  let acc = 0
  for (const i of idx) {
    acc += weights[i] ?? 0
    if (acc >= q * total) return values[i]
  }
  return values[idx[idx.length - 1]] ?? 0
}

/** 97th-percentile (by area) stretch of a flattened piece. */
function stretchOf(pm: PieceMesh, flat: FlattenResult): number {
  return percentile(flat.triStretch, triangleAreas(pm), 0.97)
}

function triangleAreas(pm: PieceMesh): number[] {
  const P = pm.mesh.positions
  return pm.mesh.triangles.map(([i, j, k]) => 0.5 * Math.hypot(...cross(sub(P[j], P[i]), sub(P[k], P[i]))))
}

function meshArea(pm: PieceMesh): number {
  return triangleAreas(pm).reduce((a, b) => a + b, 0)
}

/** Area-and-stretch weighted centre (parameter space) of the most stretched triangles. */
function stretchHotspot(pm: PieceMesh, flat: FlattenResult): [number, number] {
  const st = flat.triStretch
  const sorted = Array.from(st).sort((a, b) => a - b)
  const thr = sorted[Math.floor(sorted.length * 0.8)] ?? 0
  const areas = triangleAreas(pm)
  let su = 0
  let sv = 0
  let sw = 0
  pm.mesh.triangles.forEach(([i, j, k], t) => {
    if (st[t] < thr) return
    const w = areas[t] * st[t]
    su += ((pm.param[i][0] + pm.param[j][0] + pm.param[k][0]) / 3) * w
    sv += ((pm.param[i][1] + pm.param[j][1] + pm.param[k][1]) / 3) * w
    sw += w
  })
  return sw > 0 ? [su / sw, sv / sw] : paramCentroid(pm)
}

function paramCentroid(pm: PieceMesh): [number, number] {
  const areas = triangleAreas(pm)
  let su = 0
  let sv = 0
  let sw = 0
  pm.mesh.triangles.forEach(([i, j, k], t) => {
    su += ((pm.param[i][0] + pm.param[j][0] + pm.param[k][0]) / 3) * areas[t]
    sv += ((pm.param[i][1] + pm.param[j][1] + pm.param[k][1]) / 3) * areas[t]
    sw += areas[t]
  })
  return sw > 0 ? [su / sw, sv / sw] : [0, 0]
}

function polyCentroid(poly: Polygon): [number, number] {
  const r = poly[0]
  let cx = 0
  let cy = 0
  for (const [u, v] of r) {
    cx += u
    cy += v
  }
  return [cx / r.length, cy / r.length]
}

/** Split a parameter-space polygon along u = c or v = c. */
function splitPoly(poly: Polygon, axis: 'u' | 'v', c: number): Polygon[] {
  const big = 10
  const lo: MultiPolygon =
    axis === 'u'
      ? [[[[-big, -big], [c, -big], [c, big], [-big, big], [-big, -big]]]]
      : [[[[-big, -big], [big, -big], [big, c], [-big, c], [-big, -big]]]]
  const hi: MultiPolygon =
    axis === 'u'
      ? [[[[c, -big], [big, -big], [big, big], [c, big], [c, -big]]]]
      : [[[[-big, c], [big, c], [big, big], [-big, big], [-big, c]]]]
  try {
    const a = polygonClipping.intersection([poly], lo)
    const b = polygonClipping.intersection([poly], hi)
    return [...a, ...b]
  } catch {
    return []
  }
}

function mirrorMulti(g: MultiPolygon): MultiPolygon {
  return g.map((p) => mirrorPoly(p))
}

function multiArea(g: MultiPolygon): number {
  let a = 0
  for (const poly of g) {
    a += Math.abs(ringArea(poly[0]))
    for (let i = 1; i < poly.length; i++) a -= Math.abs(ringArea(poly[i]))
  }
  return a
}

/** True when two parameter-space regions cover the same area (within a tiny tolerance). */
function sameGeom(a: MultiPolygon, b: MultiPolygon): boolean {
  try {
    const x = polygonClipping.xor(a, b)
    return multiArea(x) < 1e-6 + 1e-4 * Math.max(multiArea(a), multiArea(b))
  } catch {
    return false
  }
}

/** Map a point in a piece's parameter space onto its flattened mesh (barycentric). */
function paramToFlat(w: { pm: PieceMesh; flat: FlattenResult }, u: number, v: number): [number, number] | null {
  const P = w.pm.param
  const uv = w.flat.uv
  let best: [number, number] | null = null
  let bestOut = Infinity
  for (const [i, j, k] of w.pm.mesh.triangles) {
    const [x1, y1] = P[i]
    const [x2, y2] = P[j]
    const [x3, y3] = P[k]
    const det = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3)
    if (Math.abs(det) < 1e-18) continue
    const a = ((y2 - y3) * (u - x3) + (x3 - x2) * (v - y3)) / det
    const b = ((y3 - y1) * (u - x3) + (x1 - x3) * (v - y3)) / det
    const c = 1 - a - b
    const out = Math.max(0, -a) + Math.max(0, -b) + Math.max(0, -c)
    if (out < bestOut) {
      bestOut = out
      best = [a * uv[2 * i] + b * uv[2 * j] + c * uv[2 * k], a * uv[2 * i + 1] + b * uv[2 * j + 1] + c * uv[2 * k + 1]]
      if (out === 0) break
    }
  }
  return bestOut < 0.05 ? best : null
}

// ---------------------------------------------------------------------------

class SegmentIndex {
  private cells = new Map<string, { key: string; a: Vec3; b: Vec3 }[]>()
  private cell: number
  constructor(cell = 6) {
    this.cell = cell
  }
  private k(x: number, y: number, z: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)},${Math.floor(z / this.cell)}`
  }
  add(key: string, a: Vec3, b: Vec3) {
    const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
    const id = this.k(m[0], m[1], m[2])
    let list = this.cells.get(id)
    if (!list) this.cells.set(id, (list = []))
    list.push({ key, a, b })
  }
  /** Closest other-piece segment to point p. */
  nearest(p: Vec3, exclude: string, maxDist: number): string | null {
    const cx = Math.floor(p[0] / this.cell)
    const cy = Math.floor(p[1] / this.cell)
    const cz = Math.floor(p[2] / this.cell)
    let best: string | null = null
    let bestD = maxDist
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = this.cells.get(`${cx + dx},${cy + dy},${cz + dz}`)
          if (!list) continue
          for (const s of list) {
            if (s.key === exclude) continue
            const d = pointSegDist(p, s.a, s.b)
            if (d < bestD) {
              bestD = d
              best = s.key
            }
          }
        }
    return best
  }
}

function pointSegDist(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a)
  const ap = sub(p, a)
  const l2 = dot(ab, ab)
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, dot(ap, ab) / l2)) : 0
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t)
}

/** Stretch of a piece flattened at draft quality: quick, for choosing where to split one. */
function quickStretch(surface: ParamSurface, poly: Polygon): number | null {
  const draftQ = QUALITY.draft
  try {
    const pm = meshPolygon(surface, poly, { boundary: draftQ.boundary, interior: draftQ.interior })
    if (pm.mesh.triangles.length < 4 || !pm.rings.length) return null
    const flat = flattenMesh(pm.mesh, pm.rings[0], draftQ.arap)
    return stretchOf(pm, flat)
  } catch {
    return null
  }
}

/**
 * A straight cut the pattern makes across a piece that is too curved to lie flat: the line
 * `axis` = `at` (head parameter space) across the piece `poly`.
 */
export interface AutoCut {
  axis: 'u' | 'v'
  at: number
  poly: Polygon
}

type SplitPart = { poly: Polygon; res: NonNullable<ReturnType<Flattener>>; tags: string[] }

/**
 * Flattens a piece and, when it would need more stretch than `limit` (0: never split) to lie flat,
 * cuts it along a straight line in u or v through its worst spot or its middle, whichever flattens
 * best, and flattens the parts the same way (at most two cuts deep). Each cut made is added to `cuts`.
 */
function flattenWithSplits(flatten: Flattener, surface: ParamSurface, poly: Polygon, limit: number, cuts: AutoCut[], depth = 0): SplitPart[] {
  const res = flatten(surface, poly)
  if (!res) return []
  const st = stretchOf(res.pm, res.flat)
  const area = meshArea(res.pm)
  if (!limit || st <= limit || depth >= 2 || area < 1500) return [{ poly, res, tags: [] }]
  // Hot spot: where the stretch is worst, in parameter space.
  const [hu, hv] = stretchHotspot(res.pm, res.flat)
  const [cu, cv] = paramCentroid(res.pm)
  let best: { parts: Polygon[]; score: number; axis: 'u' | 'v'; at: number } | null = null
  for (const axis of ['u', 'v'] as const) {
    for (const c of axis === 'u' ? [hu, cu] : [hv, cv]) {
      const parts = splitPoly(poly, axis, c)
      if (parts.length < 2) continue
      const areas = parts.map((q) => Math.abs(ringArea(q[0])))
      const total = areas.reduce((a, b) => a + b, 0)
      if (Math.min(...areas) < 0.15 * total) continue
      let score = 0
      for (const q of parts) {
        const st2 = quickStretch(surface, q)
        if (st2 === null) {
          score = Infinity
          break
        }
        score = Math.max(score, st2)
      }
      if (!best || score < best.score) best = { parts, score, axis, at: c }
    }
  }
  if (!best || best.score > st * 0.75) return [{ poly, res, tags: [] }]
  const ordered = best.parts
    .map((q) => ({ q, c: polyCentroid(q) }))
    .sort((a, b) => (best!.axis === 'u' ? Math.abs(a.c[0]) - Math.abs(b.c[0]) : a.c[1] - b.c[1]))
  const names = best.axis === 'u' ? ['upper', 'lower', 'lowest'] : ['front', 'back', 'rear']
  const out: SplitPart[] = []
  ordered.forEach(({ q }, i) => {
    for (const sub of flattenWithSplits(flatten, surface, q, limit, cuts, depth + 1)) out.push({ ...sub, tags: [names[i] ?? `${i + 1}`, ...sub.tags] })
  })
  cuts.push({ axis: best.axis, at: best.at, poly })
  return out
}

/** A right-hand region that is the mirror image of a left-hand one (or the other way round): cut as a mirrored pair. */
function mirrorTwinOf(list: Region[], r: Region): Region | undefined {
  const want = r.side === 'L' ? 'R' : 'L'
  const mirrored = mirrorMulti(r.geom)
  return list.find(
    (q) =>
      q.side === want &&
      q.panelId === r.panelId &&
      (q.marking?.id ?? '') === (r.marking?.id ?? '') &&
      (q.fill?.id ?? '') === (r.fill?.id ?? '') &&
      q.color === r.color &&
      sameGeom(mirrored, q.geom),
  )
}

// ---------------------------------------------------------------------------

export function buildPattern(design: Design, options: PatternOptions = DEFAULT_PATTERN_OPTIONS): PatternResult {
  const t0 = performance.now()
  const q = QUALITY[options.quality]
  const model = designHead(design)
  const regions = buildRegions(model, design)
  // The ear pieces' base edge follows the head's curve where it is sewn on. The right ear is
  // built in the left ear's frame (from its own shape when it has one) and mirrored.
  const ear = new EarModel(earParamsFor(design, 'left')).fitTo(model)
  const ownRightEar = earsDiffer(design)
  const earR = ownRightEar ? new EarModel(earParamsFor(design, 'right')).fitTo(model) : ear
  const warnings: string[] = []
  const hs = headSurface(model)

  const headOpening = makeHeadOpeningClassifier(regions, design.skirt.enabled)
  const works: Work[] = []
  const ghosts: Ghost[] = []
  const lockPlaces: LockPlace[] = []

  const flatten = (
    surface: ParamSurface,
    poly: Polygon,
  ): { pm: PieceMesh; flat: FlattenResult; ringPos: Vec3[][] } | null => {
    try {
      const pm = meshPolygon(surface, poly, { boundary: q.boundary, interior: q.interior })
      if (pm.mesh.triangles.length < 4 || !pm.rings.length) return null
      const flat = flattenMesh(pm.mesh, pm.rings[0], q.arap)
      const ringPos = pm.rings.map((r) => r.map((i) => pm.mesh.positions[i]))
      return { pm, flat, ringPos }
    } catch (e) {
      warnings.push(`Could not flatten a piece: ${(e as Error).message}`)
      return null
    }
  }

  // ---- automatic splitting of pieces that would need too much stretch
  const autoSplit = options.autoSplit ?? 0
  const autoCuts: AutoCut[] = []

  // ---- left/right pairing: a right-hand region that is the mirror image of a
  // left-hand one is cut as a mirrored pair; anything else gets its own piece.
  const mirrorTwin = mirrorTwinOf

  const foamT = design.params.foamThickness
  const dartTest = (regionId: string) => {
    const cuts = regions.dartCuts.filter((c) => c.regionId === regionId)
    return cuts.length ? (u: number, v: number) => dartSideAt(cuts, u, v) : undefined
  }
  const addHeadRegions = (list: Region[], group: PieceGroup) => {
    const surface = group === 'foam' ? foamMidSurface(model, foamT) : hs
    list.forEach((r, ri) => {
      const twin = r.side === 'C' ? undefined : mirrorTwin(list, r)
      if (r.side === 'R' && twin) return // cut as the mirror of the left piece
      const paired = r.side === 'L' && !!twin
      const sideName = r.side === 'C' || paired ? '' : r.side === 'L' ? ' (left)' : ' (right)'
      r.geom.forEach((poly, idx) => {
        const pieces = flattenWithSplits(flatten, surface, poly, autoSplit, autoCuts)
        pieces.forEach((pc, k) => {
          const res = pc.res
          const markingKey = (r.marking ? `-${r.marking.id}` : '') + (r.fill ? `-${r.fill.id}` : '')
          const suffix = r.geom.length > 1 ? ` (${idx + 1})` : ''
          const splitKey = pc.tags.length ? `.${k}` : ''
          const splitName = pc.tags.length ? ` · ${pc.tags.join(' ')}` : ''
          const key = `${group}:${r.panelId}-${r.side}${markingKey}@${ri}#${idx}${splitKey}`
          const baseKey = paired || r.side === 'C' ? `${group}:${r.panelId}${markingKey}@${ri}#${idx}${splitKey}` : key
          const w: Work = {
            key,
            baseKey,
            group,
            surfaceId: 'head',
            name: (group === 'foam' ? r.panelName : r.name) + suffix + splitName + sideName,
            material: group === 'foam' ? `Foam ${foamThicknessText(foamT)}` : 'Fur',
            color: group === 'foam' ? '#e8d36a' : r.color,
            quantity: paired ? 2 : 1,
            mirrored: paired,
            seamAllowance: group === 'fur' ? options.seamAllowance : 0,
            ...res,
            furDir: group === 'fur' ? () => HEAD_FUR_FLOW : null,
            pile: group === 'fur' ? regionPile(design, r) : undefined,
            extraInfo: group === 'foam' ? ['Trace on the outside face of the foam'] : undefined,
            opening: headOpening,
            side: r.side,
            panelId: r.panelId,
            // foam: by area, as the fur's regions are, so every piece between the jaw cuts goes with the jaw
            lowerJaw: group === 'fur' ? !!r.lowerJaw : onLowerJaw(regions.jaw, r.geom),
            dart: group === 'foam' ? dartTest(r.id) : undefined,
          }
          works.push(w)
          if (paired) {
            ghosts.push({
              key: `${key}~mirror`,
              baseKey,
              surfaceId: 'head',
              group,
              name: w.name,
              rings: res.ringPos.map((ring) => ring.map((p) => [-p[0], p[1], p[2]] as Vec3)),
            })
          }
        })
      })
    })
  }

  addHeadRegions(regions.fur, 'fur')
  const flow = options.flow || options.flowOnly ? headFlow(works) : undefined
  if (options.flowOnly) {
    return { pieces: [], seams: [], warnings, dimensions: model.dimensions(), millis: performance.now() - t0, flow }
  }
  if (design.features.baseType === 'foam') addHeadRegions(regions.foam, 'foam')
  const splitCount = autoCuts.length
  if (splitCount) warnings.push(`${splitCount} high-stretch piece${splitCount > 1 ? 's were' : ' was'} split into smaller pieces to lie flat.`)

  // ---------------- ears
  const earInnerL: ParamSurface = { eval: (u, v) => ear.inner(u, v), orientation: 1 }
  const earOuterL: ParamSurface = { eval: (u, v) => ear.outer(u, v), orientation: -1 }
  const earInnerR: ParamSurface = { eval: (u, v) => earR.inner(u, v), orientation: 1 }
  const earOuterR: ParamSurface = { eval: (u, v) => earR.outer(u, v), orientation: -1 }
  const mirrorSurface = (sf: ParamSurface): ParamSurface => ({
    eval: (u, v) => {
      const p = sf.eval(-u, v)
      return [-p[0], p[1], p[2]]
    },
    orientation: sf.orientation,
  })
  const rect = (s0: number, s1: number): Polygon => [
    [
      [-1, s0],
      [1, s0],
      [1, s1],
      [-1, s1],
      [-1, s0],
    ],
  ]
  const tipL = earTipFor(design, 'left')
  const tipR = earTipFor(design, 'right')
  const earSides: { side: 'left' | 'right' | 'both'; tip: Marking | undefined }[] =
    tipL === tipR && !ownRightEar ? [{ side: 'both', tip: tipL }] : [{ side: 'left', tip: tipL }, { side: 'right', tip: tipR }]
  for (const es of earSides) {
    const right = es.side === 'right'
    const earInner = right ? mirrorSurface(earInnerR) : earInnerL
    const earOuter = right ? mirrorSurface(earOuterR) : earOuterL
    const tip = es.tip
    const { start: tipStart, inner: innerTips } = earTipZone(tip)
    const backPile = design.earFur.back ?? design.fur.pile
    const innerPile = design.earFur.inner ?? design.fur.pile
    const tipPile = tip?.pile ?? backPile
    const earPieces: {
      surface: ParamSurface
      id: string
      name: string
      color: string
      poly: Polygon
      pile?: number
      /** A patch laid on the front rather than sewn edge to edge: the inner ear or the ear fluff. */
      patch?: 'earPatch' | 'earFluff'
      guides?: { line: [number, number][]; name: string }[]
      info?: string[]
    }[] = []
    // The front's zones in this ear's own (w, s) frame; a right ear's pieces are cut from the
    // mirrored surface, where u = −w.
    const wrap = earWrap(earParamsFor(design, right ? 'right' : 'left'))
    const toU = (ring: [number, number][]): [number, number][] => (right ? ring.map(([w, s]) => [-w, s]) : ring)
    const ccw = (ring: [number, number][]): [number, number][] => (right ? toU(ring).reverse() : ring)
    const fluff = design.earFluff
    const fluffOutline = fluff.enabled ? fluffRing(wrap, fluff, 0) : null
    const fluffLine = fluffOutline && { line: toU(fluffOutline.slice(1)), name: 'Ear fluff line' }
    const fluffInfo = fluffOutline ? ['Sew the Ear fluff onto this piece along the ear fluff line'] : []
    if (wrap.wrapped) {
      // The front is cut from the back fur, with the inner ear line drawn on it; the smaller inner ear
      // is glued or zigzagged inside that line. Above a tip marking's start the front takes the tip
      // colour (the border there is tip fur), and with Inner too so does the inner ear.
      const hasTip = !!tip && tipStart < 0.98
      const inset = insetRing(wrap, 0, 1)
      const innerLine = inset ? [{ line: toU(inset.slice(1)), name: 'Inner ear line' }] : []
      const frontInfo = inset ? ['Shave the fur inside the inner ear line, glue or zigzag the Inner ear inside it and pull this fur over its edge'] : []
      const innerInfo = [
        'Cut on the line (no seam allowance): glue or zigzag it inside the inner ear line on the Ear front, and glue its base down along the front’s base seam line',
        ...fluffInfo,
      ]
      if (hasTip) {
        earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, tipStart), pile: backPile })
        earPieces.push({ surface: earOuter, id: 'earOuterTip', name: `Ear back · ${tip.name}`, color: tip.color, poly: rect(tipStart, 1), pile: tipPile })
        earPieces.push({ surface: earInner, id: 'earFront', name: 'Ear front', color: design.colors.earOuter, poly: rect(0, tipStart), pile: backPile, guides: innerLine, info: frontInfo })
        earPieces.push({ surface: earInner, id: 'earFrontTip', name: `Ear front · ${tip.name}`, color: tip.color, poly: rect(tipStart, 1), pile: tipPile, guides: innerLine, info: frontInfo })
      } else {
        earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, 1), pile: backPile })
        earPieces.push({ surface: earInner, id: 'earFront', name: 'Ear front', color: design.colors.earOuter, poly: rect(0, 1), pile: backPile, guides: innerLine, info: frontInfo })
      }
      const splitInner = hasTip && innerTips && innerTipSplits(wrap, tipStart)
      const lower = insetRing(wrap, 0, splitInner ? tipStart : 1)
      const upper = splitInner ? insetRing(wrap, tipStart, 1) : null
      const guides = fluffLine ? [fluffLine] : []
      if (lower) earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: [ccw(lower)], pile: innerPile, patch: 'earPatch', guides, info: innerInfo })
      // The inner ear's tip part is the top of the inner ear: its lower edge butts the Inner ear and never
      // reaches the base seam. It gets the ear fluff line only where the tuft reaches up into it.
      const fluffOnTip = !!fluffOutline && fluffTop(wrap, fluff) > tipStart
      const tipInfo = [
        'Cut on the line (no seam allowance): glue or zigzag it inside the inner ear line on the Ear front, its lower edge butted against the Inner ear',
        ...(fluffOnTip ? fluffInfo : []),
      ]
      if (upper && tip)
        earPieces.push({ surface: earInner, id: 'earInnerTip', name: `Inner ear · ${tip.name}`, color: tip.color, poly: [ccw(upper)], pile: tipPile, patch: 'earPatch', guides: fluffOnTip ? guides : [], info: tipInfo })
    } else if (tip && tipStart < 0.98) {
      earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, tipStart), pile: backPile })
      earPieces.push({ surface: earOuter, id: 'earOuterTip', name: `Ear back · ${tip.name}`, color: tip.color, poly: rect(tipStart, 1), pile: tipPile })
      if (innerTips) {
        earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, tipStart), pile: innerPile })
        earPieces.push({ surface: earInner, id: 'earInnerTip', name: `Inner ear · ${tip.name}`, color: tip.color, poly: rect(tipStart, 1), pile: tipPile })
      } else {
        earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, 1), pile: innerPile })
      }
    } else {
      earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, 1), pile: backPile })
      earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, 1), pile: innerPile })
    }
    if (!wrap.wrapped && fluffLine)
      for (const ep of earPieces) if (ep.surface === earInner) Object.assign(ep, { guides: [fluffLine], info: fluffInfo })
    if (fluffOutline)
      earPieces.push({ surface: earInner, id: 'earFluff', name: 'Ear fluff', color: fluff.color, poly: [ccw(fluffOutline)], pile: fluff.pile, patch: 'earFluff' })
    const both = es.side === 'both'
    const sideKey = both ? '' : right ? 'R' : 'L'
    for (const ep of earPieces) {
      const res = flatten(ep.surface, ep.poly)
      if (!res) continue
      // Patches lie on the front: their own surface, so their edges are not matched to the front's as
      // seams. The inner ear is cut on the line and glued or zigzagged on; the fluff is sewn on.
      const edge = ep.patch === 'earPatch' ? 'Glue or zigzag inside the inner ear line' : ep.patch === 'earFluff' ? 'Sew to the inner ear · ear fluff line' : null
      works.push({
        key: `fur:${ep.id}${sideKey}`,
        baseKey: `fur:${ep.id}${sideKey}`,
        group: 'fur',
        surfaceId: `${ep.patch ?? 'ear'}${sideKey}`,
        name: ep.name + (both ? '' : right ? ' (right)' : ' (left)'),
        material: 'Fur',
        color: ep.color,
        quantity: both ? 2 : 1,
        mirrored: both,
        seamAllowance: ep.patch === 'earPatch' ? 0 : options.seamAllowance,
        ...res,
        furDir: () => [0, 1, 0],
        pile: ep.pile ?? design.fur.pile,
        opening: edge === null ? (_u, v) => (v < 0.02 ? 'Ear base · sew to head' : '') : () => edge,
        side: right ? 'R' : 'L',
        ...(ep.guides?.length ? { guidesParam: ep.guides.map((g) => g.line), guideNames: ep.guides.map((g) => g.name) } : {}),
        ...(ep.info?.length ? { extraInfo: ep.info } : {}),
      })
    }
  }

  // ---------------- neck skirt
  if (design.skirt.enabled) {
    const surface = buildSkirt(model, design.skirt)
    if (!surface) warnings.push('The fur neck could not be built: the head has no neck opening.')
    else {
      const skirtSurface: ParamSurface = { eval: surface.eval, orientation: -1 }
      const color = design.skirt.color ?? design.colors.base
      for (const panel of skirtPanels(design.skirt)) {
        const res = flatten(skirtSurface, [panel.ring])
        if (!res) continue
        const paired = panel.side === 'L'
        const key = `fur:skirt-${panel.id}`
        const top = panel.tier === 'lower' ? 'the upper neck' : 'the neck opening of the head'
        works.push({
          key,
          baseKey: key,
          group: 'fur',
          surfaceId: 'skirt',
          name: panel.name,
          material: 'Fur',
          color: panel.throat && design.skirt.throat ? design.skirt.throat : color,
          quantity: paired ? 2 : 1,
          mirrored: paired,
          seamAllowance: options.seamAllowance,
          ...res,
          furDir: () => [0, -1, 0],
          pile: design.fur.pile,
          opening: (_u, v) => (v < 0.02 ? 'Sew to the head' : v > 0.98 ? 'Hem' : ''),
          side: paired ? 'L' : 'C',
          extraInfo: [`Fur neck: the top edge is sewn to ${top}`],
        })
        if (paired)
          ghosts.push({
            key: `${key}~mirror`,
            baseKey: key,
            surfaceId: 'skirt',
            group: 'fur',
            name: panel.name,
            rings: res.ringPos.map((ring) => ring.map((p) => [-p[0], p[1], p[2]] as Vec3)),
          })
      }
    }
  }

  // ---------------- hair puff
  const puff = puffOf(design.hair)
  const lockHair = locksOf(design.hair)
  if (puff) works.push(...hairWorks(model, design, puff, options, flatten, ghosts, works, warnings))
  else if (lockHair) works.push(...lockWorks(model, design, lockHair, options, flatten, ghosts, works, warnings, lockPlaces))
  // ---------------- cheek fluff
  if (design.cheekFluff.enabled) works.push(...cheekFluffWorks(model, design, options, flatten, ghosts, works, warnings))

  // ---------------- templates
  const followMe = design.features.eyeStyle === 'followMe'
  if (followMe) works.push(...followMeTemplate(model, design, flatten))
  const eyeRes = followMe ? null : flatten(hs, [regions.eyes.L])
  if (eyeRes) {
    const e = model.eye
    const ir = design.params.irisSize * Math.min(e.a, e.b)
    const circle = (r: number) => {
      const ring = surfaceEllipse(model, e.param, e.e1, e.e2, e.center, r, r, undefined, 48)
      return ring.map(([u, v]) => [u, v] as [number, number])
    }
    const style = design.features.eyeStyle
    const eyeInfo =
      style === 'flat'
        ? ['Flat eye: cut from rigid sheet, it stays flat', 'The base is flat around the opening, so it sits flush', 'Paint iris and pupil to the guide lines']
        : ['Domed eye: shape over a dome or use a cabochon', 'Paint iris and pupil to the guide lines']
    if (design.features.heterochromia) {
      eyeInfo.push(`Left iris ${colorName(design.colors.iris)}, right iris ${colorName(design.colors.irisRight)}`)
    }
    works.push({
      key: 'template:eye',
      baseKey: 'template:eye',
      group: 'template',
      surfaceId: 'eye',
      name: 'Eye opening',
      material: 'Eye mesh / buckram',
      color: design.colors.sclera,
      quantity: 2,
      mirrored: true,
      seamAllowance: 0,
      ...eyeRes,
      furDir: null,
      opening: () => '',
      side: 'L',
      guidesParam: [circle(ir), circle(ir * 0.48)],
      extraInfo: eyeInfo,
    })
  }
  const insertSides: { side: 'both' | 'left' | 'right'; surface: ParamSurface }[] = ownRightEar
    ? [
        { side: 'left', surface: earInnerL },
        { side: 'right', surface: mirrorSurface(earInnerR) },
      ]
    : [{ side: 'both', surface: earInnerL }]
  for (const is of insertSides) {
    const earInsert = flatten(is.surface, rect(0, 0.97))
    if (!earInsert) continue
    const both = is.side === 'both'
    const sideKey = both ? '' : is.side === 'right' ? 'R' : 'L'
    works.push({
      key: `template:earInsert${sideKey}`,
      baseKey: `template:earInsert${sideKey}`,
      group: 'template',
      surfaceId: `earInsert${sideKey}`,
      name: 'Ear insert' + (both ? '' : ` (${is.side})`),
      material: 'Foam / plastic canvas',
      color: '#e8d36a',
      quantity: both ? 2 : 1,
      mirrored: both,
      seamAllowance: 0,
      ...earInsert,
      furDir: null,
      opening: () => '',
      side: is.side === 'right' ? 'R' : 'L',
    })
  }

  // ---------------- seams
  const index = new Map<string, SegmentIndex>()
  const groupSurface = (g: PieceGroup, s: string) => `${g}|${s}`
  const keyInfo = new Map<string, { baseKey: string; name: string }>()
  const addRings = (g: PieceGroup, s: string, key: string, rings: Vec3[][]) => {
    const gs = groupSurface(g, s)
    let idx = index.get(gs)
    if (!idx) index.set(gs, (idx = new SegmentIndex()))
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) idx.add(key, ring[i], ring[(i + 1) % ring.length])
    }
  }
  for (const w of works) {
    addRings(w.group, w.surfaceId, w.key, w.ringPos)
    keyInfo.set(w.key, { baseKey: w.baseKey, name: w.name })
  }
  for (const g of ghosts) {
    addRings(g.group, g.surfaceId, g.key, g.rings)
    keyInfo.set(g.key, { baseKey: g.baseKey, name: g.name })
  }

  const pairLabels = new Map<string, string>()
  const groupCounters = new Map<PieceGroup, number>()
  const seams: SeamInfo[] = []
  const labelFor = (group: PieceGroup, a: string, b: string, length: number): string => {
    const ka = keyInfo.get(a)!
    const kb = keyInfo.get(b)!
    const pair = [ka.baseKey, kb.baseKey].sort().join('|')
    let l = pairLabels.get(pair)
    if (!l) {
      const n = groupCounters.get(group) ?? 0
      groupCounters.set(group, n + 1)
      l = letterCode(n)
      pairLabels.set(pair, l)
      const id = (k: string) => k.replace(/~mirror$/, '')
      seams.push({ group, label: l, a: ka.name, b: kb.name, ids: [id(a), id(b)], length })
    }
    return l
  }

  const bevels = new Map<string, SeamBevel | undefined>()
  const jawCut = design.features.movingJaw && regions.jaw ? makeJawCutter(model, regions) : null

  const pieces: PatternPiece[] = []
  const shapes: PieceShape[] = []
  const pieceDarts: PieceDarts[] = []
  const earT = ear.transform(model)
  const earRT = earR.transform(model)
  for (const w of works) {
    shapes.push(pieceShape(w, earT, earRT))
    const idx = index.get(groupSurface(w.group, w.surfaceId))!
    const uv = w.flat.uv
    const P2 = (i: number): [number, number] => [uv[2 * i], uv[2 * i + 1]]
    const notches: PatternNotch[] = []
    const labels: PatternLabel[] = []
    const dartRuns: { name: string; L: number; ends: [number, number][] }[] = []
    const dartLabels: { text: string; at: { x: number; y: number; nx: number; ny: number }[] }[] = []

    const rings2D: [number, number][][] = []
    const outerParam = w.pm.rings[0].map((i) => w.pm.param[i] as [number, number])
    w.pm.rings.forEach((ring, ri) => {
      let pts = ring.map(P2)
      let ringV = ring.slice()
      const area = signedArea2(pts)
      const wantCCW = ri === 0
      if ((area > 0) !== wantCCW) {
        pts = pts.reverse()
        ringV = ringV.reverse()
      }
      rings2D.push(pts)
      const pos3 = ringV.map((i) => w.pm.mesh.positions[i])
      const m = ringV.length
      // neighbour per edge
      const nb: (string | null)[] = []
      for (let e = 0; e < m; e++) {
        const a = pos3[e]
        const b = pos3[(e + 1) % m]
        const cut =
          jawCut && w.surfaceId === 'head'
            ? jawCut(w.group, !!w.lowerJaw, w.pm.param[ringV[e]], w.pm.param[ringV[(e + 1) % m]], outerParam)
            : null
        if (cut) {
          // A pseudo-neighbour keeps each cut edge kind in its own run.
          nb.push(CUT + cut)
          continue
        }
        if (w.dart) {
          const pa = w.pm.param[ringV[e]]
          const pb = w.pm.param[ringV[(e + 1) % m]]
          const side = w.dart((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2)
          if (side) {
            nb.push(DART + side)
            continue
          }
        }
        const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
        nb.push(idx.nearest(mid, w.key, 0.9))
      }
      const elen = (e: number) => {
        const a = pos3[e]
        const b = pos3[(e + 1) % m]
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      }
      // smooth: absorb tiny runs into the previous one
      const runs = splitRuns(nb, elen)
      for (const run of runs) {
        const L = run.edges.reduce((s, e) => s + elen(e), 0)
        if (L < 3) continue
        // canonical direction: start at the front-most end
        const startV = run.edges[0]
        const endV = (run.edges[run.edges.length - 1] + 1) % m
        const ps = pos3[startV]
        const pe = pos3[endV]
        const forward = canonicalForward(ps, pe)
        const at = (s: number) => {
          // point + outward normal at arc length s from the canonical start
          const edges = forward ? run.edges : run.edges.slice().reverse()
          let acc = 0
          for (const e of edges) {
            const l = elen(e)
            if (acc + l >= s || e === edges[edges.length - 1]) {
              const t = l > 0 ? Math.min(1, Math.max(0, (s - acc) / l)) : 0
              const ta = forward ? t : 1 - t
              const a = pts[e]
              const b = pts[(e + 1) % m]
              const x = a[0] + (b[0] - a[0]) * ta
              const y = a[1] + (b[1] - a[1]) * ta
              const dx = b[0] - a[0]
              const dy = b[1] - a[1]
              const dl = Math.hypot(dx, dy) || 1
              return { x, y, nx: dy / dl, ny: -dx / dl }
            }
            acc += l
          }
          return { x: pts[0][0], y: pts[0][1], nx: 0, ny: 1 }
        }
        const mid = at(L / 2)
        if (run.neighbor?.startsWith(DART)) {
          // One side of a dart, glued to the other side: marks at the same fractions of both sides' length match up.
          // Both sides go by the dart's own length, so their labels and marks match.
          const [name, , len] = run.neighbor.slice(DART.length).split('|')
          const dartLen = Number(len)
          for (const f of dartLen < 40 ? [0.5] : [1 / 3, 2 / 3]) {
            const pt = at(L * f)
            notches.push({ x: pt.x, y: pt.y, nx: pt.nx, ny: pt.ny })
          }
          // placed once the piece's turn on the page is known (below): at the side's middle, or a little either way
          dartLabels.push({ text: dartLen > 12 ? `${name}: glue closed` : name, at: [0.5, 0.35, 0.65].map((f) => at(L * f)) })
          const e0 = at(0)
          const e1 = at(L)
          dartRuns.push({ name, L, ends: [[e0.x, e0.y], [e1.x, e1.y]] })
          continue
        }
        if (run.neighbor?.startsWith(CUT)) {
          if (L > 25) labels.push({ x: mid.x - mid.nx * 7, y: mid.y - mid.ny * 7, text: run.neighbor.slice(CUT.length), size: 6 })
        } else if (run.neighbor && L < MIN_LETTERED_SEAM) {
          // A corner where three pieces meet: too short to be worth a letter.
        } else if (run.neighbor) {
          const label = labelFor(w.group, w.key, run.neighbor, L)
          const fr = L < 70 ? [0.5] : L < 170 ? [1 / 3, 2 / 3] : [0.25, 0.5, 0.75]
          for (const f of fr) {
            const pt = at(L * f)
            notches.push({ x: pt.x, y: pt.y, nx: pt.nx, ny: pt.ny })
          }
          const off = L < 70 ? at(L * 0.5) : at(L * (fr.length === 2 ? 0.5 : 0.375))
          labels.push({ x: off.x - off.nx * 7, y: off.y - off.ny * 7, text: label, size: 9 })
          if (w.group === 'foam' && w.surfaceId === 'head') {
            const seamKey = `${w.group}|${label}`
            if (!bevels.has(seamKey)) {
              // Sample the seam about every 15 mm, away from its ends.
              const count = Math.max(3, Math.round(L / 15))
              const samples: { u: number; v: number; along: Vec3 }[] = []
              let acc = 0
              let next = 0
              for (const e of run.edges) {
                const l = elen(e)
                const target = (L * (next + 0.5)) / count
                if (acc + l >= target && next < count) {
                  const [u, v] = w.pm.param[ringV[e]]
                  samples.push({ u, v, along: normalize(sub(pos3[(e + 1) % m], pos3[e]), [0, 0, 1]) })
                  next++
                }
                acc += l
              }
              const bevel = measureBevel(model, foamT, samples)
              bevels.set(seamKey, bevel)
              const info = seams.find((sm) => sm.group === w.group && sm.label === label)
              if (info && bevel) info.bevel = bevel
            }
            const bevel = bevels.get(seamKey)
            if (bevel) labels.push({ x: off.x - off.nx * 12.5, y: off.y - off.ny * 12.5, text: bevelText(bevel), size: 6 })
          }
        } else {
          // opening / free edge
          const mi = run.edges[Math.floor(run.edges.length / 2)]
          const pa = w.pm.param[ringV[mi]]
          const text = w.opening(pa[0], pa[1])
          if (text && L > 25) labels.push({ x: mid.x - mid.nx * 7, y: mid.y - mid.ny * 7, text, size: 6 })
        }
      }
    })

    // ---- fur direction + page orientation
    const dir = averageDirection2D(w)
    let angle = 0
    if (dir) {
      // rotate so that dir -> (0, -1)
      angle = Math.atan2(-1, 0) - Math.atan2(dir[1], dir[0])
    } else {
      angle = minBoxAngle(rings2D[0])
    }
    const ca = Math.cos(angle)
    const sa = Math.sin(angle)
    const rot = (x: number, y: number): [number, number] => [x * ca - y * sa, x * sa + y * ca]
    const outline = rings2D[0].map(([x, y]) => rot(x, y))
    const holes = rings2D.slice(1).map((r) => r.map(([x, y]) => rot(x, y)))
    let minX = Infinity
    let minY = Infinity
    for (const [x, y] of outline) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
    }
    const tr = (p: [number, number]): [number, number] => [p[0] - minX, p[1] - minY]
    const outlineT = outline.map(tr)
    const holesT = holes.map((h) => h.map(tr))
    const notchesT = notches.map((n) => {
      const [x, y] = tr(rot(n.x, n.y))
      const [nx, ny] = rot(n.nx, n.ny)
      return { x, y, nx, ny }
    })
    const labelsT = labels.map((l) => {
      const [x, y] = tr(rot(l.x, l.y))
      return { ...l, x, y }
    })
    // A dart's label is printed level on the page, so it stands off its side by the text's own reach along the side's
    // normal as the piece lies on the page (at least the 7 mm of the other edge labels), at the first place along the
    // side where its box lies inside the piece and off every edge: a side running up the page no longer crosses its
    // label or its mark. Where nothing fits (a narrow piece), it sits 7 mm off the side's middle like the other labels.
    const boxClear = (x: number, y: number, hw: number) =>
      pointInRing(x, y, outlineT) &&
      !holesT.some((h) => pointInRing(x, y, h)) &&
      [outlineT, ...holesT].every((r) => r.every((a, i) => !segmentInBox(a, r[(i + 1) % r.length], x - hw, y - DART_LABEL_HALF_HEIGHT, x + hw, y + DART_LABEL_HALF_HEIGHT)))
    for (const d of dartLabels) {
      const hw = d.text.length * DART_LABEL_HALF_CHAR
      const place = (p: { x: number; y: number; nx: number; ny: number }, off: number) => tr(rot(p.x - p.nx * off, p.y - p.ny * off))
      let pos: [number, number] | null = null
      for (const p of d.at) {
        const [rnx, rny] = rot(p.nx, p.ny)
        const q = place(p, Math.max(7, 3.5 + Math.abs(rnx) * hw + Math.abs(rny) * DART_LABEL_HALF_HEIGHT))
        if (boxClear(q[0], q[1], hw)) {
          pos = q
          break
        }
      }
      pos ??= place(d.at[0], 7)
      labelsT.push({ x: pos[0], y: pos[1], text: d.text, size: 6 })
    }
    const guidesT: [number, number][][] = []
    ;(w.guidesParam ?? []).forEach((g, gi) => {
      // A line that leaves the piece is broken there, not joined across the gap.
      const runs: [number, number][][] = [[]]
      for (const [u, v] of g) {
        const f = paramToFlat(w, u, v)
        if (f) runs[runs.length - 1].push(tr(rot(f[0], f[1])))
        else if (runs[runs.length - 1].length) runs.push([])
      }
      const lines = runs.filter((r) => r.length > 1)
      guidesT.push(...lines)
      const name = w.guideNames?.[gi]
      const longest = lines.reduce<[number, number][] | null>((a, r) => (!a || polylineLength(r) > polylineLength(a) ? r : a), null)
      const mark = !!w.guideMarks?.[gi]
      // a notch across the mark where the middle of the lock's root goes, when that is on this piece; the label beside it
      const at = mark ? w.guideNotches?.[gi] : null
      const nf = at ? paramToFlat(w, at[0], at[1]) : null
      let notch: [number, number] | null = null
      if (nf && lines.length) {
        const c = tr(rot(nf[0], nf[1]))
        let best = { d: Infinity, dx: 1, dy: 0, p: c }
        for (const r of lines)
          for (let i = 1; i < r.length; i++) {
            const [x0, y0] = r[i - 1]
            const dx = r[i][0] - x0
            const dy = r[i][1] - y0
            const l2 = dx * dx + dy * dy || 1
            const f = Math.max(0, Math.min(1, ((c[0] - x0) * dx + (c[1] - y0) * dy) / l2))
            const p: [number, number] = [x0 + dx * f, y0 + dy * f]
            const d = Math.hypot(p[0] - c[0], p[1] - c[1])
            if (d < best.d) best = { d, dx, dy, p }
          }
        const len = Math.hypot(best.dx, best.dy) || 1
        const nx = -best.dy / len
        const ny = best.dx / len
        notch = best.p
        guidesT.push([
          [notch[0] - nx * MARK_NOTCH, notch[1] - ny * MARK_NOTCH],
          [notch[0] + nx * MARK_NOTCH, notch[1] + ny * MARK_NOTCH],
        ])
      }
      if (name && longest && (mark || polylineLength(longest) > 40)) {
        const [x, y] = notch ?? (mark ? polylineAt(longest, 0.5) : longest[Math.floor(longest.length / 2)])
        labelsT.push({ x, y: y - (mark ? MARK_NOTCH + 2.5 : 3), text: name, size: 6 })
      }
    })
    const triAreas = w.pm.mesh.triangles.map(([i, j, k]) => {
      const P = w.pm.mesh.positions
      return 0.5 * Math.hypot(...cross(sub(P[j], P[i]), sub(P[k], P[i])))
    })
    const area = triAreas.reduce((s, a) => s + a, 0)
    const maxStretch = percentile(w.flat.triStretch, triAreas, 0.97)
    const cut = w.mirrored ? `Cut ${w.quantity} (mirror pair)` : `Cut ${w.quantity}`
    // Foam is cut from whatever colour it comes in, so only its thickness matters.
    const info = [cut, w.group === 'foam' ? w.material : `${w.material}: ${colorName(w.color)}${w.pile !== undefined ? ` · ${pileText(w.pile)}` : ''}`]
    if (w.seamAllowance > 0) info.push(`Seam allowance ${formatMm(w.seamAllowance)} included`)
    // hair lock pieces are cut flat (soft fur that drapes on the head): no stretch to report
    const fits = w.surfaceId !== 'hairLocks'
    if (fits && maxStretch > 0.08) info.push(`Fit: stretch up to ${Math.round(maxStretch * 100)}%`)
    if (w.extraInfo) info.push(...w.extraInfo)
    // a piece with lock root marks keeps its name and notes clear of them (the pole of the outline when that is clear)
    const pole = polylabel([outlineT, ...holesT], 0.5)
    const anchor = w.guideMarks?.some(Boolean) ? clearNotesSpot(w.name, info, outlineT, holesT, guidesT, labelsT, [pole[0], pole[1]]) : pole
    let arrow: PatternPiece['arrow'] = null
    if (dir) {
      const xs = outlineT.map((p) => p[0])
      const ys = outlineT.map((p) => p[1])
      const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
      const length = Math.max(18, Math.min(70, span * 0.45))
      arrow = { x: anchor[0], y: anchor[1] - 8, dx: 0, dy: -1, length }
    }
    if (dartRuns.length) pieceDarts.push({ pieceId: w.key, piece: w.name, quantity: w.quantity, darts: dartSizes(dartRuns) })

    pieces.push({
      id: w.key,
      name: w.name,
      group: w.group,
      material: w.material,
      color: w.color,
      colorName: w.group === 'foam' ? '' : colorName(w.color),
      quantity: w.quantity,
      mirrored: w.mirrored,
      seamAllowance: w.seamAllowance,
      outline: outlineT,
      holes: holesT,
      notches: notchesT,
      labels: labelsT,
      arrow,
      guides: guidesT,
      anchor: [anchor[0], anchor[1]],
      info,
      stats: { area, meanStretch: w.flat.meanDistortion, maxStretch },
    })
    if (fits && maxStretch > 0.15) {
      const advice = w.surfaceId === 'skirt' ? 'use the upper & lower neck layout, shorten it or use a stretchy fur' : 'consider adding a dart or a marking seam'
      warnings.push(`${w.name} (${w.group}) needs up to ${Math.round(maxStretch * 100)}% stretch to fit; ${advice}.`)
    }
  }

  // ---------------- mouth lining, tongue and teeth (drawn directly in 2D)
  if (design.features.movingJaw || design.features.teeth !== 'none') {
    try {
      const mouth = buildMouth(model, regions)
      for (const fp of mouthPieces(mouth, design, options.seamAllowance)) pieces.push(flatToPiece(fp))
    } catch (e) {
      warnings.push(`Could not build the mouth pieces: ${(e as Error).message}`)
    }
  }

  return {
    pieces,
    seams,
    warnings,
    dimensions: model.dimensions(),
    foamThickness: pieces.some((p) => p.group === 'foam') ? foamT : undefined,
    jawFoam: jawCut ? works.filter((w) => w.group === 'foam' && w.lowerJaw).map((w) => w.key) : undefined,
    ...(pieceDarts.length ? { darts: pieceDarts } : {}),
    millis: performance.now() - t0,
    flow,
    shapes,
    ...(lockPlaces.length ? { locks: lockPlaces } : {}),
  }
}

/**
 * Length and opening of each dart of a flattened piece, from the runs along its two sides: the sides meet at the
 * tip, and the opening is the distance between their other ends, at the edge.
 */
function dartSizes(runs: { name: string; L: number; ends: [number, number][] }[]): { name: string; length: number; opening: number }[] {
  const out: { name: string; length: number; opening: number }[] = []
  for (const name of [...new Set(runs.map((r) => r.name))]) {
    const sides = runs.filter((r) => r.name === name).sort((a, b) => b.L - a.L)
    const length = Math.round(sides[0].L)
    if (sides.length < 2) {
      out.push({ name, length, opening: 0 })
      continue
    }
    const [a, b] = sides
    const d = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1])
    let best = { tip: Infinity, opening: 0 }
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const tip = d(a.ends[i], b.ends[j])
        if (tip < best.tip) best = { tip, opening: d(a.ends[1 - i], b.ends[1 - j]) }
      }
    out.push({ name, length, opening: Math.round(best.opening * 10) / 10 })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
}

/** A piece's triangles on the head. Ear pieces are made in the ear's own frame: place them. */
function pieceShape(w: Work, earT: (p: Vec3) => Vec3, earRT: (p: Vec3) => Vec3): PieceShape {
  const P = w.pm.mesh.positions
  const ear = w.surfaceId.startsWith('ear')
  // Right-ear pieces are mirrored right-ear surfaces: place them with the right ear's own frame.
  const right = w.surfaceId.endsWith('R') && ear
  const place = (p: Vec3): Vec3 => {
    if (!ear) return p
    if (!right) return earT(p)
    const q = earRT([-p[0], p[1], p[2]])
    return [-q[0], q[1], q[2]]
  }
  const positions = new Float32Array(P.length * 3)
  P.forEach((p, i) => positions.set(place(p), i * 3))
  const indices = new Uint32Array(w.pm.mesh.triangles.length * 3)
  w.pm.mesh.triangles.forEach((t, i) => indices.set(t, i * 3))
  return { id: w.key, positions, indices, mirror: w.mirrored }
}

/**
 * Where the nap of each sewn head piece points on the 3D head. A piece of fur
 * has one nap direction (its arrow); the flattening maps that arrow back onto
 * every triangle, so neighbouring pieces can disagree at the seams just as
 * they will on the real costume.
 */
function headFlow(works: Work[]): Float32Array {
  const out: number[] = []
  for (const w of works) {
    if (w.group !== 'fur' || w.surfaceId !== 'head') continue
    const dir = averageDirection2D(w)
    if (!dir) continue
    const { positions, triangles } = w.pm.mesh
    const uv = w.flat.uv
    const param = w.pm.param
    for (const [i, j, k] of triangles) {
      // 3D edges E = [P1-P0, P2-P0], flat edges F = [f1-f0, f2-f0]; t = E F^-1 dir
      const f1x = uv[2 * j] - uv[2 * i]
      const f1y = uv[2 * j + 1] - uv[2 * i + 1]
      const f2x = uv[2 * k] - uv[2 * i]
      const f2y = uv[2 * k + 1] - uv[2 * i + 1]
      const det = f1x * f2y - f2x * f1y
      if (Math.abs(det) < 1e-12) continue
      const a = (f2y * dir[0] - f2x * dir[1]) / det
      const b = (-f1y * dir[0] + f1x * dir[1]) / det
      const E1 = sub(positions[j], positions[i])
      const E2 = sub(positions[k], positions[i])
      const t: Vec3 = [a * E1[0] + b * E2[0], a * E1[1] + b * E2[1], a * E1[2] + b * E2[2]]
      const l = Math.hypot(t[0], t[1], t[2])
      if (l < 1e-9) continue
      const [p0, p1, p2] = [param[i], param[j], param[k]]
      out.push(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], t[0] / l, t[1] / l, t[2] / l)
      // The mirror twin is cut from the flipped piece: same arrow, mirrored on the head.
      if (w.mirrored) out.push(-p0[0], p0[1], -p1[0], p1[1], -p2[0], p2[1], -t[0] / l, t[1] / l, t[2] / l)
    }
  }
  return new Float32Array(out)
}

/** Edges that are cut open for a moving jaw: the lip line and the foam hinge line. */
function makeJawCutter(
  model: HeadModel,
  regions: HeadRegions,
): (group: PieceGroup, jaw: boolean, a: [number, number], b: [number, number], outline: [number, number][]) => string | null {
  const lip = regions.lip
  const tMo = regions.seamKey.thetaMouth
  const vC = model.vOfZ(model.zMouthCorner)
  const tol = 3e-4
  const onLip = (u: number, v: number) => {
    const au = Math.abs(u)
    for (let i = 1; i < lip.length; i++) {
      const [x0, y0] = lip[i - 1]
      const [x1, y1] = lip[i]
      const dx = x1 - x0
      const dy = y1 - y0
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((au - x0) * dx + (v - y0) * dy) / l2)) : 0
      if (Math.hypot(au - (x0 + t * dx), v - (y0 + t * dy)) < tol) return true
    }
    return false
  }
  const onHinge = (u: number, v: number) => Math.abs(v - vC) < tol && Math.abs(u) >= tMo - tol
  // Which lip an edge is: the piece lies below it (on the jaw) or above it. The fur pieces
  // run on past the mouth corner, so the piece as a whole can be mostly off the jaw.
  const jawSide = (a: [number, number], b: [number, number], outline: [number, number][], fallback: boolean) => {
    const mu = (a[0] + b[0]) / 2
    const mv = (a[1] + b[1]) / 2
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (!regions.jaw || l < 1e-9) return fallback
    for (const s of [1, -1]) {
      const d = (0.004 * s) / l
      const u = mu - (b[1] - a[1]) * d
      const v = mv + (b[0] - a[0]) * d
      if (pointInRing(u, v, outline)) return pointInPoly(u, v, u >= 0 ? regions.jaw.L : regions.jaw.R)
    }
    return fallback
  }
  return (group, jaw, a, b, outline) => {
    const mu = (a[0] + b[0]) / 2
    const mv = (a[1] + b[1]) / 2
    if (onLip(a[0], a[1]) && onLip(b[0], b[1]) && onLip(mu, mv)) return jawSide(a, b, outline, jaw) ? 'Lower lip edge' : 'Upper lip edge'
    if (group === 'foam' && onHinge(a[0], a[1]) && onHinge(b[0], b[1])) return jaw ? 'Jaw back · hinge' : 'Jaw opening'
    return null
  }
}

function flatToPiece(fp: FlatPiece): PatternPiece {
  let outline = fp.outline.slice()
  if (signedArea2(outline) < 0) outline = outline.reverse()
  let minX = Infinity
  let minY = Infinity
  for (const [x, y] of outline) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
  }
  const tr = (x: number, y: number): [number, number] => [x - minX, y - minY]
  const outlineT = outline.map(([x, y]) => tr(x, y))
  const anchor = polylabel([outlineT], 0.5)
  const area = Math.abs(signedArea2(outlineT)) / 2
  let arrow: PatternPiece['arrow'] = null
  if (fp.group === 'fur') {
    const ys = outlineT.map((p) => p[1])
    const xs = outlineT.map((p) => p[0])
    const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    arrow = { x: anchor[0], y: anchor[1] - 8, dx: 0, dy: -1, length: Math.max(14, Math.min(50, span * 0.4)) }
  }
  const cut = fp.mirrored ? `Cut ${fp.quantity} (mirror pair)` : `Cut ${fp.quantity}`
  const info = [cut, `${fp.material}: ${colorName(fp.color)}`]
  if (fp.seamAllowance > 0) info.push(`Seam allowance ${formatMm(fp.seamAllowance)} included`)
  info.push(...fp.info)
  return {
    id: fp.key,
    name: fp.name,
    group: fp.group,
    material: fp.material,
    color: fp.color,
    colorName: colorName(fp.color),
    quantity: fp.quantity,
    mirrored: fp.mirrored,
    seamAllowance: fp.seamAllowance,
    outline: outlineT,
    holes: [],
    notches: fp.notches.map((n) => ({ ...n, x: n.x - minX, y: n.y - minY })),
    labels: fp.labels.map((l) => ({ ...l, x: l.x - minX, y: l.y - minY })),
    arrow,
    guides: fp.guides.map((g) => g.map(([x, y]) => tr(x, y))),
    anchor: [anchor[0], anchor[1]],
    info,
    stats: { area, meanStretch: 0, maxStretch: 0 },
  }
}

function formatMm(mm: number): string {
  const inch = mm / 25.4
  const frac = Math.round(inch * 16)
  const g = gcd(frac, 16)
  return `${mm.toFixed(1)} mm (${frac / g}/${16 / g}")`
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : Math.max(1, a)
}

export function letterCode(i: number): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  if (i < A.length) return A[i]
  return A[Math.floor(i / A.length) - 1] + A[i % A.length]
}

function canonicalForward(a: Vec3, b: Vec3): boolean {
  if (Math.abs(a[2] - b[2]) > 1) return a[2] > b[2]
  if (Math.abs(a[1] - b[1]) > 1) return a[1] > b[1]
  return a[0] >= b[0]
}

interface Run {
  neighbor: string | null
  edges: number[]
}

function splitRuns(nb: (string | null)[], elen: (e: number) => number): Run[] {
  const m = nb.length
  if (!m) return []
  // Absorb isolated short disagreements (junction noise).
  const fixed = nb.slice()
  for (let pass = 0; pass < 2; pass++) {
    const runs = rawRuns(fixed)
    if (runs.length <= 1) break
    for (let r = 0; r < runs.length; r++) {
      const L = runs[r].edges.reduce((s, e) => s + elen(e), 0)
      if (L < 4) {
        const prev = runs[(r - 1 + runs.length) % runs.length]
        for (const e of runs[r].edges) fixed[e] = prev.neighbor
      }
    }
  }
  return rawRuns(fixed)
}

function rawRuns(nb: (string | null)[]): Run[] {
  const m = nb.length
  // find a start where the neighbour changes so wrap-around runs stay whole
  let start = 0
  for (let i = 0; i < m; i++) {
    if (nb[i] !== nb[(i - 1 + m) % m]) {
      start = i
      break
    }
  }
  const runs: Run[] = []
  for (let k = 0; k < m; k++) {
    const e = (start + k) % m
    const last = runs[runs.length - 1]
    if (last && last.neighbor === nb[e]) last.edges.push(e)
    else runs.push({ neighbor: nb[e], edges: [e] })
  }
  return runs
}

function minBoxAngle(ring: [number, number][]): number {
  let best = 0
  let bestA = Infinity
  for (let deg = 0; deg < 180; deg += 3) {
    const a = (deg * Math.PI) / 180
    const c = Math.cos(a)
    const s = Math.sin(a)
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const [x, y] of ring) {
      const rx = x * c - y * s
      const ry = x * s + y * c
      minX = Math.min(minX, rx)
      maxX = Math.max(maxX, rx)
      minY = Math.min(minY, ry)
      maxY = Math.max(maxY, ry)
    }
    const area = (maxX - minX) * (maxY - minY)
    if (area < bestA) {
      bestA = area
      best = a
    }
  }
  return best
}

function makeHeadOpeningClassifier(regions: HeadRegions, skirt = false): (u: number, v: number) => string {
  const candidates: { name: string; ring: Ring }[] = [
    { name: 'Eye opening', ring: regions.eyes.L },
    { name: 'Eye opening', ring: regions.eyes.R },
  ]
  for (const p of regions.nose) candidates.push({ name: 'Nose · glue to nose', ring: p[0] })
  for (const p of regions.neck) candidates.push({ name: skirt ? 'Neck opening · sew fur neck here' : 'Neck opening · hem', ring: p[0] })
  return (u, v) => {
    let best = ''
    let bestD = 0.05
    for (const c of candidates) {
      const d = minDistToRing(u, v, c.ring)
      if (d < bestD) {
        bestD = d
        best = c.name
      }
    }
    return best
  }
}

/**
 * Follow-me eye artwork: the flat eye that is glued over the back of the printed socket, drawn
 * true size in the eye's plane. The dashed line is the part that shows through the socket.
 */
function followMeTemplate(
  model: HeadModel,
  design: Design,
  flatten: (surface: ParamSurface, poly: Polygon) => { pm: PieceMesh; flat: FlattenResult; ringPos: Vec3[][] } | null,
): Work[] {
  const e = model.eye
  const plane: ParamSurface = { eval: (u, v) => eyeFrameToWorld(model, u, v, 0), orientation: 1 }
  const ring = (rho: number, n = SOCKET_SEGMENTS): [number, number][] => {
    const pts: [number, number][] = []
    for (let i = 0; i <= n; i++) pts.push(eyeOutlineXY(model, (2 * Math.PI * (i % n)) / n, rho))
    return pts
  }
  const circle = (r: number, n = 72): [number, number][] =>
    Array.from({ length: n + 1 }, (_, i) => [r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)] as [number, number])
  const res = flatten(plane, [ring(RHO_PLATE)])
  if (!res) return []
  const ir = design.params.irisSize * Math.min(e.a, e.b)
  const info = [
    'Follow-me eye: print or paint this artwork, glue it onto 1 mm plastic sheet and cut to the outline',
    `Glue it over the back of the eye socket (3D print page); it sits ${formatMm(design.params.followMeDepth)} behind the opening`,
    'Guides: the part that shows through the socket, then iris and pupil',
  ]
  if (design.features.heterochromia) {
    info.push(`Left iris ${colorName(design.colors.iris)}, right iris ${colorName(design.colors.irisRight)}`)
  }
  return [
    {
      key: 'template:eye',
      baseKey: 'template:eye',
      group: 'template',
      surfaceId: 'eye',
      name: 'Follow-me eye',
      material: 'Eye artwork on plastic sheet',
      color: design.colors.sclera,
      quantity: 2,
      mirrored: true,
      seamAllowance: 0,
      ...res,
      furDir: null,
      opening: () => '',
      side: 'L',
      guidesParam: [ring(RHO_HOLE), circle(ir), circle(ir * 0.48)],
      extraInfo: info,
    },
  ]
}

// ---------------------------------------------------------------------------
// Fur seam check

/** Stretch (97th percentile) a fur piece can take before it needs another seam. */
export const STRETCH_SNUG = 0.08
export const STRETCH_LIMIT = 0.15
/** Pieces narrower than this (widest inscribed circle, mm) are hard to sew. */
export const NARROW_PIECE = 14

/**
 * The foam's limits. Foam is glued edge to edge with no seam allowance to ease in fullness, so a flat
 * piece forced over a dome ripples along its glued edges sooner than fur puckers: it takes less.
 * Too curved = the pattern's own split limit at its default setting, so a red foam piece is one the
 * pattern cuts by itself (dashed) unless you add a dart or a seam.
 */
export const FOAM_STRETCH_SNUG = 0.06
export const FOAM_STRETCH_LIMIT = 0.12
/** Foam pieces narrower than this (mm) are hard to cut cleanly and to glue along both edges. */
export const FOAM_NARROW_PIECE = 20
/** A foam seam whose edges need this bevel or more (degrees, each edge) is flagged as very steep. */
export const FOAM_STEEP_BEVEL = 40

/** The check's limits for the pieces of one layer. */
export function checkLimits(layer: SeamLayer): { snug: number; limit: number; narrow: number } {
  return layer === 'foam'
    ? { snug: FOAM_STRETCH_SNUG, limit: FOAM_STRETCH_LIMIT, narrow: FOAM_NARROW_PIECE }
    : { snug: STRETCH_SNUG, limit: STRETCH_LIMIT, narrow: NARROW_PIECE }
}

/**
 * A checked piece's stretch in whole percent, as the Check list and the worst-spot card show it. A piece over the limit
 * never reads as the limit itself (12.3% over a 12% limit shows 13%), so the number always agrees with the key's bands.
 */
export function stretchPct(piece: { stretch: number; status: PieceStatus }, layer: SeamLayer): number {
  const n = Math.round(piece.stretch * 100)
  return piece.status === 'stretch' ? Math.max(n, Math.round(checkLimits(layer).limit * 100) + 1) : n
}

/** A foam seam whose edges must be cut at a very steep bevel (foam check). */
export interface SteepBevel {
  /** The seam's id in the foam layout. */
  id: string
  name: string
  /** Bevel of each edge in degrees, as the pattern prints it ("bevel up to N°"). */
  max: number
  /** Where it is steepest, in head parameter space (the stored side of a mirrored seam). */
  at: [number, number]
  /** A mirrored seam: the same on the other side. */
  pair: boolean
}

export type PieceStatus = 'ok' | 'snug' | 'stretch' | 'narrow' | 'failed'

export interface PieceCheck {
  /** `${region.id}#${polygon index}`, as in PieceTint. */
  key: string
  name: string
  side: Side
  color: string
  /** Also cut as the mirror image for the other side. */
  pair: boolean
  area: number
  stretch: number
  /** Width of the widest circle that fits in the flat piece (mm). */
  width: number
  status: PieceStatus
  /** Where the stretch is worst, in head parameter space. */
  hotspot: [number, number]
}

/**
 * Where the pattern cuts a fur piece by itself because it is too curved to lie flat (Pattern ›
 * Split pieces that stretch): the same cuts the pattern makes, as lines on the head.
 */
export interface AutoSplitCut {
  /** The piece it cuts, as `PieceCheck.key`. */
  key: string
  name: string
  /** The cut lines in head parameter space, with their mirror images when the piece is cut as a pair. */
  lines: [number, number][][]
}

/** A piece whose draft stretch is under this share of the split limit is not flattened again to look for cuts. */
export const SPLIT_SCREEN = 0.6

/** The stretches of the line `axis` = `at` that lie inside the cut piece, as polylines (head parameter space). */
export function autoCutLines(cut: AutoCut, step = 0.01): [number, number][][] {
  const across = cut.axis === 'u' ? 0 : 1
  const along = 1 - across
  const hits: number[] = []
  for (const ring of cut.poly)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const da = a[across] - cut.at
      const db = b[across] - cut.at
      if (da < 0 !== db < 0) hits.push(a[along] + ((b[along] - a[along]) * da) / (da - db))
    }
  hits.sort((x, y) => x - y)
  const out: [number, number][][] = []
  for (let k = 0; k + 1 < hits.length; k += 2) {
    const [s0, s1] = [hits[k], hits[k + 1]]
    const n = Math.max(2, Math.ceil((s1 - s0) / step) + 1)
    const line: [number, number][] = []
    for (let j = 0; j < n; j++) {
      const s = s0 + ((s1 - s0) * j) / (n - 1)
      line.push(cut.axis === 'u' ? [cut.at, s] : [s, cut.at])
    }
    out.push(line)
  }
  return out
}

export interface FurCheck {
  pieces: PieceCheck[]
  /** The pattern's own cuts across pieces that are too curved (none when splitting is off). */
  cuts: AutoSplitCut[]
  dangling: string[]
  layoutFailed: boolean
  millis: number
  /** The pieces checked: the fur's or the foam base's. */
  layer: SeamLayer
  /** Foam: the seams that need a very steep bevel. */
  bevels?: SteepBevel[]
}

/** The pattern settings the cut search follows: Pattern › Quality and Split pieces that stretch. */
export interface CutSettings {
  autoSplit?: number
  quality: PatternOptions['quality']
}

/**
 * Quick check of every fur piece as laid out by the seams: how much it would
 * have to stretch to lie on the head, and whether it is too narrow to sew.
 * Uses draft flattening and no automatic splitting. With `split`, also the cuts
 * the pattern makes by itself (all at once; see `checkFurStaged` for the check in two steps).
 */
export function checkFurPieces(design: Design, split?: CutSettings): FurCheck {
  const t0 = performance.now()
  const { check, search } = checkFurStaged(design, split)
  const cuts: AutoSplitCut[] = []
  for (const step of search) {
    const cut = step()
    if (cut) cuts.push(cut)
  }
  return { ...check, cuts, millis: performance.now() - t0 }
}

/** One piece's cut search: flattens it the way the pattern does; null when the pattern leaves it whole. */
export type CutStep = () => AutoSplitCut | null

/**
 * Mesh and flatten a piece for the fur check, at draft quality. Where a piece is very narrow the
 * coarse outline can cross itself, and whether it does can hang on the last digits of the maths
 * (the browser's differ from node's), so such a piece is tried again at normal quality before it
 * counts as failed.
 */
export function checkMesh(surface: ParamSurface, poly: Polygon): { pm: PieceMesh; flat: FlattenResult } {
  let error: unknown = new Error('empty')
  for (const q of [QUALITY.draft, QUALITY.normal]) {
    try {
      const pm = meshPolygon(surface, poly, { boundary: q.boundary, interior: q.interior })
      if (pm.mesh.triangles.length < 4 || !pm.rings.length) continue
      return { pm, flat: flattenMesh(pm.mesh, pm.rings[0], q.arap) }
    } catch (e) {
      error = e
    }
  }
  throw error
}

/**
 * The seam check in two steps: `check` has the stretch and width of every piece (as quick as the
 * check without cuts; `check.cuts` is empty), and `search` finds the cuts the pattern makes by
 * itself, one step per piece that may need one (each flattens a piece at the pattern's quality).
 * `cache` keeps each piece's cuts, so a piece an edit did not change is not flattened again.
 */
export function checkFurStaged(
  design: Design,
  split?: CutSettings,
  cache?: CutCache,
  layer: SeamLayer = 'fur',
): { check: FurCheck; search: CutStep[] } {
  const t0 = performance.now()
  const model = designHead(design)
  const regions = buildRegions(model, design)
  const hs = headSurface(model)
  // Foam pieces are measured on the middle of the foam wall, where the pattern flattens them.
  const surface = layer === 'foam' ? foamMidSurface(model, design.params.foamThickness) : hs
  const lim = checkLimits(layer)
  const pieces: PieceCheck[] = []
  const list = layer === 'foam' ? regions.foam : regions.fur
  for (const r of list) {
    let pair = false
    if (r.side === 'R') {
      const twin = list.find(
        (o) =>
          o.side === 'L' &&
          o.panelId === r.panelId &&
          (o.marking?.id ?? '') === (r.marking?.id ?? '') &&
          (o.fill?.id ?? '') === (r.fill?.id ?? '') &&
          o.color === r.color &&
          o.geom.length === r.geom.length,
      )
      if (twin) continue
    } else if (r.side === 'L') {
      pair = list.some((o) => o.side === 'R' && o.panelId === r.panelId && (o.fill?.id ?? '') === (r.fill?.id ?? '') && o.color === r.color)
    }
    r.geom.forEach((poly, i) => {
      const key = `${r.id}#${i}`
      const base = { key, name: r.name + (r.geom.length > 1 ? ` (${i + 1})` : ''), side: r.side, color: r.color, pair }
      try {
        const { pm, flat } = checkMesh(surface, poly)
        const stretch = stretchOf(pm, flat)
        const ring = pm.rings[0].map((vi) => [flat.uv[2 * vi], flat.uv[2 * vi + 1]] as [number, number])
        const holes = pm.rings.slice(1).map((h) => h.map((vi) => [flat.uv[2 * vi], flat.uv[2 * vi + 1]] as [number, number]))
        const width = 2 * (polylabel([ring, ...holes], 0.5) as unknown as { distance: number }).distance
        const status: PieceStatus = stretch > lim.limit ? 'stretch' : width < lim.narrow ? 'narrow' : stretch > lim.snug ? 'snug' : 'ok'
        pieces.push({ ...base, area: meshArea(pm), stretch, width, status, hotspot: stretchHotspot(pm, flat) })
      } catch {
        pieces.push({ ...base, area: 0, stretch: 0, width: 0, status: 'failed', hotspot: polyCentroid(poly) })
      }
    })
  }
  const cached = cache && split ? { cache, scope: cutScope(design, split), tag: layer } : undefined
  if (layer === 'foam') {
    const bevels = steepBevels(model, design.params.foamThickness, regions.foamSeams)
    const check: FurCheck = { pieces, cuts: [], dangling: regions.foamDangling, layoutFailed: regions.foamLayoutFailed, millis: performance.now() - t0, layer, bevels }
    return { check, search: cutSearch(regions.foam, surface, pieces, split, cached) }
  }
  const check: FurCheck = { pieces, cuts: [], dangling: regions.danglingSeams, layoutFailed: regions.furLayoutFailed, millis: performance.now() - t0, layer }
  return { check, search: cutSearch(regions.fur, hs, pieces, split, cached) }
}

/** What a piece's cuts depend on besides its outline: the head's shape, the quality and the split limit. */
function cutScope(design: Design, split: CutSettings): string {
  return JSON.stringify([design.params, design.features, split.quality, split.autoSplit ?? 0])
}

/**
 * The cut lines found per piece outline, for one head shape and one setting (a new shape or setting
 * starts afresh), so that a piece an edit did not change is not flattened again. Keeps the
 * latest `size` outlines.
 */
export class CutCache {
  hits = 0
  misses = 0
  private scope = ''
  private lines = new Map<string, [number, number][][] | null>()
  private readonly size: number
  constructor(size = 200) {
    this.size = size
  }

  /** The cut lines of `poly` (null: not cut), from the cache or else from `find`; `tag` keeps the layers apart. */
  get(scope: string, poly: Polygon, find: () => [number, number][][] | null, tag = ''): [number, number][][] | null {
    if (scope !== this.scope) {
      this.scope = scope
      this.lines.clear()
    }
    const k = tag + JSON.stringify(poly)
    if (this.lines.has(k)) {
      this.hits++
      return this.lines.get(k)!
    }
    this.misses++
    const found = find()
    this.lines.set(k, found)
    if (this.lines.size > this.size) this.lines.delete(this.lines.keys().next().value!)
    return found
  }
}

/**
 * Runs a cut search one piece at a time, waiting for `pause()` before each piece so that other
 * work can run in between, and gives up (null) as soon as `stale()` says a newer check came in.
 */
export async function runCutSearch(search: CutStep[], pause: () => Promise<void>, stale: () => boolean): Promise<AutoSplitCut[] | null> {
  const out: AutoSplitCut[] = []
  for (const step of search) {
    await pause()
    if (stale()) return null
    const cut = step()
    if (cut) out.push(cut)
  }
  return stale() ? null : out
}

/**
 * The search for the cuts the pattern makes across fur pieces that are too curved, found the way the
 * pattern finds them (same quality, same limit), for the pieces whose draft stretch comes near the
 * limit: one step per piece, in the order of the pieces.
 */
function cutSearch(
  list: Region[],
  hs: ParamSurface,
  checked: PieceCheck[],
  split: CutSettings | undefined,
  cached?: { cache: CutCache; scope: string; tag: string },
): CutStep[] {
  const limit = split?.autoSplit ?? 0
  if (!split || !(limit > 0)) return []
  const q = QUALITY[split.quality]
  const flatten: Flattener = (surface, poly) => {
    try {
      const pm = meshPolygon(surface, poly, { boundary: q.boundary, interior: q.interior })
      if (pm.mesh.triangles.length < 4 || !pm.rings.length) return null
      return { pm, flat: flattenMesh(pm.mesh, pm.rings[0], q.arap), ringPos: [] }
    } catch {
      return null
    }
  }
  const draft = new Map(checked.map((c) => [c.key, c]))
  const steps: CutStep[] = []
  for (const r of list) {
    // a piece the draft check could not flatten is looked at too: the pattern's quality may manage it
    const near = r.geom.flatMap((poly, i) => {
      const c = draft.get(`${r.id}#${i}`)
      return c && c.status !== 'failed' && c.stretch <= limit * SPLIT_SCREEN ? [] : [{ poly, i }]
    })
    if (!near.length) continue
    // as the pattern pairs them: a mirror-image right piece is cut as the left one, mirrored
    const twin = r.side === 'C' ? undefined : mirrorTwinOf(list, r)
    if (r.side === 'R' && twin) continue
    for (const { poly, i } of near) {
      const key = `${r.id}#${i}`
      const name = r.name + (r.geom.length > 1 ? ` (${i + 1})` : '')
      const find = () => {
        const cuts: AutoCut[] = []
        flattenWithSplits(flatten, hs, poly, limit, cuts)
        return cuts.length ? cuts.flatMap((c) => autoCutLines(c)) : null
      }
      steps.push(() => {
        const found = cached ? cached.cache.get(cached.scope, poly, find, cached.tag) : find()
        if (!found) return null
        const lines = twin ? [...found, ...found.map((l) => l.map(([u, v]) => [-u, v] as [number, number]))] : [...found]
        return { key, name, lines }
      })
    }
  }
  return steps
}

function polylineLength(line: [number, number][]): number {
  let L = 0
  for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  return L
}

/** The point a share f (0..1) of the way along a polyline, by length. */
function polylineAt(line: [number, number][], f: number): [number, number] {
  let rest = polylineLength(line) * Math.min(1, Math.max(0, f))
  for (let i = 1; i < line.length; i++) {
    const seg = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
    if (seg >= rest && seg > 0) {
      const t = rest / seg
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]
    }
    rest -= seg
  }
  return line[line.length - 1]
}

/** Half the length (mm) of the notch across a hair lock's root mark on a head fur piece. */
/** Whether a segment (x0, y0, x1, y1) touches the box (Liang-Barsky clipping). */
function segHitsBox([ax, ay, bx, by]: readonly number[], x0: number, x1: number, y0: number, y1: number): boolean {
  let t0 = 0
  let t1 = 1
  const p = [ax - bx, bx - ax, ay - by, by - ay]
  const q = [ax - x0, x1 - ax, ay - y0, y1 - ay]
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false
      continue
    }
    const r = q[i] / p[i]
    if (p[i] < 0) {
      if (r > t1) return false
      t0 = Math.max(t0, r)
    } else {
      if (r < t0) return false
      t1 = Math.min(t1, r)
    }
  }
  return true
}

/** Where a piece's name and notes go so that they cover none of its guide lines (root marks) and labels and stay inside
 *  it: the pole when that is clear, else the clear spot nearest to it on a 2.5 mm grid, else the pole. */
function clearNotesSpot(name: string, info: readonly string[], outline: [number, number][], holes: [number, number][][], guides: [number, number][][], labels: readonly PatternLabel[], pole: [number, number]): [number, number] {
  const box = notesBox(name, info, [0, 0])
  const pad = 1
  const segs: number[][] = []
  for (const line of [...guides, [...outline, outline[0]], ...holes.map((h) => [...h, h[0]])])
    for (let i = 1; i < line.length; i++) segs.push([line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]])
  const marks = labels.map((l) => {
    const w = (textWidth(l.text, l.size, l.text.length <= 3 ? 'Helvetica-Bold' : 'Helvetica') * PT_MM) / 2
    return [l.x - w, l.x + w, l.y - 1.2, l.y + 1.2]
  })
  const clear = (ax: number, ay: number) => {
    const x0 = ax + box.x0 - pad
    const x1 = ax + box.x1 + pad
    const y0 = ay + box.y0 - pad
    const y1 = ay + box.y1 + pad
    if (!pointInRing(x0, y0, outline)) return false
    for (const [a0, a1, b0, b1] of marks) if (a1 > x0 && a0 < x1 && b1 > y0 && b0 < y1) return false
    // one corner inside and no edge of the piece across the box: the box is inside the piece
    return !segs.some((sg) => segHitsBox(sg, x0, x1, y0, y1))
  }
  if (clear(pole[0], pole[1])) return pole
  const xs = outline.map((p) => p[0])
  const ys = outline.map((p) => p[1])
  const spots: [number, number, number][] = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2.5)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 2.5) spots.push([x, y, Math.hypot(x - pole[0], y - pole[1])])
  spots.sort((a, b) => a[2] - b[2])
  for (const [x, y] of spots) if (clear(x, y)) return [x, y]
  return pole
}

const MARK_NOTCH = 3
const PT_MM = 25.4 / 72

/** The box (piece millimetres, y up) of a piece's name and notes as the tiled PDF draws them round the anchor: the name in
 *  9 pt bold, each note line in 6.5 pt, lines 1.25 apart, the block centred 6 mm below the anchor on the sheet. */
export function notesBox(name: string, info: readonly string[], anchor: readonly [number, number]): { x0: number; x1: number; y0: number; y1: number } {
  const lines: [string, number, 'Helvetica' | 'Helvetica-Bold'][] = [[name, 9, 'Helvetica-Bold'], ...info.map((t): [string, number, 'Helvetica'] => [t, 6.5, 'Helvetica'])]
  const total = lines.reduce((a, [, size]) => a + size * PT_MM * 1.25, 0)
  const half = Math.max(...lines.map(([t, size, font]) => textWidth(t, size, font) * PT_MM)) / 2
  return { x0: anchor[0] - half, x1: anchor[0] + half, y0: anchor[1] - 6 - total / 2 - 0.6, y1: anchor[1] - 6 + total / 2 - 1.6 }
}

type Flattener = (surface: ParamSurface, poly: Polygon) => { pm: PieceMesh; flat: FlattenResult; ringPos: Vec3[][] } | null

/**
 * The hair puff's fur pieces, flattened from its stuffed dome. A dome that would need too much
 * stretch is cut in gores like a hat crown: left and right halves (a mirror pair when the style
 * is symmetric), then front and back. The hair line is also drawn on the head fur pieces it
 * covers, as the placement line the hair is sewn along.
 */
function hairWorks(
  model: HeadModel,
  design: Design,
  puff: HairPuff,
  options: PatternOptions,
  flatten: Flattener,
  ghosts: Ghost[],
  headWorks: Work[],
  warnings: string[],
): Work[] {
  const hair = new HairModel(model, puff)
  const st = hair.style
  const info = ['Hair: sew it onto the head fur along the hair line marked on the head pieces']
  if (puff.puff >= 3) info.push(`Stuff it about ${Math.round(puff.puff)} mm high with fiberfill before closing the last of the edge`)
  return patchWorks(
    { patch: hair, symmetric: st.turn === 0, id: 'hair', name: `Hair (${st.name})`, color: puff.color ?? design.colors.base, pile: puff.pile, line: 'Hair line', info, failed: 'The hair could not be flattened into a pattern piece.' },
    options,
    flatten,
    ghosts,
    headWorks,
    warnings,
  )
}

/** A raised fur patch on the head (the hair puff, or the base patch under hair locks) cut as hairWorks describes. */
interface PatchCut {
  patch: HairModel | HairBaseModel
  symmetric: boolean
  /** Key and surface id: the pieces are keyed `fur:<id>-...`. */
  id: string
  name: string
  color: string
  pile: number
  /** The name of its placement line on the head fur pieces. */
  line: string
  info: string[]
  failed: string
}

function patchWorks(pc: PatchCut, options: PatternOptions, flatten: Flattener, ghosts: Ghost[], headWorks: Work[], warnings: string[]): Work[] {
  const hair = pc.patch
  const surface = hair.surface()
  const outline: Ring = [...hair.outlineUV, hair.outlineUV[0]]
  const whole: Polygon = [outline]
  const limit = options.autoSplit ? options.autoSplit : Infinity
  const symmetric = pc.symmetric
  const B = 10
  const box = (u0: number, u1: number, v0: number, v1: number): Polygon => [[[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]]]
  const [, vc] = hair.toParam(hair.center[0], 0)
  const halves: { tag: string; side: Side; clip: Polygon }[] = [{ tag: symmetric ? '' : 'left', side: 'L', clip: box(0, B, -B, B) }]
  if (!symmetric) halves.push({ tag: 'right', side: 'R', clip: box(-B, 0, -B, B) })
  const ends = [
    { tag: 'front', clip: box(-B, B, -B, vc) },
    { tag: 'back', clip: box(-B, B, vc, B) },
  ]
  type Cut = { tag: string; side: Side; res: NonNullable<ReturnType<Flattener>> }
  const clip = (a: Polygon, b: Polygon): Polygon[] => {
    try {
      return polygonClipping.intersection(a, b).filter((p) => Math.abs(ringArea(p[0])) > 1e-6)
    } catch {
      return []
    }
  }
  const cutsOf = (polys: Polygon[], tag: string, side: Side): Cut[] =>
    polys.flatMap((p) => {
      const res = flatten(surface, p)
      return res ? [{ tag, side, res }] : []
    })
  const tooCurved = (c: Cut) => stretchOf(c.res.pm, c.res.flat) > limit

  let cuts = cutsOf([whole], '', 'C')
  if (!cuts.length) {
    warnings.push(pc.failed)
    return []
  }
  if (tooCurved(cuts[0])) {
    let gores = halves.flatMap((h) => cutsOf(clip(whole, h.clip), h.tag, h.side))
    if (gores.some(tooCurved)) {
      const quarters = halves.flatMap((h) =>
        ends.flatMap((e) => cutsOf(clip(whole, h.clip).flatMap((p) => clip(p, e.clip)), [e.tag, h.tag].filter(Boolean).join(' '), h.side)),
      )
      if (quarters.length) gores = quarters
    }
    if (gores.length) cuts = gores
  }
  const split = cuts[0].side !== 'C'

  const color = pc.color
  // A symmetric style is cut as left gores, each a mirror pair.
  const paired = symmetric && split
  const together = split
  const info = [...pc.info]
  if (together) info.splice(1, 0, `Sew the ${pc.id === 'hair' ? 'hair' : 'base'} pieces to each other first, fur side in`)
  const out: Work[] = []
  const seen = new Map<string, number>()
  for (const c of cuts) {
    const n = (seen.get(c.tag) ?? 0) + 1
    seen.set(c.tag, n)
    const id = (c.tag || (split ? 'half' : 'whole')).replace(/ /g, '-') + (n > 1 ? `-${n}` : '')
    const key = `fur:${pc.id}-${id}`
    const name = pc.name + (c.tag ? ` · ${c.tag}` : '') + (n > 1 ? ` (${n})` : '')
    out.push({
      key,
      baseKey: key,
      group: 'fur',
      surfaceId: pc.id,
      name,
      material: 'Fur',
      color,
      quantity: paired ? 2 : 1,
      mirrored: paired,
      seamAllowance: options.seamAllowance,
      ...c.res,
      furDir: (p) => hair.combAt(p),
      pile: pc.pile,
      opening: () => `Sew to the head fur · ${pc.line.toLowerCase()}`,
      side: c.side,
      extraInfo: info,
    })
    if (paired)
      ghosts.push({
        key: `${key}~mirror`,
        baseKey: key,
        surfaceId: pc.id,
        group: 'fur',
        name,
        rings: c.res.ringPos.map((ring) => ring.map((p) => [-p[0], p[1], p[2]] as Vec3)),
      })
  }

  // The placement line on the head fur under the hair.
  const line: [number, number][] = outline.map(([u, v]) => [u, v])
  for (const w of headWorks) {
    if (w.group !== 'fur' || w.surfaceId !== 'head') continue
    if (!line.some(([u, v]) => paramToFlat(w, u, v) !== null)) continue
    const names = w.guideNames ?? []
    w.guidesParam = [...(w.guidesParam ?? []), line]
    w.guideNames = [...names, ...Array<string>(w.guidesParam.length - 1 - names.length).fill(''), pc.line]
    if (w.mirrored && !symmetric)
      w.extraInfo = [...(w.extraInfo ?? []), `The ${pc.line.toLowerCase()} is drawn for the left piece; the ${pc.id === 'hair' ? 'hair' : 'base'} is not symmetric, so mark the right piece from the 3D view`]
  }
  return out
}

/**
 * The pieces' triangles in 3D cells, to find the point of the pieces nearest a point on the head (within 6 mm): its
 * parameter (u, v) in the pieces' surface, its squared distance and its piece.
 */
class NearestOnPieces {
  private cells = new Map<string, [Work, number][]>()
  private static R = 6
  private static CELL = 12
  constructor(works: Work[]) {
    const C = NearestOnPieces.CELL
    const R = NearestOnPieces.R
    for (const w of works) {
      const pos = w.pm.mesh.positions
      w.pm.mesh.triangles.forEach((t, ti) => {
        const lo = [0, 1, 2].map((a) => Math.floor((Math.min(pos[t[0]][a], pos[t[1]][a], pos[t[2]][a]) - R) / C))
        const hi = [0, 1, 2].map((a) => Math.floor((Math.max(pos[t[0]][a], pos[t[1]][a], pos[t[2]][a]) + R) / C))
        for (let x = lo[0]; x <= hi[0]; x++)
          for (let y = lo[1]; y <= hi[1]; y++)
            for (let z = lo[2]; z <= hi[2]; z++) {
              const key = `${x},${y},${z}`
              const list = this.cells.get(key)
              if (list) list.push([w, ti])
              else this.cells.set(key, [[w, ti]])
            }
      })
    }
  }
  at(p: Vec3): { q: [number, number]; d2: number; w: Work } | null {
    const C = NearestOnPieces.CELL
    const list = this.cells.get(`${Math.floor(p[0] / C)},${Math.floor(p[1] / C)},${Math.floor(p[2] / C)}`)
    let best: { q: [number, number]; d2: number; w: Work } | null = null
    let bd = NearestOnPieces.R ** 2
    for (const [w, ti] of list ?? []) {
      const pos = w.pm.mesh.positions
      const par = w.pm.param
      const [i, j, k] = w.pm.mesh.triangles[ti]
      const a = pos[i]
      const e1 = sub(pos[j], a)
      const e2 = sub(pos[k], a)
      const d = sub(p, a)
      const d11 = dot(e1, e1)
      const d12 = dot(e1, e2)
      const d22 = dot(e2, e2)
      const den = d11 * d22 - d12 * d12
      if (den < 1e-12) continue
      let s = (d22 * dot(d, e1) - d12 * dot(d, e2)) / den
      let t = (d11 * dot(d, e2) - d12 * dot(d, e1)) / den
      s = Math.max(0, s)
      t = Math.max(0, t)
      if (s + t > 1) {
        s /= s + t
        t = 1 - s
      }
      const q: Vec3 = [a[0] + e1[0] * s + e2[0] * t, a[1] + e1[1] * s + e2[1] * t, a[2] + e1[2] * s + e2[2] * t]
      const d2 = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2
      if (d2 < bd) {
        bd = d2
        best = { q: [par[i][0] + s * (par[j][0] - par[i][0]) + t * (par[k][0] - par[i][0]), par[i][1] + s * (par[j][1] - par[i][1]) + t * (par[k][1] - par[i][1])], d2, w }
      }
    }
    return best
  }
}

/** The part of a lock's root that lies on one family of pieces, as built (left) or mirrored onto mirror-pair pieces (right). */
type RootRun = { right: boolean; pts: [number, number][] }

/**
 * A lock's root (the line a to b on the head) found on a family of pieces that share one parameter space (the head fur
 * pieces, or the hair base's pieces): as runs of parameter points, one per side. Each point is found on its own, on a
 * piece as built or mirrored onto a mirror-pair piece (built for the left side only), whichever is nearer, so a root
 * across the middle is found to its full length. Where the root crosses from one piece to another, the crossing is
 * found by halving, so each piece's part reaches its edge. Also where the root's middle lies (for the notch).
 */
function rootRuns(index: NearestOnPieces, pairs: NearestOnPieces | null, a: Vec3, b: Vec3): { runs: RootRun[]; middle: { right: boolean; q: [number, number] } | null } {
  const at = (f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
  const locate = (f: number) => {
    const p = at(f)
    const direct = index.at(p)
    const mirrored = pairs ? pairs.at([-p[0], p[1], p[2]]) : null
    if (mirrored && (!direct || mirrored.d2 < direct.d2)) return { ...mirrored, right: true }
    return direct ? { ...direct, right: false } : null
  }
  type Found = NonNullable<ReturnType<typeof locate>>
  const runs: RootRun[] = []
  const push = (L: Found) => {
    const run = runs[runs.length - 1]
    if (run && run.right === L.right && Math.abs(L.q[0] - run.pts[run.pts.length - 1][0]) < 0.5) run.pts.push(L.q)
    else runs.push({ right: L.right, pts: [L.q] })
  }
  const n = Math.max(8, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2.5))
  let prev = locate(0)
  let pf = 0
  if (prev) push(prev)
  for (let i = 1; i <= n; i++) {
    const f = i / n
    const cur = locate(f)
    if (prev && cur && (prev.w !== cur.w || prev.right !== cur.right)) {
      let lo = pf
      let hi = f
      let A: Found = prev
      let B: Found = cur
      for (let k = 0; k < 7; k++) {
        const mid = (lo + hi) / 2
        const M = locate(mid)
        if (!M) break
        if (M.w === A.w && M.right === A.right) {
          lo = mid
          A = M
        } else {
          hi = mid
          B = M
        }
      }
      if (A !== prev) push(A)
      if (B !== cur) push(B)
    }
    if (cur) push(cur)
    prev = cur
    pf = f
  }
  const m = locate(0.5)
  return { runs: runs.filter((r) => r.pts.length > 1), middle: m ? { right: m.right, q: m.q } : null }
}

const LOCK_BUILD_NAME = { flat: 'Flat', double: 'Two-sided', stuffed: 'Stuffed spike' } as const

/**
 * Hair built from locks (see lockPieces.ts): locks of one size share a piece, cut once per flat lock, as a mirror pair
 * per two-sided lock, and as a mirror pair of halves plus a teardrop base per stuffed spike (with an optional stiffener
 * template). Each piece is flattened from a lock of its group as it lies on the head. Each lock's root is marked on the
 * head fur pieces with its label ("B3"). The base patch under the roots, when on, is cut as the hair puff is (patchWorks),
 * sewn on first, and the root marks are drawn on it too.
 */
function lockWorks(
  model: HeadModel,
  design: Design,
  hair: HairLocks,
  options: PatternOptions,
  flatten: Flattener,
  ghosts: Ghost[],
  headWorks: Work[],
  warnings: string[],
  places: LockPlace[],
): Work[] {
  const basePatch = hairBaseModel(model, hair)
  // short notes (the piece is small and the root marks lie all over it); the guide says how to sew it on
  const baseInfo = ['Sew on along the base line before the locks']
  if (hair.base.puff >= 3) baseInfo.push(`Stuff about ${Math.round(hair.base.puff)} mm high`)
  const base = basePatch
    ? patchWorks(
        { patch: basePatch, symmetric: false, id: 'hairbase', name: 'Hair base', color: hair.color ?? design.colors.base, pile: hair.pile, line: 'Base line', info: baseInfo, failed: 'The hair base could not be flattened into a pattern piece.' },
        options,
        flatten,
        ghosts,
        headWorks,
        warnings,
      )
    : []
  const shapes = patternLockShapes(model, design, hair)
  const groups = lockCutList(hair, shapes, design.colors.base)
  const out: Work[] = []
  for (const g of groups) {
    const rep = g.members.find((m) => !m.shape.mirrored)?.shape ?? g.members[0].shape
    const first = g.members[0].label
    const last = g.members[g.members.length - 1].label
    const marks = g.members.length > 1 ? `marks ${first}-${last}` : `mark ${first}`
    const name = `Hair lock ${g.letter}`
    const count = `${g.members.length} lock${g.members.length > 1 ? 's' : ''}`
    // A lock piece is small: its notes are its size and build, and how many and where (two short lines). How a lock is
    // made, the backing rule, shaving the root and trimming the tip are said once, in the guide's "Make the hair locks".
    const where = `${count}, ${marks}`
    const piece = (key: string, pieceName: string, surface: ParamSurface, ring: Ring, extra: Partial<Work>) => {
      const res = flatten(surface, [ring])
      if (!res) {
        warnings.push(`${pieceName} could not be flattened into a pattern piece.`)
        return
      }
      out.push({
        key,
        baseKey: key,
        group: 'fur',
        surfaceId: 'hairLocks',
        name: pieceName,
        material: 'Fur',
        color: g.color,
        quantity: 1,
        mirrored: false,
        seamAllowance: options.seamAllowance,
        ...res,
        furDir: null,
        pile: g.pile,
        opening: () => '',
        side: 'C',
        ...extra,
      })
    }
    if (g.build !== 'stuffed') {
      const two = g.build === 'double'
      piece(`fur:lock-${g.letter}`, name, rootPlaneSurface(rep), lockOutline(g), {
        quantity: groupQuantity(g),
        mirrored: two,
        furDir: rootNap(rep),
        opening: (_u, v) => (v < 1 ? `Sew to the head fur · ${marks}` : ''),
        extraInfo: [`${LOCK_BUILD_NAME[g.build]}: ${g.width} mm at the root, ${g.length} mm backing`, where],
      })
    } else {
      piece(`fur:lock-${g.letter}`, `${name} · half`, rootPlaneSurface(rep), spikeHalfOutline(g), {
        quantity: groupQuantity(g),
        mirrored: true,
        furDir: rootNap(rep),
        opening: (_u, v) => (v < 1 ? 'Sew to the base' : 'Sew to the other half'),
        extraInfo: [`${LOCK_BUILD_NAME.stuffed}: ${g.width} mm at the root, ${g.length} mm long`, where],
      })
      piece(`fur:lock-${g.letter}-base`, `${name} · base`, rootPlaneSurface(rep), teardropOutline(g), {
        quantity: g.members.length,
        furDir: rootNap(rep),
        opening: () => `Sew into the spike's root · ${marks}`,
        extraInfo: ['Closes the root, point to the tip', where],
      })
      const stiff = stiffenerOutline(g)
      if (stiff)
        piece(`template:lock-${g.letter}-stiffener`, `${name} · stiffener`, rootPlaneSurface(rep), stiff, {
          group: 'template',
          material: 'Thin foam or plastic (optional)',
          seamAllowance: 0,
          quantity: g.members.length,
          pile: undefined,
          extraInfo: ['Slide into the spike before stuffing', where],
        })
    }
  }

  // Each lock's root marked on the pieces it lies on, with its label and a notch where the middle of the root goes. The
  // head fur pieces and the base pieces are marked separately (each has its own surface), so turning the base on does not
  // move the marks on the head fur. A head piece cut as a mirror pair is built for the left side only: the part of a
  // root on the right is marked on it mirrored and labelled "(right)", so a root across the middle is marked to its full
  // length; a mark that falls on another one on the same piece (a mirrored twin's) shares it ("A1 · A2 (right)").
  const note = 'Hair lock marks labelled (right) go on the right piece only, the others on the left piece only'
  for (const family of [headWorks.filter((w) => w.group === 'fur' && w.surfaceId === 'head'), base]) {
    if (!family.length) continue
    const index = new NearestOnPieces(family)
    const pairWorks = family.filter((w) => w.mirrored)
    const pairs = pairWorks.length ? new NearestOnPieces(pairWorks) : null
    const placed = new Map<Work, { gi: number; ends: [number, number][] }[]>()
    for (const g of groups)
      for (const m of g.members) {
        const { runs, middle } = rootRuns(index, pairs, m.shape.rootLine[0], m.shape.rootLine[1])
        // the notch goes with the run (on the middle's side) that passes nearest the root's middle
        const near = (r: RootRun) => (middle && r.right === middle.right ? Math.min(...r.pts.map(([u, v]) => Math.hypot(u - middle.q[0], v - middle.q[1]))) : Infinity)
        const withNotch = runs.reduce<RootRun | null>((best, r) => (near(r) < (best ? near(best) : Infinity) ? r : best), null)
        for (const run of runs) {
          const text = run.right ? `${m.label} (right)` : m.label
          for (const w of family) {
            if (run.right && !w.mirrored) continue
            const flat = run.pts.map(([u, v]) => paramToFlat(w, u, v)).filter((f): f is [number, number] => f !== null)
            if (flat.length < 2) continue
            const ends: [number, number][] = [flat[0], flat[flat.length - 1]]
            const notch = run === withNotch && middle && paramToFlat(w, middle.q[0], middle.q[1]) ? middle.q : null
            const list = placed.get(w) ?? []
            const close = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3
            const same = list.find((k) => (close(k.ends[0], ends[0]) && close(k.ends[1], ends[1])) || (close(k.ends[0], ends[1]) && close(k.ends[1], ends[0])))
            if (same) {
              w.guideNames![same.gi] += ` · ${text}`
              if (notch && !w.guideNotches![same.gi]) w.guideNotches![same.gi] = notch
            } else {
              const gi = (w.guidesParam ?? []).length
              const pad = <T,>(xs: T[] | undefined, fill: T): T[] => [...(xs ?? []), ...Array<T>(gi - (xs ?? []).length).fill(fill)]
              w.guidesParam = [...(w.guidesParam ?? []), run.pts]
              w.guideNames = [...pad(w.guideNames, ''), text]
              w.guideMarks = [...pad(w.guideMarks, false), true]
              w.guideNotches = [...pad(w.guideNotches, null), notch]
              placed.set(w, [...list, { gi, ends }])
            }
            if (w.mirrored && run.right && !w.extraInfo?.includes(note)) w.extraInfo = [...(w.extraInfo ?? []), note]
          }
        }
      }
  }
  for (const g of groups) {
    const pieceIds = out.map((w) => w.key).filter((k) => k === `fur:lock-${g.letter}` || k.startsWith(`fur:lock-${g.letter}-`) || k.startsWith(`template:lock-${g.letter}-`))
    for (const m of g.members)
      places.push({ label: m.label, letter: g.letter, build: g.build, layer: m.shape.lock.layer, direction: m.shape.lock.direction * (m.shape.mirrored ? -1 : 1), pieces: pieceIds })
  }
  // sewing order: as the locks are solved (lower layers first, a mirrored twin right after its lock)
  const order = new Map(groups.flatMap((g) => g.members.map((m) => [m.label, shapes.indexOf(m.shape)] as const)))
  places.sort((a, b) => (order.get(a.label) ?? 0) - (order.get(b.label) ?? 0))
  return [...base, ...out]
}

/**
 * The cheek fluff's fur pieces: the left patch flattened from its stuffed dome and cut as a mirror
 * pair. A patch that would need too much stretch is cut in two along its length (upper and lower),
 * then front and back. The fluff line is drawn on the head fur pieces it covers, on both sides.
 */
function cheekFluffWorks(
  model: HeadModel,
  design: Design,
  options: PatternOptions,
  flatten: Flattener,
  ghosts: Ghost[],
  headWorks: Work[],
  warnings: string[],
): Work[] {
  const cf = new CheekFluffModel(model, design.cheekFluff)
  const st = cf.style
  const surface = cf.surface()
  const outline: Ring = [...cf.outlineUV, cf.outlineUV[0]]
  const whole: Polygon = [outline]
  // Long fluff hides a little puckering, so a small patch is only cut in two once it would need more stretch than fur gives.
  const limit = options.autoSplit ? Math.min(options.autoSplit * 1.5, STRETCH_LIMIT) : Infinity
  const B = 10
  const box = (u0: number, u1: number, v0: number, v1: number): Polygon => [[[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]]]
  // On the left side u grows down the head and v toward the back.
  const [uc, vc] = cf.toParam(cf.center[0], cf.center[1])
  const halves = [
    { tag: 'upper', clip: box(-B, uc, -B, B) },
    { tag: 'lower', clip: box(uc, B, -B, B) },
  ]
  const ends = [
    { tag: 'front', clip: box(-B, B, -B, vc) },
    { tag: 'back', clip: box(-B, B, vc, B) },
  ]
  type Cut = { tag: string; res: NonNullable<ReturnType<Flattener>> }
  const clip = (a: Polygon, b: Polygon): Polygon[] => {
    try {
      return polygonClipping.intersection(a, b).filter((p) => Math.abs(ringArea(p[0])) > 1e-6)
    } catch {
      return []
    }
  }
  const cutsOf = (polys: Polygon[], tag: string): Cut[] =>
    polys.flatMap((p) => {
      const res = flatten(surface, p)
      return res ? [{ tag, res }] : []
    })
  const tooCurved = (c: Cut) => stretchOf(c.res.pm, c.res.flat) > limit

  let cuts = cutsOf([whole], '')
  if (!cuts.length) {
    warnings.push('The cheek fluff could not be flattened into a pattern piece.')
    return []
  }
  if (tooCurved(cuts[0])) {
    let parts = halves.flatMap((h) => cutsOf(clip(whole, h.clip), h.tag))
    if (parts.some(tooCurved)) {
      const quarters = halves.flatMap((h) =>
        ends.flatMap((e) => cutsOf(clip(whole, h.clip).flatMap((p) => clip(p, e.clip)), `${h.tag} ${e.tag}`)),
      )
      if (quarters.length) parts = quarters
    }
    if (parts.length) cuts = parts
  }
  const split = cuts.length > 1

  const color = design.cheekFluff.color ?? design.colors.base
  const info = ['Cheek fluff: sew one piece onto each cheek along the fluff line marked on the head pieces']
  if (split) info.push('Sew the pieces of each patch to each other first, fur side in')
  if (design.cheekFluff.puff >= 3) info.push(`Stuff it about ${Math.round(design.cheekFluff.puff)} mm high with fiberfill before closing the last of the edge`)
  const out: Work[] = []
  const seen = new Map<string, number>()
  for (const c of cuts) {
    const n = (seen.get(c.tag) ?? 0) + 1
    seen.set(c.tag, n)
    const id = (c.tag || 'whole').replace(/ /g, '-') + (n > 1 ? `-${n}` : '')
    const key = `fur:cheekfluff-${id}`
    const name = `Cheek fluff (${st.name})` + (c.tag ? ` · ${c.tag}` : '') + (n > 1 ? ` (${n})` : '')
    out.push({
      key,
      baseKey: key,
      group: 'fur',
      surfaceId: 'cheekFluff',
      name,
      material: 'Fur',
      color,
      quantity: 2,
      mirrored: true,
      seamAllowance: options.seamAllowance,
      ...c.res,
      furDir: (p) => cf.combAt(p),
      pile: design.cheekFluff.pile,
      opening: () => 'Sew to the head fur · fluff line',
      side: 'L',
      extraInfo: info,
    })
    ghosts.push({
      key: `${key}~mirror`,
      baseKey: key,
      surfaceId: 'cheekFluff',
      group: 'fur',
      name,
      rings: c.res.ringPos.map((ring) => ring.map((p) => [-p[0], p[1], p[2]] as Vec3)),
    })
  }

  // The placement line on the head fur under each patch.
  for (const line of cf.outlinesUV().map((r) => [...r, r[0]])) {
    for (const w of headWorks) {
      if (w.group !== 'fur' || w.surfaceId !== 'head') continue
      if (!line.some(([u, v]) => paramToFlat(w, u, v) !== null)) continue
      const names = w.guideNames ?? []
      w.guidesParam = [...(w.guidesParam ?? []), line]
      w.guideNames = [...names, ...Array<string>(w.guidesParam.length - 1 - names.length).fill(''), 'Cheek fluff line']
    }
  }
  return out
}
