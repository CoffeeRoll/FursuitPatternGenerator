import type { Polygon } from 'polygon-clipping'
import type { PatternLabel, PatternNotch, SeamInfo } from '../pattern/buildPattern'
import { flattenMesh } from '../pattern/flatten'
import { meshPolygon, type PieceMesh } from '../pattern/meshPiece'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { liningColor, toeColor, toeFingers, toeName, type HandpawDesign, type ToeId } from './design'
import { backPaw, CAP_DEPTH, chainAt, radiusAt, type BackPaw, type Chain } from './backPaw'
import { toeReach, type V2, type V3 } from './shape'
import { ccw, contourGrid, finish, midpoint, pathLength, signedArea, tagRuns, thin, type Draft, type HandpawPattern, type HandpawPatternOptions } from './pattern'

/**
 * The pattern for a paw worn on the back of the hand: the back (with a piece for each toe when the toe fur has its own
 * colour), flattened from the paw's top, and a lining flattened from its underside, which lies on the hand. The toes
 * are apart from each other down to the knuckles, like a glove's fingers: the pieces are cut down between them. The
 * back and the lining are sewn together round their edge and turned. The loops paw's lining is marked where the
 * finger loops and the straps go; the half glove's where the fingertip caps go, and the caps are pieces of their own.
 */

type Poly = V2[]

const GRID = 0.8
/** How far down into the back the darts between the toes reach (mm). */
const DART = 24
/** How far in the dart at the end of each toe reaches, for the length of the toe. */
const TIP_DART = 0.45
/** How far round from the end of the toe its dart is (radians). */
const TIP_DART_TURN = 0.5
/** The paw is this thick (mm) where the back meets the lining. */
const EDGE = 0.6

/** A piece of the paw's surface flattened: its outline, and where any point of it lands on the flat piece. */
interface Flat {
  /** The outline in the plane of the hand (as seen from the back), and on the flat piece; one point for one. */
  param: Poly
  outline: Poly
  /** A point of the piece (in the plane of the hand) on the flat piece. */
  map: (q: V2) => V2
}

/**
 * A piece of a height field over the plane of the hand (`z(x, y)`), flattened so lengths stay as on the paw, then
 * turned and moved to lie over where it is in the plane of the hand (so it reads the right way up).
 */
function flatten(z: (x: number, y: number) => number, poly: Poly): Flat {
  const pm: PieceMesh = meshPolygon({ eval: (u, v) => [u, v, z(u, v)], orientation: 1 }, [poly.map(([x, y]) => [x, y])] as Polygon, { boundary: 3, interior: 6 })
  const ring = pm.rings[0]
  const flat = flattenMesh(pm.mesh, ring, 40)
  const n = pm.param.length
  // the turn and shift that best lay the flat piece over the plane of the hand (no mirroring: flattening keeps the handedness)
  let cu = 0
  let cv = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    cu += flat.uv[2 * i]
    cv += flat.uv[2 * i + 1]
    cx += pm.param[i][0]
    cy += pm.param[i][1]
  }
  cu /= n
  cv /= n
  cx /= n
  cy /= n
  let sc = 0
  let ss = 0
  for (let i = 0; i < n; i++) {
    const a = [flat.uv[2 * i] - cu, flat.uv[2 * i + 1] - cv]
    const b = [pm.param[i][0] - cx, pm.param[i][1] - cy]
    sc += a[0] * b[0] + a[1] * b[1]
    ss += a[0] * b[1] - a[1] * b[0]
  }
  const th = Math.atan2(ss, sc)
  const c = Math.cos(th)
  const s = Math.sin(th)
  const placed = (i: number): V2 => {
    const u = flat.uv[2 * i] - cu
    const v = flat.uv[2 * i + 1] - cv
    return [cx + c * u - s * v, cy + s * u + c * v]
  }
  const tris = pm.mesh.triangles
  const map = (q: V2): V2 => {
    for (const [i, j, k] of tris) {
      const [ax, ay] = pm.param[i]
      const [bx, by] = pm.param[j]
      const [qx, qy] = pm.param[k]
      const det = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax)
      if (Math.abs(det) < 1e-12) continue
      const l1 = ((q[0] - ax) * (qy - ay) - (q[1] - ay) * (qx - ax)) / det
      const l2 = ((bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax)) / det
      if (l1 < -1e-6 || l2 < -1e-6 || l1 + l2 > 1 + 1e-6) continue
      const A = placed(i)
      const B = placed(j)
      const C = placed(k)
      return [A[0] + (B[0] - A[0]) * l1 + (C[0] - A[0]) * l2, A[1] + (B[1] - A[1]) * l1 + (C[1] - A[1]) * l2]
    }
    // outside the piece: where the nearest point of its edge went
    let best = 0
    let bd = Infinity
    ring.forEach((v, i) => {
      const d = Math.hypot(pm.param[v][0] - q[0], pm.param[v][1] - q[1])
      if (d < bd) {
        bd = d
        best = i
      }
    })
    return placed(ring[best])
  }
  const outline = ring.map((v) => placed(v))
  const param = ring.map((v) => pm.param[v] as V2)
  // the outline goes the same way round as the piece (anticlockwise)
  if (signedArea(outline) < 0) {
    outline.reverse()
    param.reverse()
  }
  return { param, outline, map }
}

