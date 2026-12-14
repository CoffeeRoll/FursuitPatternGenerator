import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import type { Design } from '../model/design'
import { HeadModel } from '../model/headModel'
import { EarModel } from '../model/earModel'
import { buildRegions } from '../model/regions'
import { HALF_DOMAIN, meshMirrored } from '../render/splitHead'
import { eyeProfile } from '../render/featureGeometry'
import { type Vec3, add, dot, scale } from '../geometry/vec'
import {
  type Solid,
  boundaryLoops,
  bounds,
  capLoops,
  fitsBed,
  isWatertight,
  mirrorSolidX,
  orientOutward,
  signedVolume,
  splitByPlane,
  thicken,
  transform,
  weld,
} from './solid'

export interface PrintSettingsLike {
  wall: number
  bed: [number, number, number]
  split: boolean
  resolution: 'draft' | 'normal' | 'fine'
  inset: number
  includeEars: boolean
  includeEyes: boolean
}

export interface PrintPart {
  id: string
  name: string
  kind: 'head' | 'jaw' | 'ear' | 'eye' | 'socket'
  /** World-space positions for the assembled preview. */
  positions: Float32Array
  /** Positions laid out for printing (minimum corner at the origin, millimetres). */
  printPositions: Float32Array
  indices: Uint32Array
  size: Vec3
  volume: number
  watertight: boolean
  fits: boolean
  note: string
}

export interface PrintResult {
  parts: PrintPart[]
  warnings: string[]
  millis: number
}

const RES = {
  draft: { boundary: 6, interior: 10 },
  normal: { boundary: 4, interior: 6 },
  fine: { boundary: 2.5, interior: 4 },
}

const AXES: { n: Vec3; pos: string; neg: string }[] = [
  { n: [1, 0, 0], pos: 'left', neg: 'right' },
  { n: [0, 1, 0], pos: 'top', neg: 'bottom' },
  { n: [0, 0, 1], pos: 'front', neg: 'back' },
]

/** Split a solid in half along its longest axis until every part fits the bed. */
function fitToBed(s: Solid, name: string, bed: [number, number, number], depth = 0): { solid: Solid; name: string }[] {
  const b = bounds(s)
  if (fitsBed(b.size, bed) || depth >= 5) return [{ solid: s, name }]
  const axis = b.size.indexOf(Math.max(...b.size))
  const mid = (b.min[axis] + b.max[axis]) / 2
  // Cut at the middle; if a degenerate cut leaves a part open, nudge the plane.
  let pos: Solid = s
  let neg: Solid = s
  for (const f of [0, 0.03, -0.03, 0.07, -0.07, 0.12]) {
    ;[pos, neg] = splitByPlane(s, AXES[axis].n, mid + f * b.size[axis])
    if (isWatertight(pos) && isWatertight(neg)) break
  }
  const out: { solid: Solid; name: string }[] = []
  for (const [part, tag] of [
    [pos, AXES[axis].pos],
    [neg, AXES[axis].neg],
  ] as const) {
    if (!part.indices.length) continue
    out.push(...fitToBed(part, `${name} ${tag}`, bed, depth + 1))
  }
  return out
}

function headSurface(model: HeadModel, geomL: MultiPolygon, res: { boundary: number; interior: number }): Solid {
  const m = meshMirrored(model, geomL, res)
  return weld({ positions: m.positions, indices: m.indices }, 1e-3)
}

/** Solid ear in its own frame (base on y = 0). */
function earSolid(ear: EarModel, nw = 24, ns = 30): Solid {
  const positions: number[] = []
  const indices: number[] = []
  const grid = (f: (w: number, s: number) => Vec3, flipped: boolean) => {
    const base = positions.length / 3
    for (let j = 0; j <= ns; j++) {
      for (let i = 0; i <= nw; i++) positions.push(...f(-1 + (2 * i) / nw, j / ns))
    }
    const id = (i: number, j: number) => base + j * (nw + 1) + i
    for (let j = 0; j < ns; j++) {
      for (let i = 0; i < nw; i++) {
        const a = id(i, j)
        const b = id(i + 1, j)
        const c = id(i + 1, j + 1)
        const d = id(i, j + 1)
        if (flipped) indices.push(a, c, b, a, d, c)
        else indices.push(a, b, c, a, c, d)
      }
    }
  }
  grid((w, s) => ear.inner(w, s), false)
  grid((w, s) => ear.outer(w, s), true)
  let s = weld({ positions, indices }, 1e-4)
  s = capLoops(s, boundaryLoops(s), [0, -1, 0])
  return orientOutward(s)
}

