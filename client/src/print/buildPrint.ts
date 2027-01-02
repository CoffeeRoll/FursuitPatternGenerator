import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import { earParamsFor, type Design } from '../model/design'
import type { HeadBase } from '../model/headBase'
import { buildAddOns } from '../model/addOns'
import { designHead, hasAddedDetails } from '../model/designHead'
import { addOnSolid } from './addOnParts'
import { EarModel } from '../model/earModel'
import { buildRegions } from '../model/regions'
import { HALF_DOMAIN, meshMirrored } from '../render/splitHead'
import { eyeProfile } from '../render/featureGeometry'
import { RHO_HOLE, RHO_PLATE, RHO_TUBE, RHO_WALL, SOCKET, SOCKET_SEGMENTS, eyeOutlineXY, eyeSurfaceHeight, followMeEye } from '../model/followMe'
import type { Vec3 } from '../geometry/vec'
import { buildJawHinge, type JawHingeKind } from './jawHinge'
import { smoothSurface, smoothingParams, type SmoothParams, type SmoothingLevel } from './smooth'
import { selfIntersections } from './intersect'
import {
  type Solid,
  boundaryLoops,
  bounds,
  capLoops,
  fitsBed,
  isWatertight,
  shellFaults,
  merge,
  mirrorSolidX,
  orientOutward,
  signedVolume,
  splitByPlane,
  dropSlivers,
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
  /** Moving jaw: hinge it with M5 bolts, or with printed pins and caps (no hardware). */
  jawHinge?: JawHingeKind
  /**
   * Remesh the head and jaw shells finely and smooth them before they are thickened (openings, the centre
   * line and the wall are kept). Missing means off: the parts as they were before the option.
   */
  smoothing?: SmoothingLevel
}