/** The back-of-hand paw's pattern pieces. */
export function buildBackPawPattern(design: HandpawDesign, opts: HandpawPatternOptions): HandpawPattern {
  const t0 = performance.now()
  const bp = backPaw(design)
  const p = bp.shape
  const SA = opts.seamAllowance
  const split = design.toeFur
  const glove = bp.style === 'glove'

  /** The paw's top over (x, y): where it leaves the paw, searching down from above. */
  const top = (x: number, y: number): number => {
    let lo = bp.underside(x, y)
    let hi = p.hi[2] + 2
    if (bp.paw([x, y, lo]) >= 0) return lo
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2
      if (bp.paw([x, y, m]) < 0) lo = m
      else hi = m
    }
    return lo
  }
  // the footprint, where the paw stands above the lining, on a grid; and the same with the slits between the toes closed
  const side = Math.max(p.bodyWidth / 2, ...p.toes.map((t) => Math.abs(t.x) + toeReach(t)[0])) + 8
  const lo: V2 = [-side, bp.wristEnd - 3]
  const nx = Math.ceil((2 * side) / GRID) + 1
  const ny = Math.ceil((p.hi[1] + 6 - lo[1]) / GRID) + 1
  const footAt = (x: number, y: number) => Math.max(bp.paw([x, y, bp.underside(x, y) + EDGE]), bp.wristEnd - y)
  const F = new Float64Array(nx * ny)
  const J = new Float64Array(nx * ny)
  const K = new Int8Array(nx * ny)
  const K2 = new Int8Array(nx * ny)
  const GAP = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = lo[0] + i * GRID
      const y = lo[1] + j * GRID
      const k = i + nx * j
      F[k] = footAt(x, y)
      J[k] = F[k] < -1 ? F[k] : Math.max(bp.joined([x, y, bp.underside(x, y) + EDGE]), bp.wristEnd - y)
      ;[K[k], K2[k], GAP[k]] = bp.toePair(x, y)
    }
  const outlineOf = (combine: (k: number) => number): Poly | null => {
    const g = new Float64Array(nx * ny)
    for (let k = 0; k < g.length; k++) g[k] = combine(k)
    const loops = contourGrid(g, nx, ny, lo, GRID)
    if (!loops.length) return null
    // the largest, if a few crumbs come with it
    const big = loops.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a))
    return ccw(thin(big, 1.2))
  }
  const footprint = outlineOf((k) => F[k])!
  const closed = outlineOf((k) => J[k])!

  const marchOut = (from: V2, dir: V2): V2 => {
    let q = from
    for (let s = 0; s < 140; s += 0.25) {
      const x = from[0] + dir[0] * s
      const y = from[1] + dir[1] * s
      if (footAt(x, y) > 0) break
      q = [x, y]
    }
    return q
  }
  // where neighbouring toes part: the point of the edge deepest into the slit between them (toward the wrist)
  const nT = bp.toes.length
  const crotches: V2[] = []
  for (let k = 0; k < nT - 1; k++) {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const dx = a.dir[0] + b.dir[0]
    const dy = a.dir[1] + b.dir[1]
    const l = Math.hypot(dx, dy)
    const dir: V2 = [dx / l, dy / l]
    let best: V2 | null = null
    let bd = Infinity
    for (const q of footprint) {
      const [k1, k2, gap] = bp.toePair(q[0], q[1])
      if (gap > 6 || Math.min(k1, k2) !== k || Math.max(k1, k2) !== k + 1) continue
      const along = q[0] * dir[0] + q[1] * dir[1]
      if (along < bd) {
        bd = along
        best = q
      }
    }
    crotches.push(best ?? marchOut([(a.x + b.x) / 2, (a.y + b.y) / 2], dir))
  }
  /** Each toe is its own piece past the line across it from where it parts from its neighbours; how far past (mm). */
  const bases = p.toes.map((t, k) => {
    let a: V2
    let n: V2
    if (k > 0 && k < nT - 1) {
      a = crotches[k - 1]
      const b = crotches[k]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
      if ((t.x - a[0]) * n[0] + (t.y - a[1]) * n[1] < 0) n = [-n[0], -n[1]]
    } else {
      // an outer toe: square across it from its one neighbour
      a = crotches[k === 0 ? 0 : nT - 2]
      n = [t.dir[0], t.dir[1]]
    }
    return (x: number, y: number) => (x - a[0]) * n[0] + (y - a[1]) * n[1]
  })
  /** Which piece of the back a point of the footprint belongs to: the back (-1), or toe k's piece (k), and on the toe fur. */
  const ownerOf = (x: number, y: number, k = bp.toeAt(x, y)): { toe: number; tip: boolean } => {
    const tip = split && bp.toeLine(x, y, k) < 0
    return bases[k](x, y) > 0 || tip ? { toe: k, tip } : { toe: -1, tip: false }
  }

  // the back's pieces: the back, and a piece for each toe (two, its finger and its tip, when the toe fur has its own colour)
  interface Part {
    id: string
    name: string
    color: string
    toe: number
    tip: boolean
  }
  const backParts: Part[] = [{ id: 'paw-back', name: 'Back', color: design.colors.fur, toe: -1, tip: false }]
  bp.toes.forEach((t, k) => {
    const name = toeName(design.pairing, t.id)
    if (split) {
      backParts.push({ id: `paw-finger-${t.id}`, name: `${name} finger`, color: design.colors.fur, toe: k, tip: false })
      backParts.push({ id: `paw-toe-${t.id}`, name: `${name} toe`, color: toeColor(design), toe: k, tip: true })
    } else backParts.push({ id: `paw-toe-${t.id}`, name: `${name} toe`, color: design.colors.fur, toe: k, tip: false })
  })
  const partOf = (o: { toe: number; tip: boolean }) => backParts.find((b) => b.toe === o.toe && (o.toe < 0 || !split || b.tip === o.tip))!
  // seams: the back to the lining, the back to the toes, the toes to the lining, and each toe's finger to its tip
  const BACK = 'A'
  const BASE = 'B'
  const TIPS = 'C'
  const TOES = split ? 'D' : ''
  const letterOf = (a: Part, b: Part | null): string => {
    if (!b) return a.toe < 0 ? BACK : TIPS
    // a dart: sewn to itself
    if (a === b) return ''
    if (a.toe < 0 || b.toe < 0) return BASE
    return a.toe === b.toe ? TOES : ''
  }
  const edgeLength = new Map<string, number>()
  const addEdge = (l: string, id: string, len: number) => edgeLength.set(`${l} ${id}`, (edgeLength.get(`${l} ${id}`) ?? 0) + len)

  // notches: across each toe where it meets the back and on its toe line, the middle of the wrist end, where the toes part (the lining)
  const axisCross = (k: number, f: (x: number, y: number) => number): V2 | null => {
    const t = p.toes[k]
    for (let s = -140; s < t.len; s += 0.25) {
      const q: V2 = [t.x + t.dir[0] * s, t.y + t.dir[1] * s]
      if (f(q[0], q[1]) >= 0) return footAt(q[0], q[1]) < -0.5 ? q : null
    }
    return null
  }
  const baseNotches = p.toes.map((_, k) => axisCross(k, bases[k]))
  const toeNotches = p.toes.map((_, k) => (split ? axisCross(k, (x, y) => -bp.toeLine(x, y, k)) : null))
  let wristMid: V2 = [0, bp.wristEnd]
  for (let y = bp.wristEnd; y < bp.wristEnd + 60; y += 0.25)
    if (footAt(0, y) < 0) {
      wristMid = [0, y]
      break
    }

  const drafts: Draft[] = []
  const ring = (c: V2, r: number): Poly => Array.from({ length: 17 }, (_, a) => [c[0] + r * Math.cos((a / 16) * Math.PI * 2), c[1] + r * Math.sin((a / 16) * Math.PI * 2)] as V2)

  /** A piece flattened, with its seams labelled and measured, and notches on its edge. */
  const makePiece = (
    id: string,
    name: string,
    f: Flat,
    edgeTag: (q: V2, out: V2) => string,
    extra: (f: Flat, labels: PatternLabel[], guides: Poly[], info: string[], notchAt: (q: V2) => number) => void,
    base: Omit<Draft, 'id' | 'name' | 'outline' | 'notches' | 'labels' | 'guides' | 'info'> & { info: string[] },
  ) => {
    const labels: PatternLabel[] = []
    const notches: PatternNotch[] = []
    const guides: Poly[] = []
    const info = [...base.info]
    const n = f.outline.length
    const normalOf = (o: Poly, i: number): V2 => {
      const a = o[(i + n - 1) % n]
      const b = o[(i + 1) % n]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      // outward, for an anticlockwise outline
      return [dy / l, -dx / l]
    }
    /** A notch on the edge at the point nearest q (if one is near), and which point of the outline that is. */
    const notchAt = (q: V2): number => {
      let best = -1
      let bd = 2.5
      f.param.forEach((v, i) => {
        const d = Math.hypot(v[0] - q[0], v[1] - q[1])
        if (d < bd) {
          bd = d
          best = i
        }
      })
      if (best < 0) return -1
      const nn = normalOf(f.outline, best)
      notches.push({ x: f.outline[best][0], y: f.outline[best][1], nx: nn[0], ny: nn[1] })
      return best
    }
    // the edge's seams, by the tag of each point (found in the plane of the hand), measured on the flat piece
    const tags = f.param.map((q, i) => edgeTag(q, normalOf(f.param, i)))
    for (const run of tagRuns(
      f.outline.map((_, i) => [i, 0] as V2),
      ([i]) => tags[i],
    )) {
      const pts = run.pts.map(([i]) => f.outline[i])
      const len = pathLength(pts, false)
      if (len < 4 || !run.tag) continue
      addEdge(run.tag, id, len)
      if (len > 25) {
        const mid = midpoint(pts)
        const nn = normalOf(f.outline, run.pts[Math.floor(run.pts.length / 2)][0])
        labels.push({ x: mid[0] - nn[0] * 7, y: mid[1] - nn[1] * 7, text: run.tag, size: 9 })
      }
    }
    extra(f, labels, guides, info, notchAt)
    drafts.push({ ...base, id, name, outline: f.outline, notches, labels, guides, info })
  }

  // the back's pieces, from the paw's top: the back, and each toe's flattened by itself (its sides run down into the
  // slits, so the toes would overlap on one flat piece)
  // each piece's region as a field (negative inside), so its outline follows the seams smoothly
  /** Inside toe t's cell: how far from the line halfway to the next finger (mm, roughly; negative inside). */
  const cellOf = (t: number, k: number) => (K[k] === t ? -GAP[k] / 2 : K2[k] === t ? GAP[k] / 2 : 50)
  const at = (k: number): V2 => [lo[0] + (k % nx) * GRID, lo[1] + Math.floor(k / nx) * GRID]
  const regionOf =
    (part: Part, whole = false) =>
    (k: number): number => {
      if (F[k] > 0.5) return F[k]
      const [x, y] = at(k)
      if (part.toe < 0) return Math.max(F[k], bases[K[k]](x, y), split ? -bp.toeLine(x, y, K[k]) : -50)
      const t = part.toe
      const base = -bases[t](x, y)
      const line = split ? bp.toeLine(x, y, t) : 50
      const own = whole || !split ? Math.min(base, line) : part.tip ? line : Math.max(base, -line)
      return Math.max(F[k], cellOf(t, k), own)
    }
  /** Across the edge from a point of a back piece: the piece there, or the lining (null). */
  const across = (q: V2, out: V2): Part | null => {
    // on the edge of the footprint: the lining
    if (footAt(q[0], q[1]) > -0.4) return null
    const r: V2 = [q[0] + out[0] * 1.6, q[1] + out[1] * 1.6]
    return footAt(r[0], r[1]) < -0.3 ? partOf(ownerOf(r[0], r[1])) : null
  }
  /**
   * The back is domed where the toes leave it, too much to lie flat with its top edge as long as the toes' bases:
   * a dart down from each point where two toes part takes the dome in. The outline is cut there (a slit with no
   * width), and flattening opens it into the dart's V.
   */
  const darts: [V2, V2][] = []
  const onDart = (q: V2) =>
    darts.some(([a, b]) => {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(q[0] - a[0] - dx * t, q[1] - a[1] - dy * t) < 0.6
    })
  /** The outline with a slit (no width) cut in at each dart: from the edge point nearest `at`, `len` mm along `dir`. */
  const dartsIn = new Map<string, number>()
  const withDarts = (poly: Poly, list: { at: V2; dir: V2; len: number }[], id: string): Poly => {
    let out = poly
    dartsIn.set(id, 0)
    for (const d of list) {
      let i = -1
      let bd = 3
      out.forEach((q, k) => {
        const dd = Math.hypot(q[0] - d.at[0], q[1] - d.at[1])
        if (dd < bd) {
          bd = dd
          i = k
        }
      })
      if (i < 0) continue
      const v = out[i]
      const end: V2 = [v[0] + d.dir[0] * d.len, v[1] + d.dir[1] * d.len]
      if (footAt(end[0], end[1]) > -2) continue
      const n = out.length
      const toward = (q: V2): V2 => {
        const l = Math.hypot(q[0] - v[0], q[1] - v[1]) || 1
        return [v[0] + ((q[0] - v[0]) / l) * 0.4, v[1] + ((q[1] - v[1]) / l) * 0.4]
      }
      darts.push([v, end])
      dartsIn.set(id, dartsIn.get(id)! + 1)
      out = [...out.slice(0, i), toward(out[(i + n - 1) % n]), end, toward(out[(i + 1) % n]), ...out.slice(i + 1)]
    }
    return out
  }
  // on the back, down from each point where two toes part; on each toe, in from the end of its tip
  const backDarts = crotches.map((c, k) => {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const l = Math.hypot(a.dir[0] + b.dir[0], a.dir[1] + b.dir[1]) || 1
    return { at: c, dir: [-(a.dir[0] + b.dir[0]) / l, -(a.dir[1] + b.dir[1]) / l] as V2, len: DART }
  })
  // (a little to one side of the end, which is where the claw goes)
  const toeDarts = p.toes.map((t) => {
    const c = Math.cos(TIP_DART_TURN)
    const sn = Math.sin(TIP_DART_TURN)
    const d: V2 = [t.dir[0] * c - t.dir[1] * sn, t.dir[0] * sn + t.dir[1] * c]
    return { at: marchOut([t.x, t.y], d), dir: [-d[0], -d[1]] as V2, len: TIP_DART * t.len }
  })
  for (const part of backParts) {
    const poly = outlineOf(regionOf(part))
    if (!poly || Math.abs(signedArea(poly)) < 60) continue
    let f: Flat
    if (part.toe < 0) f = flatten(top, withDarts(poly, backDarts, part.id))
    // a toe's tip has the dart; its finger (when the toe fur is a piece of its own) is a tube and flattens as it is
    else f = flatten(top, !split || part.tip ? withDarts(poly, [toeDarts[part.toe]], part.id) : poly)
    makePiece(
      part.id,
      part.name,
      f,
      (q, out) => (part.toe < 0 && onDart(q) ? '' : letterOf(part, across(q, out))),
      (f, labels, guides, info, notchAt) => {
        if (part.toe < 0) {
          notchAt(wristMid)
          for (const q of baseNotches) if (q) notchAt(q)
        } else {
          const bq = baseNotches[part.toe]
          const tq = toeNotches[part.toe]
          if (bq && (!split || !part.tip)) notchAt(bq)
          if (tq) notchAt(tq)
        }
        if (dartsIn.get(part.id)) info.push('V: a dart, sewn closed')
        if (design.claws) {
          let any = false
          p.toes.forEach((t, k) => {
            const tip = marchOut([t.x, t.y], t.dir)
            const c: V2 = [tip[0] - t.dir[0] * 5, tip[1] - t.dir[1] * 5]
            if (partOf(ownerOf(c[0], c[1], k)) !== part) return
            guides.push(ring(f.map(c), 2.5))
            any = true
          })
          if (any) info.push('Small circles: where the claws go')
        }
        void labels
      },
      { material: 'Faux fur', color: part.color, quantity: 2, mirrored: true, napUp: true, info: [`Faux fur: ${colorName(part.color)} · ${pileText(design.pile)}`] },
    )
  }

  // the lining, from the underside, in one piece: flattened with the slits closed, then cut down between the toes
  const lining = liningColor(design)
  const capsOf = capPieces(bp, design)
  const liningFlat = flatten((x, y) => bp.underside(x, y), closed)
  makePiece(
    'paw-lining',
    'Lining',
    { param: footprint, outline: footprint.map(liningFlat.map), map: liningFlat.map },
    (q) => letterOf(partOf(ownerOf(q[0], q[1])), null),
    (f, labels, guides, info, notchAt) => {
      notchAt(wristMid)
      let cuts = 0
      for (const c of crotches) {
        const at = notchAt(c)
        // the seam allowance fills the slit: it is cut open down to the notch
        const line = at < 0 ? null : slitLine(f.outline, at, SA)
        if (line) {
          guides.push(line)
          cuts++
        }
      }
      if (cuts) info.push('Lines between the toes: cut down to the notch')
      // where each toe line meets the edge: the corners of the toe's two pieces
      if (split)
        footprint.forEach((q, i) => {
          const r = footprint[(i + 1) % footprint.length]
          const k = bp.toeAt(q[0], q[1])
          if (k === bp.toeAt(r[0], r[1]) && bp.toeLine(q[0], q[1], k) < 0 !== bp.toeLine(r[0], r[1], k) < 0) notchAt(q)
        })
      if (bp.loops.length) {
        for (const l of bp.loops) {
          const c = bp.chains[l.chain]
          const m = chainAt(c, l.u)
          const r = radiusAt(c, l.u) + 1
          guides.push([f.map([m[0] - c.axis[0] * r, m[1] - c.axis[1] * r]), f.map([m[0] + c.axis[0] * r, m[1] + c.axis[1] * r])])
        }
        info.push('Short lines: where the finger loops go')
      }
      for (const s of bp.strapAt) {
        // the strap's ends at the edge, either side
        for (const sx of [-1, 1]) {
          let edge: V2 | null = null
          for (const q of footprint) if (Math.sign(q[0]) === sx && Math.abs(q[1] - s.y) < 2 && (!edge || Math.abs(q[0]) > Math.abs(edge[0]))) edge = q
          if (!edge) continue
          notchAt(edge)
          const at = f.map([edge[0] - sx * 14, edge[1]])
          labels.push({ x: at[0], y: at[1], text: 'strap', size: 5 })
        }
      }
      if (bp.strapAt.length) info.push('Notches marked strap: the straps’ ends, caught in the seam')
      if (glove) {
        for (const cap of capsOf) {
          // the cap's curved edge, round the end of its finger(s)
          const arc: Poly = []
          for (let k = 0; k <= 16; k++) {
            const a = (k / 16) * Math.PI
            const q: V2 = [cap.centre[0] + cap.across[0] * cap.half * Math.cos(a) + cap.along[0] * CAP_DEPTH * Math.sin(a), cap.centre[1] + cap.across[1] * cap.half * Math.cos(a) + cap.along[1] * CAP_DEPTH * Math.sin(a)]
            arc.push(f.map(q))
          }
          guides.push(arc)
          const at = f.map([cap.centre[0], cap.centre[1]])
          labels.push({ x: at[0], y: at[1], text: 'cap', size: 5 })
        }
        info.push('Curves marked cap: where the fingertip caps are sewn on')
      }
    },
    { material: 'Lining', color: lining, quantity: 2, mirrored: true, napUp: false, info: [`Minky or fleece: ${colorName(lining)}`] },
  )

  // the half glove's fingertip caps: a half-moon each, its straight edge hemmed over elastic
  for (const cap of capsOf) {
    const outline: Poly = []
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI
      outline.push([cap.half * Math.cos(a), CAP_DEPTH * Math.sin(a)])
    }
    drafts.push({
      id: `paw-cap-${cap.toe}`,
      name: `${toeName(design.pairing, cap.toe)} cap`,
      material: 'Lining',
      color: lining,
      quantity: 2,
      mirrored: false,
      outline: ccw(outline),
      notches: [{ x: 0, y: CAP_DEPTH, nx: 0, ny: 1 }],
      labels: [{ x: 0, y: 4, text: 'hem', size: 5 }],
      guides: [],
      napUp: false,
      info: [`Minky or fleece: ${colorName(lining)}`],
    })
  }

  // the seam key: one line a letter, its length the sum over the toes (measured on the first piece of each pair)
  const seams: SeamInfo[] = []
  const len = (l: string, id: string) => edgeLength.get(`${l} ${id}`) ?? 0
  const made = backParts.filter((b) => drafts.some((d) => d.id === b.id))
  const fingers = made.filter((b) => b.toe >= 0 && (!split || !b.tip))
  const tips = made.filter((b) => b.toe >= 0 && split && b.tip)
  const many = split ? 'Fingers' : 'Toes'
  const key = (label: string, a: string, b: string, pairs: [string, string][]) => {
    const have = pairs.filter(([x]) => edgeLength.has(`${label} ${x}`))
    if (have.length) seams.push({ group: 'fur', label, a, b, ids: have[0], length: Math.round(have.reduce((n, [x]) => n + len(label, x), 0)) })
  }
  key(BACK, 'Back', 'Lining', [['paw-back', 'paw-lining']])
  key(BASE, 'Back', many, fingers.map((b) => ['paw-back', b.id]))
  key(TIPS, split ? 'Fingers and toes' : 'Toes', 'Lining', [...fingers, ...tips].map((b) => [b.id, 'paw-lining']))
  if (split) key(TOES, 'Fingers', 'Toes', tips.map((b) => [backParts.find((q) => q.toe === b.toe && !q.tip)!.id, b.id]))

  let width = 0
  let length = 0
  for (const t of p.toes) {
    width = Math.max(width, Math.abs(t.x) + toeReach(t)[0])
    length = Math.max(length, t.y + toeReach(t)[1])
  }
  width = Math.max(width, p.bodyWidth / 2) * 2
  let thick = 0
  for (let y = 0; y < p.hi[1]; y += 4) thick = Math.max(thick, top(0, y) - bp.underside(0, y))
  return {
    pieces: drafts.map((d) => finish(d, SA)),
    seams,
    edges: Object.fromEntries(edgeLength),
    notes: [],
    dimensions: { width, length: length - bp.wristEnd, thickness: thick },
    millis: performance.now() - t0,
  }
}