/** Eye lens in the eye's frame: x to the outer corner, y up, z out of the face. */
function eyeSolid(model: HeadModel, style: Design['features']['eyeStyle'], flange = LENS_FLANGE, thickness = LENS_THICKNESS): Solid {
  const e = model.eye
  const nt = 72
  const nr = 12
  const rmax = 1 + flange / Math.min(e.a, e.b)
  const positions: number[] = []
  const indices: number[] = []
  const top = (r: number) => eyeProfile(model, style, r) + 1.2
  const bottom = (r: number) => (style === 'followMe' ? top(r) - thickness : -thickness)
  // vertex layout: [top centre, bottom centre, rings: top(nt) bottom(nt)]
  positions.push(0, 0, top(0), 0, 0, bottom(0))
  const ringBase = (j: number) => 2 + (j - 1) * 2 * nt
  for (let j = 1; j <= nr; j++) {
    const r = (rmax * j) / nr
    for (const surf of [top, bottom]) {
      for (let i = 0; i < nt; i++) {
        const [X, Y] = model.eyeShape((2 * Math.PI * i) / nt)
        positions.push(e.a * r * X, e.b * r * Y, surf(r))
      }
    }
  }
  const T = (j: number, i: number) => ringBase(j) + (i % nt)
  const B = (j: number, i: number) => ringBase(j) + nt + (i % nt)
  for (let i = 0; i < nt; i++) {
    indices.push(0, T(1, i), T(1, i + 1))
    indices.push(1, B(1, i + 1), B(1, i))
    for (let j = 1; j < nr; j++) {
      indices.push(T(j, i), T(j + 1, i), T(j + 1, i + 1), T(j, i), T(j + 1, i + 1), T(j, i + 1))
      indices.push(B(j, i), B(j + 1, i + 1), B(j + 1, i), B(j, i), B(j, i + 1), B(j + 1, i + 1))
    }
    // rim
    indices.push(T(nr, i), B(nr, i), B(nr, i + 1), T(nr, i), B(nr, i + 1), T(nr, i + 1))
  }
  return orientOutward({ positions, indices })
}

/** Flange width of the eye lens beyond the eye opening, mm (offset along the eye's short axis). */
const LENS_FLANGE = 2.5
const LENS_THICKNESS = 1.6

/**
 * Socket that holds a follow-me lens behind the eye opening, in the eye's frame
 * (x to the outer corner, y up, z out of the face). It is swept around the eye
 * outline: a thin lip that sits in the opening, a flat seat the lens rim rests
 * on, a short sleeve around the lens, and a flange that follows the inside of
 * the shell so it can be glued there. Returns the solid and the seat height.
 */