export interface PrintPart {
  id: string
  name: string
  kind: 'head' | 'jaw' | 'ear' | 'eye' | 'socket' | 'hinge' | 'addon'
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

/** A head or jaw shell the safety net printed without smoothing, and why (in the words of its warning). */
export interface SmoothingSkip {
  part: 'head' | 'lower jaw'
  why: string
}

export interface PrintResult {
  parts: PrintPart[]
  warnings: string[]
  /** The head and jaw shells printed without smoothing although smoothing was on (each also has a warning). */
  unsmoothed: SmoothingSkip[]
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

/**
 * Split a solid in half along its longest axis until every part fits the bed. `extras` are solids
 * fixed to it (the jaw hinge's bosses and arms, which overlap its wall): they are cut by the same
 * planes and merged into the part they end up in.
 */
function fitToBed(s: Solid, name: string, bed: [number, number, number], extras: Solid[] = [], depth = 0): { solid: Solid; name: string }[] {
  const whole = extras.length ? merge(s, ...extras) : s
  const b = bounds(whole)
  if (fitsBed(b.size, bed) || depth >= 5) return [{ solid: whole, name }]
  const axis = b.size.indexOf(Math.max(...b.size))
  const mid = (b.min[axis] + b.max[axis]) / 2
  // Cut at the middle; if a degenerate cut leaves a part open, nudge the plane.
  let pos: Solid = s
  let neg: Solid = s
  let d = mid
  for (const f of [0, 0.03, -0.03, 0.07, -0.07, 0.12]) {
    d = mid + f * b.size[axis]
    ;[pos, neg] = splitByPlane(s, AXES[axis].n, d)
    if (isWatertight(pos) && isWatertight(neg)) break
  }
  const xPos: Solid[] = []
  const xNeg: Solid[] = []
  for (const e of extras) {
    const eb = bounds(e)
    if (eb.min[axis] >= d) xPos.push(e)
    else if (eb.max[axis] <= d) xNeg.push(e)
    else {
      const [p, n] = splitByPlane(e, AXES[axis].n, d)
      if (p.indices.length) xPos.push(p)
      if (n.indices.length) xNeg.push(n)
    }
  }
  const out: { solid: Solid; name: string }[] = []
  for (const [part, tag, ex] of [
    [pos, AXES[axis].pos, xPos],
    [neg, AXES[axis].neg, xNeg],
  ] as const) {
    if (!part.indices.length) continue
    out.push(...fitToBed(part, `${name} ${tag}`, bed, ex, depth + 1))
  }
  return out
}

/**
 * The open head (or jaw) surface and the wall's offset direction per vertex (as thicken takes it); smoothed, also the
 * least wall per vertex (the unsmoothed shell's at the same spot).
 */
function headSurface(
  model: HeadBase,
  geomL: MultiPolygon,
  res: { boundary: number; interior: number },
  smooth: SmoothParams | null,
): { solid: Solid; offset: number | Float64Array; wallFloor?: (wall: number, inset: number) => (x: number, y: number, z: number) => number } {
  if (smooth) return smoothSurface(model, geomL, res, smooth)
  const m = meshMirrored(model, geomL, res)
  return { solid: weld({ positions: m.positions, indices: m.indices }, 1e-3), offset: 4 }
}

/** How many more inner triangles turned over (beside the openings, and away from them) and how many more flattened
 * triangles than the unsmoothed shell's a smoothed shell may have (see shellOf). */
const TURNED_MARGIN = 4
const DEGENERATE_MARGIN = 4

/**
 * The head (or jaw) shell, thickened. Smoothed, it is checked against the shell built without smoothing, and that
 * one is used instead, with a warning, if the smoothed one is not closed, if its wall is anywhere more than .05 mm
 * thinner than that one's at the same spot, if more of its inner triangles are turned over (inside out against their
 * outer twins, beside the openings or away from them) or have next to no area, beyond TURNED_MARGIN and
 * DEGENERATE_MARGIN (two mirrored pairs; the store-default sweep never needs more than one), if its triangles cross
 * each other more often (beyond a few pairs where the finer mesh meets the same crossing beside an opening), or if
 * the smoother gives up (a folded model surface): smoothing never exports a worse part.
 */
function shellOf(
  model: HeadBase,
  geomL: MultiPolygon,
  res: { boundary: number; interior: number },
  smooth: SmoothParams | null,
  wall: number,
  inset: number,
  what: SmoothingSkip['part'],
  warnings: string[],
  unsmoothed: SmoothingSkip[],
): { solid: Solid; plain: Solid | null } {
  const plain = headSurface(model, geomL, res, null)
  const off = thicken(plain.solid, wall, inset, plain.offset)
  if (!smooth) return { solid: off, plain: null }
  let why: string
  try {
    const s = headSurface(model, geomL, res, smooth)
    const sm = thicken(s.solid, wall, inset, s.offset, s.wallFloor?.(wall, inset))
    const f = shellFaults(s.solid, sm)
    const fOff = shellFaults(plain.solid, off)
    if (!isWatertight(sm)) why = 'the smoothed shell did not close'
    else if (sm.thinner) why = 'the smoothed wall came out thinner'
    else if (f.away > fOff.away + TURNED_MARGIN || f.beside > fOff.beside + TURNED_MARGIN) why = 'parts of the smoothed inner wall turned inside out'
    else if (f.degenerate > fOff.degenerate + DEGENERATE_MARGIN) why = 'the smoothed shell had flattened triangles'
    else if (selfIntersections(sm.positions, sm.indices) > selfIntersections(off.positions, off.indices) + 8) why = 'the smoothed shell crossed itself'
    else return { solid: sm, plain: off }
  } catch {
    why = 'the shape folds too tightly there to smooth'
  }
  skip(what, why, warnings, unsmoothed)
  return { solid: off, plain: null }
}

/** Records that the safety net printed the head or jaw without smoothing: a warning, and a line in the ZIP's README. */
function skip(part: SmoothingSkip['part'], why: string, warnings: string[], unsmoothed: SmoothingSkip[]): void {
  warnings.push(`Smoothing was skipped for the ${part} (${why}), so it is printed as without smoothing.`)
  unsmoothed.push({ part, why })
}

/**
 * The parts cut from a shell. When the shell is the smoothed one and a cut leaves more parts open than the same cuts
 * of the shell built without smoothing, those parts are used instead, with a warning (the second half of the safety
 * net in shellOf). The plain shell is only cut when a smoothed part is open.
 */
function cutParts(
  shell: { solid: Solid; plain: Solid | null },
  cut: (s: Solid) => { solid: Solid; name: string }[],
  what: SmoothingSkip['part'],
  warnings: string[],
  unsmoothed: SmoothingSkip[],
): { solid: Solid; parts: { solid: Solid; name: string }[] } {
  if (!shell.plain) return { solid: shell.solid, parts: cut(shell.solid) }
  // (the smoothed shell's cuts can leave zero-area triangles where the plane passes a fine mesh's vertices)
  const parts = cut(shell.solid).map((p) => ({ ...p, solid: dropSlivers(p.solid) }))
  const open = (ps: { solid: Solid }[]) => ps.filter((p) => !isWatertight(p.solid)).length
  const n = open(parts)
  if (n === 0) return { solid: shell.solid, parts }
  const plain = cut(shell.plain)
  if (n <= open(plain)) return { solid: shell.solid, parts }
  skip(what, 'a cut part did not close', warnings, unsmoothed)
  return { solid: shell.plain, parts: plain }
}

/** How many times finer the ears' grid is when smoothing is on. */
const EAR_FINER = 3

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
function eyeSolid(model: HeadBase, style: Design['features']['eyeStyle'], flange = LENS_FLANGE, thickness = LENS_THICKNESS): Solid {
  const e = model.eye
  const nt = 72
  const nr = 12
  // A follow-me eye is a flat plate glued over the back of its socket.
  const followMe = style === 'followMe'
  const rmax = 1 + (followMe ? RHO_PLATE : flange) / Math.min(e.a, e.b)
  const positions: number[] = []
  const indices: number[] = []
  const top = (r: number) => (followMe ? 0 : eyeProfile(model, style, r) + 1.2)
  const bottom = (_r: number) => (followMe ? -SOCKET.plate : -thickness)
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
 * Follow-me eye socket, in the eye's frame (x to the outer corner, y up, z out of the face),
 * swept around the eye outline. A tube passes through the eye opening, its front edge flush with
 * the outside of the base, and runs back to an end wall `followMeDepth` mm behind the opening.
 * The flat eye is glued over the back of the end wall and shows through its hole. When the eye
 * sits deep enough behind the shell, a flange around the tube is glued to the inside of the head;
 * otherwise (a thick foam wall) the tube is glued into the opening.
 */
function eyeSocketSolid(model: HeadBase, wall: number, inset: number): { solid: Solid; zEye: number; flange: boolean; depth: number } {
  const nt = SOCKET_SEGMENTS
  // Distances out from the tube (every mm) where the inside of the shell is sampled for the flange.
  const offs = Array.from({ length: SOCKET.flangeReach + 1 }, (_, k) => k)
  const samples = Array.from({ length: nt }, (_, i) => {
    const t = (2 * Math.PI * i) / nt
    const at = (rho: number) => {
      const [x, y] = eyeOutlineXY(model, t, rho)
      const r = eyeSurfaceHeight(model, x, y)
      // Outside and inside of the shell (thicken offsets along the surface normal), with a
      // little air for the faceted shell mesh.
      return { outer: r.h - inset - 0.4, inner: r.h - (inset + wall) / r.cos - 0.8 }
    }
    return { t, wall: at(RHO_WALL), shell: offs.map((o) => at(RHO_TUBE + o)) }
  })
  const fm = followMeEye(model)
  // The tube needs some length in front of the end wall, even under a deep inset.
  let front = Infinity
  for (const smp of samples) front = Math.min(front, smp.wall.outer)
  const zEye = Math.min(fm.zEye, front - SOCKET.endWall - 2)
  // The flange follows the inside of the shell as far out as it stays in front of the end
  // wall; where the face falls away (usually the outer corner) it narrows, down to nothing.
  const floor = zEye + 0.5
  const widths = samples.map((smp) => {
    let w = -1
    for (let k = 0; k < offs.length && smp.shell[k].inner - SOCKET.flange >= floor; k++) w = offs[k]
    return Math.max(0, w)
  })
  const flange = widths.reduce((a, b) => a + b, 0) / nt >= 2
  const inner = (shell: { inner: number }[], o: number) => {
    const k = Math.min(offs.length - 2, Math.floor(o))
    return shell[k].inner + (shell[k + 1].inner - shell[k].inner) * (o - k)
  }

  // Cross-section (rho, z), the same number of points for every angle.
  const section = (smp: (typeof samples)[number], w: number): [number, number][] => {
    const ledge = zEye + SOCKET.endWall
    const pts: [number, number][] = [
      [RHO_WALL, smp.wall.outer],
      [RHO_WALL, ledge],
      [RHO_HOLE, ledge],
      [RHO_HOLE, zEye],
      [RHO_TUBE, zEye],
    ]
    if (flange) {
      // 45-degree underside so the flange prints without supports; z never decreases
      // along the tube so a zero-width flange folds flat onto it.
      const under = Math.max(floor, inner(smp.shell, w) - SOCKET.flange)
      const start = Math.max(floor, under - w)
      pts.push([RHO_TUBE, start], [RHO_TUBE + w, under])
      for (const f of [1, 2 / 3, 1 / 3, 0]) pts.push([RHO_TUBE + w * f, Math.max(under, inner(smp.shell, w * f))])
    }
    pts.push([RHO_TUBE, smp.shell[0].outer])
    return pts
  }

  const positions: number[] = []
  const indices: number[] = []
  let ns = 0
  samples.forEach((smp, i) => {
    const sec = section(smp, widths[i])
    ns = sec.length
    for (const [rho, z] of sec) {
      const [x, y] = eyeOutlineXY(model, smp.t, rho)
      positions.push(x, y, z)
    }
  })
  const V = (i: number, k: number) => (i % nt) * ns + (k % ns)
  for (let i = 0; i < nt; i++) {
    for (let k = 0; k < ns; k++) {
      indices.push(V(i, k), V(i + 1, k), V(i + 1, k + 1), V(i, k), V(i + 1, k + 1), V(i, k + 1))
    }
  }
  return { solid: orientOutward({ positions, indices }), zEye, flange, depth: fm.zEye + model.p.followMeDepth - zEye }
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
  const unsmoothed: SmoothingSkip[] = []
  // The printed shell is the base's own surface: details added on top of it are not printed with it.
  const model = designHead(design, undefined, 'base')
  const regions = buildRegions(model, design)
  const res = RES[settings.resolution]
  const smooth = smoothingParams(settings.smoothing, settings.resolution)
  const wall = Math.max(0.8, settings.wall)
  const parts: PrintPart[] = []
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

  // ---- moving jaw hinge: arms on the jaw, bosses inside the cheeks, a hole through each
  const hingeKind: JawHingeKind = settings.jawHinge ?? 'bolt'
  const hinge = regions.jaw ? buildJawHinge(model, regions, wall, settings.inset) : null
  if (hinge && hinge.clearance < 1) warnings.push(`The jaw arms come within ${hinge.clearance.toFixed(1)} mm of the cheeks when the jaw opens.`)
  if (hinge && hinge.bond < 8)
    warnings.push(
      `The lower jaw is shallow at the sides, so each hinge arm joins it over only about ${Math.round(hinge.bond)} mm. Brace the joints (epoxy, or a glued printed strip), or lengthen the muzzle for a stronger jaw.`,
    )

  // ---- head shell (minus eye, neck and moving-jaw openings, and the hinge holes)
  const holes: MultiPolygon = polygonClipping.union(
    [regions.eyes.L],
    ...(regions.neck.length ? [regions.neck] : []),
    ...(regions.hood.length ? [regions.hood] : []),
    ...(regions.jaw ? [[regions.jaw.L] as MultiPolygon] : []),
    ...(hinge ? [[[hinge.shellHole]] as MultiPolygon] : []),
  )
  const geomL = polygonClipping.difference(HALF_DOMAIN, holes)
  const bosses = hinge ? [hinge.boss, mirrorSolidX(hinge.boss)] : []
  const cutHead = (shell: Solid): { solid: Solid; name: string }[] => {
    const halves: { solid: Solid; name: string }[] = settings.split
      ? (() => {
          const [l, r] = splitByPlane(shell, [1, 0, 0], 0)
          return [
            { solid: l, name: 'Head left' },
            { solid: r, name: 'Head right' },
          ]
        })()
      : [{ solid: shell, name: 'Head' }]
    return halves.flatMap((h) => {
      // Each half takes the boss on its side.
      const mine = bosses.filter((b) => {
        const bb = bounds(b)
        const hb = bounds(h.solid)
        const cx = (bb.min[0] + bb.max[0]) / 2
        return cx >= hb.min[0] && cx <= hb.max[0]
      })
      return fitToBed(h.solid, h.name, settings.bed, mine)
    })
  }
  const shell = shellOf(model, geomL, res, smooth, wall, settings.inset, 'head', warnings, unsmoothed)
  const head = cutParts(shell, cutHead, 'head', warnings, unsmoothed)
  if (!isWatertight(head.solid)) warnings.push('The head shell is not perfectly closed; most slicers will repair it automatically.')
  for (const p of head.parts) {
    parts.push(toPart(slug(p.name), p.name, 'head', p.solid, p.solid, settings.bed, 'Glue neighbouring parts edge to edge; reinforce seams inside.'))
  }

  // ---- moving jaw, with its hinge arms
  if (regions.jaw && hinge) {
    const jaw = shellOf(model, [regions.jaw.L], res, smooth, wall, settings.inset, 'lower jaw', warnings, unsmoothed)
    const hingeNote =
      hingeKind === 'bolt'
        ? `Hinge: an M5 × ${hinge.boltLength} mm bolt each side (button head), from outside through the head, the boss, a washer and the jaw arm, then a washer and a nyloc nut. Snug, so the jaw still swings.`
        : 'Hinge: printed pins. Push a pin in from outside through the head and the jaw arm on each side, then press a pin cap onto its end.'
    const arms = [hinge.arm, mirrorSolidX(hinge.arm)]
    const cutJaw = (s: Solid) => fitToBed(s, 'Lower jaw', settings.bed, arms)
    for (const p of cutParts(jaw, cutJaw, 'lower jaw', warnings, unsmoothed).parts) {
      parts.push(toPart(slug(p.name), p.name, 'jaw', p.solid, p.solid, settings.bed, `The arms print with the jaw. ${hingeNote}`))
    }
    if (hingeKind === 'pins') {
      const pinNote = 'Print standing on its head. Good for test fits; for regular wear, M5 bolts are stronger (Jaw hinge: Bolts).'
      const capNote = 'Print open side up. Presses onto the end of the pin; a drop of superglue makes it permanent.'
      parts.push(toPart('hinge-pin-left', 'Hinge pin left', 'hinge', hinge.pin.world, hinge.pin.local, settings.bed, pinNote))
      parts.push(toPart('hinge-pin-right', 'Hinge pin right', 'hinge', mirrorSolidX(hinge.pin.world), hinge.pin.local, settings.bed, pinNote))
      parts.push(toPart('pin-cap-left', 'Pin cap left', 'hinge', hinge.cap.world, hinge.cap.local, settings.bed, capNote))
      parts.push(toPart('pin-cap-right', 'Pin cap right', 'hinge', mirrorSolidX(hinge.cap.world), hinge.cap.local, settings.bed, capNote))
    }
  }

  // ---- ears: solid, printed standing on their base
  // A head with no ears (a bird's) has no ear parts.
  if (settings.includeEars && !model.earless) {
    // The base is shaped to the head's curve so the ear seats on it with no gap. The right ear is
    // built in the left ear's frame (from its own shape when it has one) and mirrored.
    const upright = ([x, y, z]: Vec3): Vec3 => [x, -z, y]
    const fromUpright = ([x, y, z]: Vec3): Vec3 => [x, z, -y]
    for (const side of ['left', 'right'] as const) {
      // with smoothing, a grid EAR_FINER times finer: the ear's surfaces are exact, so this is all it takes to
      // print them without facet bands (the base, fitted at as many more positions, still sits on the head)
      const k = smooth ? EAR_FINER : 1
      const ear = new EarModel(earParamsFor(design, side)).fitTo(model, 0, k)
      const local = earSolid(ear, 24 * k, (ear.p.earNotch ? 60 : 30) * k)
      const T = ear.transform(model)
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
    // Sockets fit the wall they go through: the printed shell, or the foam of a foam base.
    const foam = design.features.baseType === 'foam'
    const socket =
      style === 'followMe'
        ? foam
          ? eyeSocketSolid(model, design.params.foamThickness, 0)
          : eyeSocketSolid(model, wall, settings.inset)
        : null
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
    // A follow-me eye plate is glued over the back of its socket's end wall; a flat eye against
    // the inside of the shell, which is flat around the opening.
    const flat = style === 'flat'
    const worldL = transform(local, frame(socket ? socket.zEye : flat ? -(settings.inset + wall) : 0))
    const note = socket
      ? 'Flat eye plate: glue the eye artwork (eye template on the pattern) on its front, then glue it over the back of the eye socket.'
      : flat
        ? 'Flat eye: glue in from behind; the head is flat around the opening, so the flange sits flat against the inside of the shell.'
        : 'Glue in from behind; the flange overlaps the shell.'
    const eyeName = socket ? 'Eye plate' : 'Eye'
    parts.push(toPart('eye-left', `${eyeName} left`, 'eye', worldL, local, settings.bed, note))
    parts.push(toPart('eye-right', `${eyeName} right`, 'eye', mirrorSolidX(worldL), mirrorSolidX(local), settings.bed, note))
    if (socket) {
      if (socket.depth < model.p.followMeDepth - 0.5) {
        warnings.push(
          `The shell inset leaves room for eye sockets only ${socket.depth.toFixed(1)} mm deep (follow-me depth is ${model.p.followMeDepth} mm).`,
        )
      }
      const worldS = transform(socket.solid, frame(0))
      const sNote = socket.flange
        ? 'Print standing on its back end. Glue the flat eye over the back, push the tube into the eye opening from behind and glue the flange to the inside of the head.'
        : 'Print standing on its back end. Glue the flat eye over the back, then push the tube into the eye opening from behind and glue it to the edge of the opening.'
      parts.push(toPart('eye-socket-left', 'Eye socket left', 'socket', worldS, socket.solid, settings.bed, sNote))
      parts.push(toPart('eye-socket-right', 'Eye socket right', 'socket', mirrorSolidX(worldS), mirrorSolidX(socket.solid), settings.bed, sNote))
    }
  }

  // ---- details added on top of the base, each a part of its own to glue on
  if (hasAddedDetails(design)) {
    const { addOns, warnings: skipped } = buildAddOns(model, design.details)
    warnings.push(...skipped)
    const top = designHead(design)
    const note = 'Glue onto the base inside its line. Its underside is curved to sit on the base: print it with supports.'
    for (const [n, a] of addOns.entries()) {
      const s = addOnSolid(model, top, a, RES[settings.resolution].boundary * 0.6)
      if (!s) {
        warnings.push(`${a.name} could not be made into a printable part.`)
        continue
      }
      const id = slug(a.name).startsWith('add-on') ? `${n + 1}` : `${n + 1}-${slug(a.name)}`
      if (!a.pair) parts.push(toPart(`add-on-${id}`, a.name, 'addon', s.world, s.print, settings.bed, note))
      else {
        parts.push(toPart(`add-on-${id}-left`, `${a.name} left`, 'addon', s.world, s.print, settings.bed, note))
        parts.push(toPart(`add-on-${id}-right`, `${a.name} right`, 'addon', mirrorSolidX(s.world), mirrorSolidX(s.print), settings.bed, note))
      }
    }
  }

  for (const p of parts) {
    if (!p.fits) warnings.push(`${p.name} (${p.size.map((v) => Math.round(v)).join(' × ')} mm) does not fit the build volume.`)
  }
  return { parts, warnings, unsmoothed, millis: performance.now() - t0 }
}
