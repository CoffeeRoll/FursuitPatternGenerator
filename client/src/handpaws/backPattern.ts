import type { Polygon } from 'polygon-clipping'
import type { PatternLabel, PatternNotch, SeamInfo } from '../pattern/buildPattern'
import { flattenMesh } from '../pattern/flatten'
import { meshPolygon, type PieceMesh } from '../pattern/meshPiece'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { liningColor, toeColor, toeFingers, toeName, type HandpawDesign, type ToeId } from './design'
import { backPaw, chainAt, radiusAt, type BackPaw, type Chain } from './backPaw'
import { evalPaw, toeField, toeReach, type V2, type V3 } from './shape'
import { ccw, contourGrid, finish, midpoint, pathLength, signedArea, tagRuns, thin, type Draft, type HandpawPattern, type HandpawPatternOptions } from './pattern'

/**
 * The pattern for a paw worn on the back of the hand: the back (split at the toes when the toe fur has its own
 * colour), flattened from the paw's top, and a lining flattened from its underside, which lies on the hand. The two
 * are sewn together round their edge and turned. The loops paw's lining is marked where the finger loops and the
 * straps go; the half glove's where the fingertip caps go, and the caps are pieces of their own.
 */

type Poly = V2[]

const GRID = 0.8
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
    if (evalPaw(p, x, y, lo, true).d >= 0) return lo
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2
      if (evalPaw(p, x, y, m, true).d < 0) lo = m
      else hi = m
    }
    return lo
  }
  // the footprint, where the paw stands above the lining, and the toe fur's patch, on a grid
  const side = Math.max(p.bodyWidth / 2, ...p.toes.map((t) => Math.abs(t.x) + toeReach(t)[0])) + 8
  const lo: V2 = [-side, bp.wristEnd - 3]
  const nx = Math.ceil((2 * side) / GRID) + 1
  const ny = Math.ceil((p.hi[1] + 6 - lo[1]) / GRID) + 1
  const footAt = (x: number, y: number) => Math.max(evalPaw(p, x, y, bp.underside(x, y) + EDGE, true).d, bp.wristEnd - y)
  const F = new Float64Array(nx * ny)
  const T = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = lo[0] + i * GRID
      const y = lo[1] + j * GRID
      const k = i + nx * j
      F[k] = footAt(x, y)
      if (split) T[k] = F[k] > 3 ? 1 : toeField(p, x, y, false)
    }
  const outlineOf = (combine: (k: number) => number): Poly | null => {
    const g = new Float64Array(nx * ny)
    for (let k = 0; k < g.length; k++) g[k] = combine(k)
    const loops = contourGrid(g, nx, ny, lo, GRID)
    return loops.length ? ccw(thin(loops[0], 1.2)) : null
  }
  const footprint = outlineOf((k) => F[k])!

  // seams: round the edge, one letter for each back piece where it meets the lining; then the toe line
  const backParts = split
    ? [
        { id: 'paw-back', name: 'Back', color: design.colors.fur, sign: -1 },
        { id: 'paw-back-toes', name: 'Back toes', color: toeColor(design), sign: 1 },
      ]
    : [{ id: 'paw-back', name: 'Back', color: design.colors.fur, sign: 0 }]
  let next = 0
  const letter = () => String.fromCharCode(65 + next++)
  const RIM = new Map(backParts.map((b) => [b.id, letter()]))
  const TOES = split ? letter() : ''
  const ownerAt = (x: number, y: number) => (split && toeField(p, x, y, false) < 0 ? backParts[1] : backParts[0])
  const edgeLength = new Map<string, number>()
  const addEdge = (l: string, id: string, len: number) => edgeLength.set(`${l} ${id}`, (edgeLength.get(`${l} ${id}`) ?? 0) + len)

  // notches: between the toes on the edge, across each toe on the toe line, the middle of the wrist end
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
  const valleys: V2[] = []
  for (let k = 0; k < p.toes.length - 1; k++) {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const dx = a.dir[0] + b.dir[0]
    const dy = a.dir[1] + b.dir[1]
    const l = Math.hypot(dx, dy)
    valleys.push(marchOut([(a.x + b.x) / 2, (a.y + b.y) / 2], [dx / l, dy / l]))
  }
  const toeNotches: V2[] = []
  if (split)
    for (const t of p.toes)
      for (let s = -t.r * 2; s < t.r * 2; s += 0.25) {
        const q: V2 = [t.x + t.dir[0] * s, t.y + t.dir[1] * s]
        if (toeField(p, q[0], q[1], false) < 0) {
          if (footAt(q[0], q[1]) < 0) toeNotches.push(q)
          break
        }
      }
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
    edgeTag: (q: V2) => string,
    extra: (f: Flat, labels: PatternLabel[], guides: Poly[], info: string[], notchAt: (q: V2) => void) => void,
    base: Omit<Draft, 'id' | 'name' | 'outline' | 'notches' | 'labels' | 'guides' | 'info'> & { info: string[] },
  ) => {
    const labels: PatternLabel[] = []
    const notches: PatternNotch[] = []
    const guides: Poly[] = []
    const info = [...base.info]
    const n = f.outline.length
    const normalAt = (i: number): V2 => {
      const a = f.outline[(i + n - 1) % n]
      const b = f.outline[(i + 1) % n]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      // outward, for an anticlockwise outline
      return [dy / l, -dx / l]
    }
    const notchAt = (q: V2) => {
      let best = -1
      let bd = 2.5
      f.param.forEach((v, i) => {
        const d = Math.hypot(v[0] - q[0], v[1] - q[1])
        if (d < bd) {
          bd = d
          best = i
        }
      })
      if (best < 0) return
      const nn = normalAt(best)
      notches.push({ x: f.outline[best][0], y: f.outline[best][1], nx: nn[0], ny: nn[1] })
    }
    // the edge's seams, by the tag of each point (found in the plane of the hand), measured on the flat piece
    const tags = f.param.map(edgeTag)
    for (const run of tagRuns(
      f.outline.map((_, i) => [i, 0] as V2),
      ([i]) => tags[i],
    )) {
      const pts = run.pts.map(([i]) => f.outline[i])
      const len = pathLength(pts, false)
      if (len < 10 || !run.tag) continue
      addEdge(run.tag, id, len)
      if (len > 25) {
        const mid = midpoint(pts)
        const nn = normalAt(run.pts[Math.floor(run.pts.length / 2)][0])
        labels.push({ x: mid[0] - nn[0] * 7, y: mid[1] - nn[1] * 7, text: run.tag, size: 9 })
      }
    }
    for (const v of valleys) notchAt(v)
    extra(f, labels, guides, info, notchAt)
    drafts.push({ ...base, id, name, outline: f.outline, notches, labels, guides, info })
  }

  // the back, from the paw's top: flattened whole, then cut at the toe line, so both sides of the toe seam match
  const rimTag = (q: V2) => RIM.get(ownerAt(q[0], q[1]).id)!
  const whole = flatten(top, footprint)
  for (const part of backParts) {
    const poly = split ? outlineOf((k) => Math.max(F[k], part.sign * T[k])) : footprint
    if (!poly || Math.abs(signedArea(poly)) < 200) continue
    const f: Flat = split ? { param: poly, outline: poly.map(whole.map), map: whole.map } : whole
    makePiece(
      part.id,
      part.name,
      f,
      (q) => {
        if (!split) return rimTag(q)
        // on the toe line, or on the edge (where the paw is thin)
        const t = Math.abs(toeField(p, q[0], q[1], false))
        return t < 0.8 && footAt(q[0], q[1]) < -0.5 ? TOES : rimTag(q)
      },
      (f, labels, guides, info, notchAt) => {
        for (const q of toeNotches) notchAt(q)
        if (part.id === 'paw-back') notchAt(wristMid)
        if (design.claws) {
          let any = false
          for (const t of p.toes) {
            const tip = marchOut([t.x, t.y], t.dir)
            const c: V2 = [tip[0] - t.dir[0] * 5, tip[1] - t.dir[1] * 5]
            // on the toe piece, when the toes are cut separately
            if (split && toeField(p, c[0], c[1], false) < 0 !== (part.id === 'paw-back-toes')) continue
            guides.push(ring(f.map(c), 2.5))
            any = true
          }
          if (any) info.push('Small circles: where the claws go')
        }
        void labels
      },
      { material: 'Faux fur', color: part.color, quantity: 2, mirrored: true, napUp: true, info: [`Faux fur: ${colorName(part.color)} · ${pileText(design.pile)}`] },
    )
  }

  // the lining, from the underside, with the loops and straps (or the caps) marked
  const lining = liningColor(design)
  const capsOf = capPieces(bp, design)
  makePiece(
    'paw-lining',
    'Lining',
    flatten((x, y) => bp.underside(x, y), footprint),
    rimTag,
    (f, labels, guides, info, notchAt) => {
      notchAt(wristMid)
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

  // the seam key
  const seams: SeamInfo[] = []
  const len = (l: string, id: string) => Math.round(edgeLength.get(`${l} ${id}`) ?? 0)
  for (const b of backParts) {
    const l = RIM.get(b.id)!
    if (edgeLength.has(`${l} ${b.id}`)) seams.push({ group: 'fur', label: l, a: b.name, b: 'Lining', ids: [b.id, 'paw-lining'], length: len(l, 'paw-lining') })
  }
  if (TOES) seams.push({ group: 'fur', label: TOES, a: 'Back', b: 'Back toes', ids: ['paw-back', 'paw-back-toes'], length: len(TOES, 'paw-back') })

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

/** How far a fingertip cap reaches back from the end of the finger (mm). */
const CAP_DEPTH = 16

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