function eyeSocketSolid(model: HeadModel, wall: number, inset: number): { solid: Solid; seat: number } {
  const e = model.eye
  const m = Math.min(e.a, e.b)
  const clearance = 0.6 // between the lip and the edge of the opening
  const lip = 1.6
  const plate = 2 // flange thickness under the shell
  const sleeve = 1.8
  const rhoSeat = LENS_FLANGE + 0.4 // inner face of the sleeve
  const rhoOut = rhoSeat + sleeve + 5 // outer edge of the flange
  const nt = 96

  // Height above the eye plane where a line along the eye's axis first meets the
  // fur surface coming from inside the head. With big eyes under a heavy brow the
  // surface can overhang the eye plane, so this is a ray cast, not a projection.
  const surface = (x: number, y: number): { h: number; cos: number } => {
    const base = add(add(e.center, scale(e.e1, x)), scale(e.e2, y))
    const at = (t: number) => add(base, scale(e.normal, t))
    let t0 = -40
    let f0 = model.radialOffset(at(t0))
    let t1 = t0
    for (let step = 0.75; t1 < 60; ) {
      t1 = t0 + step
      const f1 = model.radialOffset(at(t1))
      if (f0 < 0 && f1 >= 0) break
      t0 = t1
      f0 = f1
    }
    for (let it = 0; it < 24; it++) {
      const tm = (t0 + t1) / 2
      if (model.radialOffset(at(tm)) < 0) t0 = tm
      else t1 = tm
    }
    const h = (t0 + t1) / 2
    const hit = model.paramOf(at(h))
    const n = model.normal(hit.z, hit.theta)
    return { h, cos: Math.max(0.5, Math.abs(dot(n, e.normal))) }
  }

  const rhoTop = [rhoOut, rhoOut - 2.5, rhoSeat + sleeve + 1, rhoSeat + sleeve, rhoSeat, LENS_FLANGE / 2, 0, -clearance]
  const rhoAll = [-clearance - lip, ...rhoTop]
  const samples = Array.from({ length: nt }, (_, i) => {
    const [X, Y] = model.eyeShape((2 * Math.PI * i) / nt)
    const h = new Map<number, { outer: number; inner: number }>()
    for (const rho of rhoAll) {
      const s = 1 + rho / m
      const r = surface(e.a * s * X, e.b * s * Y)
      // Inside of the shell (thicken offsets along the surface normal) and a little air
      // for the faceted shell mesh.
      h.set(rho, { outer: r.h - inset - 0.4, inner: r.h - (inset + wall) / r.cos - 0.8 })
    }
    return { X, Y, h }
  })
  let seat = Infinity
  for (const smp of samples) {
    for (const r of rhoTop) if (r <= rhoSeat + sleeve) seat = Math.min(seat, smp.h.get(r)!.inner - plate)
  }
  const back = seat - LENS_THICKNESS - 3

  // Cross-section (rho, z), the same number of points for every angle.
  const section = (smp: (typeof samples)[number]): [number, number][] => {
    const H = (r: number) => smp.h.get(r)!
    const rhoLip = -clearance - lip
    const lipTop = H(rhoLip).outer
    const chamfer = Math.min(seat + clearance + lip, lipTop - 0.5) // keeps the seat overhang short
    const rs = rhoSeat + sleeve
    const under = Math.min(H(rhoOut).inner - plate - (rhoOut - rs), H(rs).inner - plate)
    const pts: [number, number][] = [
      [rhoLip, lipTop],
      [rhoLip, Math.max(chamfer, seat)],
      [0, seat],
      [rhoSeat, seat],
      [rhoSeat, back],
      [rs, back],
      [rs, Math.max(under, back + 1)],
      [rhoOut, H(rhoOut).inner - plate],
    ]
    for (const r of rhoTop) pts.push([r, H(r).inner])
    pts.push([-clearance, H(-clearance).outer])
    return pts
  }

  const positions: number[] = []
  const indices: number[] = []
  let ns = 0
  for (const smp of samples) {
    const sec = section(smp)
    ns = sec.length
    for (const [rho, z] of sec) {
      const s = 1 + rho / m
      positions.push(e.a * s * smp.X, e.b * s * smp.Y, z)
    }
  }
  const V = (i: number, k: number) => (i % nt) * ns + (k % ns)
  for (let i = 0; i < nt; i++) {
    for (let k = 0; k < ns; k++) {
      indices.push(V(i, k), V(i + 1, k), V(i + 1, k + 1), V(i, k), V(i + 1, k + 1), V(i, k + 1))
    }
  }
  return { solid: orientOutward({ positions, indices }), seat }
}

function toPart(
  id: string,
  name: string,
  kind: PrintPart['kind'],
  world: Solid,
  print: Solid,
  bed: [number, number, number],
  note: string,
): PrintPart {
  const b = bounds(print)
  const printPositions = new Float32Array(print.positions.length)
  for (let i = 0; i < print.positions.length; i += 3) {
    printPositions[i] = print.positions[i] - b.min[0]
    printPositions[i + 1] = print.positions[i + 1] - b.min[1]
    printPositions[i + 2] = print.positions[i + 2] - b.min[2]
  }
  return {
    id,
    name,
    kind,
    positions: new Float32Array(world.positions),
    printPositions,
    indices: new Uint32Array(print.indices),
    size: b.size,
    volume: Math.abs(signedVolume(print)),
    watertight: isWatertight(print),
    fits: fitsBed(b.size, bed, 0),
    note,
  }
}

