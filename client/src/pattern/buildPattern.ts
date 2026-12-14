import polylabel from 'polylabel'
import type { Polygon, Ring } from 'polygon-clipping'
import type { Design } from '../model/design'
import { HeadModel } from '../model/headModel'
import { EarModel } from '../model/earModel'
import { buildRegions, type HeadRegions, type Region, type Side } from '../model/regions'
import { type Vec3, cross, dot, normalize, sub } from '../geometry/vec'
import { flattenMesh, type FlattenResult } from './flatten'
import { meshPolygon, type ParamSurface, type PieceMesh } from './meshPiece'
import { colorName } from './colorNames'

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
  anchor: [number, number]
  info: string[]
  stats: { area: number; meanStretch: number; maxStretch: number }
}

export interface SeamInfo {
  group: PieceGroup
  label: string
  a: string
  b: string
  length: number
}

export interface PatternResult {
  pieces: PatternPiece[]
  seams: SeamInfo[]
  warnings: string[]
  dimensions: { width: number; height: number; length: number }
  millis: number
}

export interface PatternOptions {
  seamAllowance: number
  quality: 'draft' | 'normal' | 'fine'
}

export const DEFAULT_PATTERN_OPTIONS: PatternOptions = { seamAllowance: 6.35, quality: 'normal' }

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
  opening: (u: number, v: number) => string
  side: Side
}

