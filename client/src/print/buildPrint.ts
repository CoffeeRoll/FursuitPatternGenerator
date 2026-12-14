import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import type { Design } from '../model/design'
import { HeadModel } from '../model/headModel'
import { EarModel } from '../model/earModel'
import { buildRegions } from '../model/regions'
import { HALF_DOMAIN, meshMirrored } from '../render/splitHead'
import { eyeProfile } from '../render/featureGeometry'
import type { Vec3 } from '../geometry/vec'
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
  kind: 'head' | 'jaw' | 'ear' | 'eye'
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
function eyeSolid(model: HeadModel, style: Design['features']['eyeStyle'], flange = 2.5, thickness = 1.6): Solid {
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
    const ear = new EarModel(design.params)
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
        const note = pieces.length > 1 ? 'Glue the ear sections together, then onto the head.' : 'Glue onto the head; the base sits slightly into the surface.'
        parts.push(toPart(slug(pc.name), pc.name, 'ear', world, pc.solid, settings.bed, note))
      }
    }
  }

  // ---- eye lenses
  if (settings.includeEyes) {
    const e = model.eye
    const local = eyeSolid(model, design.features.eyeStyle)
    const toWorld = (p: Vec3): Vec3 => [
      e.center[0] + e.e1[0] * p[0] + e.e2[0] * p[1] + e.normal[0] * p[2],
      e.center[1] + e.e1[1] * p[0] + e.e2[1] * p[1] + e.normal[1] * p[2],
      e.center[2] + e.e1[2] * p[0] + e.e2[2] * p[1] + e.normal[2] * p[2],
    ]
    const worldL = transform(local, toWorld)
    const style = design.features.eyeStyle
    const note =
      style === 'followMe'
        ? 'Follow-me dish: paint the iris inside the dish, glue from behind.'
        : 'Glue in from behind; the flange overlaps the shell.'
    parts.push(toPart('eye-left', 'Eye left', 'eye', worldL, local, settings.bed, note))
    parts.push(toPart('eye-right', 'Eye right', 'eye', mirrorSolidX(worldL), mirrorSolidX(local), settings.bed, note))
  }

  for (const p of parts) {
    if (!p.fits) warnings.push(`${p.name} (${p.size.map((v) => Math.round(v)).join(' × ')} mm) does not fit the build volume.`)
  }
  return { parts, warnings, millis: performance.now() - t0 }
}