/**
 * The cut down a slit between two toes, on the flat piece: from the notch at its end (point `at` of the outline) out
 * between the two sides, to where they are far enough apart that the seam allowance no longer fills the slit.
 */
function slitLine(outline: Poly, at: number, SA: number): Poly | null {
  const n = outline.length
  // walk both ways round the outline from the notch, the same length along each side
  const walk = (step: number) => {
    const pts: V2[] = [outline[at]]
    const cum = [0]
    for (let i = 1; i < n / 2; i++) {
      const q = outline[(at + step * i + n * 2) % n]
      cum.push(cum[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]))
      pts.push(q)
    }
    return (s: number): V2 => {
      let i = 1
      while (i < cum.length - 1 && cum[i] < s) i++
      const t = Math.min(1, Math.max(0, (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)))
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    }
  }
  const a = walk(1)
  const b = walk(-1)
  const line: Poly = []
  for (let s = 0; s < 160; s += 2) {
    const qa = a(s)
    const qb = b(s)
    if (Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) > 2 * SA) break
    line.push([(qa[0] + qb[0]) / 2, (qa[1] + qb[1]) / 2])
  }
  return line.length >= 3 ? line : null
}

/** The half glove's fingertip caps: one per toe, round the end of its finger(s), in the plane of the hand. */
export function capPieces(bp: BackPaw, design: HandpawDesign): { toe: ToeId; centre: V3; along: V2; across: V2; half: number }[] {
  if (bp.style !== 'glove') return []
  const fingers = toeFingers(design.pairing)
  return bp.shape.toes.map((t) => {
    const chains = fingers[t.id].map((name) => bp.chains.find((c) => c.name === name)!) as Chain[]
    const tips = chains.map((c) => chainAt(c, c.len - 4))
    const centre = tips.reduce((a, q) => [a[0] + q[0] / tips.length, a[1] + q[1] / tips.length, a[2] + q[2] / tips.length] as V3, [0, 0, 0] as V3)
    const d = chains.reduce((a, c) => [a[0] + c.dir[0], a[1] + c.dir[1]] as V2, [0, 0] as V2)
    const l = Math.hypot(d[0], d[1]) || 1
    const along: V2 = [d[0] / l, d[1] / l]
    const across: V2 = [along[1], -along[0]]
    const spread = tips.length > 1 ? Math.hypot(tips[0][0] - tips[1][0], tips[0][1] - tips[1][1]) / 2 : 0
    const half = spread + Math.max(...chains.map((c) => radiusAt(c, c.len))) + 6
    // the curve's middle reaches the fingertip: the cap's straight edge lies CAP_DEPTH back from it
    const back: V3 = [centre[0] - along[0] * (CAP_DEPTH - 6), centre[1] - along[1] * (CAP_DEPTH - 6), centre[2]]
    return { toe: t.id, centre: back, along, across, half }
  })
}