interface Ghost {
  key: string
  baseKey: string
  surfaceId: string
  group: PieceGroup
  name: string
  rings: Vec3[][]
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

const HEAD_FUR_FLOW: Vec3 = [0, -0.35, -1]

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

// ---------------------------------------------------------------------------

export function buildPattern(design: Design, options: PatternOptions = DEFAULT_PATTERN_OPTIONS): PatternResult {
  const t0 = performance.now()
  const q = QUALITY[options.quality]
  const model = new HeadModel(design.params)
  const regions = buildRegions(model, design)
  const ear = new EarModel(design.params)
  const warnings: string[] = []
  const hs = headSurface(model)

  const headOpening = makeHeadOpeningClassifier(regions)
  const works: Work[] = []
  const ghosts: Ghost[] = []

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

  const addHeadRegions = (list: Region[], group: PieceGroup) => {
    for (const r of list) {
      if (r.side === 'R') continue
      r.geom.forEach((poly, idx) => {
        const res = flatten(hs, poly)
        if (!res) return
        const markingKey = r.marking ? `-${r.marking.id}` : ''
        const suffix = r.geom.length > 1 ? ` (${idx + 1})` : ''
        const key = `${group}:${r.panelId}-${r.side}${markingKey}#${idx}`
        const baseKey = `${group}:${r.panelId}${markingKey}#${idx}`
        const w: Work = {
          key,
          baseKey,
          group,
          surfaceId: 'head',
          name: (group === 'foam' ? r.panelName : r.name) + suffix,
          material: group === 'foam' ? 'Foam' : 'Fur',
          color: group === 'foam' ? '#e8d36a' : r.color,
          quantity: r.side === 'L' ? 2 : 1,
          mirrored: r.side === 'L',
          seamAllowance: group === 'fur' ? options.seamAllowance : 0,
          ...res,
          furDir: group === 'fur' ? () => HEAD_FUR_FLOW : null,
          opening: headOpening,
          side: r.side,
        }
        works.push(w)
        if (r.side === 'L') {
          ghosts.push({
            key: key.replace(`-${r.side}`, '-R'),
            baseKey,
            surfaceId: 'head',
            group,
            name: w.name,
            rings: res.ringPos.map((ring) => ring.map((p) => [-p[0], p[1], p[2]] as Vec3)),
          })
        }
      })
    }
  }

  addHeadRegions(regions.fur, 'fur')
  addHeadRegions(regions.foam, 'foam')

  // ---------------- ears
  const tipMarking = design.markings.find((m) => m.enabled && m.type === 'earTips')
  const tipStart = tipMarking ? 1 - (0.12 + 0.5 * tipMarking.size) : 1
  const innerTips = !!tipMarking && tipMarking.extent >= 0.5
  const earInner: ParamSurface = { eval: (u, v) => ear.inner(u, v), orientation: 1 }
  const earOuter: ParamSurface = { eval: (u, v) => ear.outer(u, v), orientation: -1 }
  const rect = (s0: number, s1: number): Polygon => [
    [
      [-1, s0],
      [1, s0],
      [1, s1],
      [-1, s1],
      [-1, s0],
    ],
  ]
  const earPieces: { surface: ParamSurface; id: string; name: string; color: string; poly: Polygon }[] = []
  if (tipMarking && tipStart < 0.98) {
    earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, tipStart) })
    earPieces.push({ surface: earOuter, id: 'earOuterTip', name: `Ear back · ${tipMarking.name}`, color: tipMarking.color, poly: rect(tipStart, 1) })
    if (innerTips) {
      earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, tipStart) })
      earPieces.push({ surface: earInner, id: 'earInnerTip', name: `Inner ear · ${tipMarking.name}`, color: tipMarking.color, poly: rect(tipStart, 1) })
    } else {
      earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, 1) })
    }
  } else {
    earPieces.push({ surface: earOuter, id: 'earOuter', name: 'Ear back', color: design.colors.earOuter, poly: rect(0, 1) })
    earPieces.push({ surface: earInner, id: 'earInner', name: 'Inner ear', color: design.colors.innerEar, poly: rect(0, 1) })
  }
  for (const ep of earPieces) {
    const res = flatten(ep.surface, ep.poly)
    if (!res) continue
    works.push({
      key: `fur:${ep.id}`,
      baseKey: `fur:${ep.id}`,
      group: 'fur',
      surfaceId: 'ear',
      name: ep.name,
      material: 'Fur',
      color: ep.color,
      quantity: 2,
      mirrored: true,
      seamAllowance: options.seamAllowance,
      ...res,
      furDir: () => [0, 1, 0],
      opening: (_u, v) => (v < 0.02 ? 'Ear base · sew to head' : ''),
      side: 'L',
    })
  }

  // ---------------- templates
  const eyeRes = flatten(hs, [regions.eyes.L])
  if (eyeRes) {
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
    })
  }
  const earInsert = flatten(earInner, rect(0, 0.97))
  if (earInsert) {
    works.push({
      key: 'template:earInsert',
      baseKey: 'template:earInsert',
      group: 'template',
      surfaceId: 'earInsert',
      name: 'Ear insert',
      material: 'Foam / plastic canvas',
      color: '#e8d36a',
      quantity: 2,
      mirrored: true,
      seamAllowance: 0,
      ...earInsert,
      furDir: null,
      opening: () => '',
      side: 'L',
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
      seams.push({ group, label: l, a: ka.name, b: kb.name, length })
    }
    return l
  }

  const pieces: PatternPiece[] = []
  for (const w of works) {
    const idx = index.get(groupSurface(w.group, w.surfaceId))!
    const uv = w.flat.uv
    const P2 = (i: number): [number, number] => [uv[2 * i], uv[2 * i + 1]]
    const notches: PatternNotch[] = []
    const labels: PatternLabel[] = []

    const rings2D: [number, number][][] = []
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
        if (run.neighbor && L < MIN_LETTERED_SEAM) {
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
    const anchor = polylabel([outlineT, ...holesT], 0.5)
    let arrow: PatternPiece['arrow'] = null
    if (dir) {
      const xs = outlineT.map((p) => p[0])
      const ys = outlineT.map((p) => p[1])
      const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
      const length = Math.max(18, Math.min(70, span * 0.45))
      arrow = { x: anchor[0], y: anchor[1] - 8, dx: 0, dy: -1, length }
    }

    const triAreas = w.pm.mesh.triangles.map(([i, j, k]) => {
      const P = w.pm.mesh.positions
      return 0.5 * Math.hypot(...cross(sub(P[j], P[i]), sub(P[k], P[i])))
    })
    const area = triAreas.reduce((s, a) => s + a, 0)
    const maxStretch = percentile(w.flat.triStretch, triAreas, 0.97)
    const cut = w.mirrored ? `Cut ${w.quantity} (mirror pair)` : `Cut ${w.quantity}`
    const info = [cut, `${w.material}: ${colorName(w.color)}`]
    if (w.seamAllowance > 0) info.push(`Seam allowance ${formatMm(w.seamAllowance)} included`)
    if (maxStretch > 0.08) info.push(`Fit: stretch up to ${Math.round(maxStretch * 100)}%`)

    pieces.push({
      id: w.key,
      name: w.name,
      group: w.group,
      material: w.material,
      color: w.color,
      colorName: colorName(w.color),
      quantity: w.quantity,
      mirrored: w.mirrored,
      seamAllowance: w.seamAllowance,
      outline: outlineT,
      holes: holesT,
      notches: notchesT,
      labels: labelsT,
      arrow,
      anchor: [anchor[0], anchor[1]],
      info,
      stats: { area, meanStretch: w.flat.meanDistortion, maxStretch },
    })
    if (maxStretch > 0.15) {
      warnings.push(`${w.name} (${w.group}) needs up to ${Math.round(maxStretch * 100)}% stretch to fit; consider adding a dart or a marking seam.`)
    }
  }

  return {
    pieces,
    seams,
    warnings,
    dimensions: model.dimensions(),
    millis: performance.now() - t0,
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

function makeHeadOpeningClassifier(regions: HeadRegions): (u: number, v: number) => string {
  const candidates: { name: string; ring: Ring }[] = [
    { name: 'Eye opening', ring: regions.eyes.L },
    { name: 'Eye opening', ring: regions.eyes.R },
  ]
  for (const p of regions.nose) candidates.push({ name: 'Nose · glue to nose', ring: p[0] })
  for (const p of regions.neck) candidates.push({ name: 'Neck opening · hem', ring: p[0] })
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