export function buildPrint(design: Design, settings: PrintSettingsLike): PrintResult {
  const t0 = performance.now()
  const warnings: string[] = []
  const model = new HeadModel(design.params)
  const regions = buildRegions(model, design)
  const res = RES[settings.resolution]
  const wall = Math.max(0.8, settings.wall)
  const parts: PrintPart[] = []
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  // ---- head shell (minus eye, neck and moving-jaw openings)
  const holes: MultiPolygon = polygonClipping.union(
    [regions.eyes.L],
    ...(regions.neck.length ? [regions.neck] : []),
    ...(regions.jaw ? [[regions.jaw.L] as MultiPolygon] : []),
  )
  const geomL = polygonClipping.difference(HALF_DOMAIN, holes)
  const shell = thicken(headSurface(model, geomL, res), wall, settings.inset)
  if (!isWatertight(shell)) warnings.push('The head shell is not perfectly closed; most slicers will repair it automatically.')

  const halves: { solid: Solid; name: string }[] = settings.split
    ? (() => {
        const [l, r] = splitByPlane(shell, [1, 0, 0], 0)
        return [
          { solid: l, name: 'Head left' },
          { solid: r, name: 'Head right' },
        ]
      })()
    : [{ solid: shell, name: 'Head' }]
  for (const h of halves) {
    for (const p of fitToBed(h.solid, h.name, settings.bed)) {
      parts.push(toPart(slug(p.name), p.name, 'head', p.solid, p.solid, settings.bed, 'Glue neighbouring parts edge to edge; reinforce seams inside.'))
    }
  }

  // ---- moving jaw
  if (regions.jaw) {
    const jaw = thicken(headSurface(model, [regions.jaw.L], res), wall, settings.inset)
    for (const p of fitToBed(jaw, 'Lower jaw', settings.bed)) {
      parts.push(
        toPart(slug(p.name), p.name, 'jaw', p.solid, p.solid, settings.bed, `Hinge ${Math.round(design.params.jawHingeBack)} mm behind the mouth corners (bolt, rivet or elastic).`),
      )
    }
  }

  // ---- ears: solid, printed standing on their base
  if (settings.includeEars) {
    // The base is shaped to the head's curve so the ear seats on it with no gap.
    const ear = new EarModel(design.params).fitTo(model)
    const local = earSolid(ear)
    const T = ear.transform(model)
    const upright = ([x, y, z]: Vec3): Vec3 => [x, -z, y]
    const fromUpright = ([x, y, z]: Vec3): Vec3 => [x, z, -y]
    for (const side of ['left', 'right'] as const) {
      const sideLocal = side === 'left' ? local : mirrorSolidX(local)
      const toWorld = (p: Vec3): Vec3 => {
        const q = fromUpright(p)
        if (side === 'left') return T(q)
        const w = T([-q[0], q[1], q[2]])
        return [-w[0], w[1], w[2]]
      }
      const pieces = fitToBed(transform(sideLocal, upright), `Ear ${side}`, settings.bed)
      for (const pc of pieces) {
        const world = transform(pc.solid, toWorld)
        const note = pieces.length > 1 ? 'Glue the ear sections together, then onto the head.' : 'Glue onto the head: the base is curved to match it (print with supports under the base).'
        parts.push(toPart(slug(pc.name), pc.name, 'ear', world, pc.solid, settings.bed, note))
      }
    }
  }

  // ---- eye lenses (and sockets that hold follow-me lenses)
  if (settings.includeEyes) {
    const e = model.eye
    const style = design.features.eyeStyle
    const socket = style === 'followMe' ? eyeSocketSolid(model, wall, settings.inset) : null
    const frame =
      (lift: number) =>
      (p: Vec3): Vec3 => {
        const z = p[2] + lift
        return [
          e.center[0] + e.e1[0] * p[0] + e.e2[0] * p[1] + e.normal[0] * z,
          e.center[1] + e.e1[1] * p[0] + e.e2[1] * p[1] + e.normal[1] * z,
          e.center[2] + e.e1[2] * p[0] + e.e2[2] * p[1] + e.normal[2] * z,
        ]
      }
    const local = eyeSolid(model, style)
    // A socketed lens sits on the socket's seat, behind the shell.
    const worldL = transform(local, frame(socket ? socket.seat : 0))
    const note = socket
      ? 'Follow-me dish: paint the iris inside the dish, then glue its rim onto the seat of the eye socket.'
      : style === 'followMe'
        ? 'Follow-me dish: paint the iris inside the dish, glue from behind.'
        : 'Glue in from behind; the flange overlaps the shell.'
    parts.push(toPart('eye-left', 'Eye left', 'eye', worldL, local, settings.bed, note))
    parts.push(toPart('eye-right', 'Eye right', 'eye', mirrorSolidX(worldL), mirrorSolidX(local), settings.bed, note))
    if (socket) {
      const worldS = transform(socket.solid, frame(0))
      const sNote =
        'Print standing on the sleeve end. Push the lip into the eye opening from behind and glue the flange to the inside of the shell.'
      parts.push(toPart('eye-socket-left', 'Eye socket left', 'socket', worldS, socket.solid, settings.bed, sNote))
      parts.push(toPart('eye-socket-right', 'Eye socket right', 'socket', mirrorSolidX(worldS), mirrorSolidX(socket.solid), settings.bed, sNote))
    }
  }

  for (const p of parts) {
    if (!p.fits) warnings.push(`${p.name} (${p.size.map((v) => Math.round(v)).join(' × ')} mm) does not fit the build volume.`)
  }
  return { parts, warnings, millis: performance.now() - t0 }
}
