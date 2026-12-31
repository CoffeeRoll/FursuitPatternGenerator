import { FINGER_NAMES, TOE_IDS, type FingerName, type HandpawDesign, type ToeId } from './design'
import { wearerHand } from './hand'
import { evalPaw, smin, toeField, type PawShape, type V2 } from './shape'

/**
 * The openings the finger escapes cut in the palm: buttonholes under the beans, or a flip-top's opening across it.
 *
 * The flip-top's opening across the palm: one smooth line from side to side, between the palm pad below and the beans
 * above. It is level where it meets the paw's edge (the fold line across the back is at the same height) and rises over
 * the palm pad in a gentle hump, as the palm pad reaches higher up the palm than the outer toes' beans come down.
 *
 * Its shape is fitted to each paw: the most room it can leave round the pads (and, when the toe fur keeps its own
 * border, below the toe patch, for a strip of body fur between them), then the gentlest hump that does.
 */

export interface FlipOpening {
  /** Height of its ends at the paw's edges, and of the fold line across the back (mm, along the hand). */
  h: number
  /** The hump over the palm pad: how high it rises above `h`, its middle across the paw and its half-width. */
  rise: number
  x0: number
  w: number
  /** The least room it leaves round the pads and (with `border`) below the toe patch (mm). */
  clearance: number
  /** Fitted to keep the toe patch's own border above it. */
  border: boolean
}

/** Room the opening leaves round the pads and the toe patch before a wider margin stops counting (mm). */
const ENOUGH = 8

/** A smooth bump: 1 in the middle, 0 with a level tangent at ±1 and beyond. */
const bump = (t: number) => (Math.abs(t) >= 1 ? 0 : (1 - t * t) ** 2)
const bumpSlope = (t: number) => (Math.abs(t) >= 1 ? 0 : -4 * t * (1 - t * t))

/** The opening's height at x. */
export const openingY = (o: FlipOpening, x: number) => o.h + o.rise * bump((x - o.x0) / o.w)

/** Negative above the opening (the flap's side of it), positive below; about the distance in mm. */
export function openingField(o: FlipOpening, x: number, y: number): number {
  const slope = (o.rise / o.w) * bumpSlope((x - o.x0) / o.w)
  return (openingY(o, x) - y) / Math.sqrt(1 + slope * slope)
}

interface Column {
  x: number
  /** Top of the palm pad, bottom of the lowest bean, bottom of the toe patch (±Infinity where none). */
  pad: number
  bean: number
  toe: number
}

/** Whether a flip-top's toe fur keeps its own border above the opening (only when the toes have a colour of their own). */
export const keepsToeBorder = (d: HandpawDesign) => d.escapes.flip && d.toeFur && d.escapes.toeBorder

/** Recent openings by shape: the 3D view, the pattern and the guide each make their own shape from the design. */
const cache = new Map<string, FlipOpening>()

/** The flip-top's opening for this paw; `border`: the toe fur keeps its own border, so the opening stays below it. */
export function flipOpening(p: PawShape, border: boolean): FlipOpening {
  const key = JSON.stringify([border, p.toes, p.palmPad, p.bodyWidth, p.bodyTop, p.shoulderY, p.thick, p.wristWidth, p.lo, p.hi, p.fan, p.pads.map((q) => [q.cx, q.cy, q.reach, q.oval])])
  const hit = cache.get(key)
  if (hit) return hit
  const o = fit(p, border)
  if (cache.size > 12) cache.delete(cache.keys().next().value!)
  cache.set(key, o)
  return o
}

/** The opening for a flip-top design. */
export const openingFor = (p: PawShape, d: HandpawDesign) => flipOpening(p, keepsToeBorder(d))

/** A buttonhole across a toe, in the palm just below its bean (toward the wrist). */
export interface Buttonhole {
  /** The wearer's finger it lets out, and the toe it is under. */
  finger: FingerName
  toe: ToeId
  /** Its middle in the palm's plane, and the way along the toe (toward its tip) and across it. */
  c: V2
  u: V2
  across: V2
  /** Half its length (across the toe), and the fingertip's radius (mm). */
  half: number
  r: number
  /** The least room round its stitched box, from the pads, the paw's edge and the toe fur's seam (mm). */
  room: number
}

/** A buttonhole is this much longer than the fingertips are wide, for the fur's backing round them (mm). */
const EASE = 6
/** Half the width of a buttonhole's stitched box (mm). */
export const BOX_HALF = 3
/** From a bean's edge to its buttonhole's box (mm): the bean, sewn on afterwards, comes down to just above it. */
const UNDER_BEAN = 1.5
/** The strip of fabric left between two buttonholes in one toe (mm). */
const BETWEEN = 4
/** Toe fur round a buttonhole's box, when the toes have a colour of their own (mm): the box stays off the colour seam. */
export const TOE_AROUND = 4

/** Distance from a point in the palm's plane to a buttonhole's stitched box (mm, negative inside). */
export function boxDistance(h: Buttonhole, x: number, y: number): number {
  const dx = x - h.c[0]
  const dy = y - h.c[1]
  const qa = Math.abs(dx * h.u[0] + dy * h.u[1]) - BOX_HALF
  const qb = Math.abs(dx * h.across[0] + dy * h.across[1]) - h.half
  return Math.hypot(Math.max(qa, 0), Math.max(qb, 0)) + Math.min(Math.max(qa, qb), 0)
}

/** The palm's toe patch (negative inside) with toe fur round each buttonhole's box. */
export function palmToeField(p: PawShape, holes: Buttonhole[], x: number, y: number): number {
  let t = toeField(p, x, y, true)
  for (const h of holes) t = smin(t, boxDistance(h, x, y) - TOE_AROUND, 6)[0]
  return t
}

/**
 * The design's buttonholes (none with a flip-top): one for each chosen finger, a straight slit across its toe with its
 * stitched box just below the bean, where the wearer's finger runs (two fingers sharing a toe get two holes side by
 * side, pushed apart to leave fabric between them). A toe's holes slide across it together if they would come too
 * close to another pad, an earlier buttonhole or the paw's edge.
 */
export function buttonholes(p: PawShape, design: HandpawDesign): Buttonhole[] {
  if (design.escapes.flip || !design.escapes.holes.length) return []
  const hand = wearerHand(design, p)
  const out: Buttonhole[] = []
  // with toe fur, the fur round the box needs room from the palm pad as well
  const enough = design.toeFur ? TOE_AROUND + 3 : 3
  for (const toe of TOE_IDS) {
    const fingers = hand.fingers.filter((f) => f.toe === toe && design.escapes.holes.includes(f.name))
    if (!fingers.length) continue
    const k = p.pads.findIndex((q) => q.toe === toe)
    const bean = p.pads[k]
    if (!bean?.oval) continue
    const { u, ru } = bean.oval
    const across: V2 = [-u[1], u[0]]
    const below = ru + UNDER_BEAN + BOX_HALF
    const c0: V2 = [bean.cx - u[0] * below, bean.cy - u[1] * below]
    // each finger's hole, across the toe from c0 to where the finger crosses level with it
    let holes = fingers.map((f) => {
      const tip = f.bones[f.bones.length - 1]
      const da = (tip.a[0] - c0[0]) * u[0] + (tip.a[1] - c0[1]) * u[1]
      const db = (tip.b[0] - c0[0]) * u[0] + (tip.b[1] - c0[1]) * u[1]
      const t = Math.abs(db - da) > 1e-6 ? Math.max(0, Math.min(1, da / (da - db))) : 1
      const q: V2 = [tip.a[0] + (tip.b[0] - tip.a[0]) * t, tip.a[1] + (tip.b[1] - tip.a[1]) * t]
      return { finger: f.name, r: tip.r, half: tip.r + EASE / 2, s: (q[0] - c0[0]) * across[0] + (q[1] - c0[1]) * across[1] }
    })
    holes.sort((a, b) => a.s - b.s)
    // two in one toe: far enough apart for a strip of fabric between their boxes
    if (holes.length === 2) {
      const need = holes[0].half + holes[1].half + BETWEEN
      const gap = holes[1].s - holes[0].s
      if (gap < need) {
        const mid = (holes[0].s + holes[1].s) / 2
        holes = [
          { ...holes[0], s: mid - need / 2 },
          { ...holes[1], s: mid + need / 2 },
        ]
      }
    }
    const make = (o: number): Buttonhole[] =>
      holes.map((h) => ({
        finger: h.finger,
        toe,
        c: [c0[0] + across[0] * (h.s + o), c0[1] + across[1] * (h.s + o)],
        u: [u[0], u[1]],
        across,
        half: h.half,
        r: h.r,
        room: -Infinity,
      }))
    // the least room round the boxes: from the other pads, their own bean's sides, the earlier boxes and the paw's edge
    const room = (set: Buttonhole[]): number => {
      let least = Infinity
      for (const h of set)
        for (const a of [-BOX_HALF, 0, BOX_HALF])
          for (let b = -h.half; b <= h.half + 1e-6; b += h.half / 6) {
            const x = h.c[0] + h.u[0] * a + across[0] * b
            const y = h.c[1] + h.u[1] * a + across[1] * b
            for (let i = 0; i < p.pads.length; i++) least = Math.min(least, p.pads[i].f(x, y) + (i === k ? enough - UNDER_BEAN : 0))
            for (const o of out) least = Math.min(least, boxDistance(o, x, y))
            least = Math.min(least, -evalPaw(p, x, y, 0, true).d - 2)
          }
      return least
    }
    let best = make(0)
    let bestRoom = -Infinity
    for (const o of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8, 9, -9, 10, -10]) {
      const set = make(o)
      const r = room(set)
      if (Math.min(r, enough) > Math.min(bestRoom, enough) + 0.25) {
        best = set
        bestRoom = r
      }
    }
    for (const h of best) h.room = bestRoom
    // in the hand's order (thumb first)
    out.push(...best.sort((a, b) => FINGER_NAMES.indexOf(a.finger) - FINGER_NAMES.indexOf(b.finger)))
  }
  return out
}

function fit(p: PawShape, border: boolean): FlipOpening {
  const pad = p.pads[0]
  const beans = p.pads.slice(1)
  const yLo = p.palmPad.y - p.palmPad.h
  const yHi = Math.max(...p.toes.map((t) => t.y))
  // the paw's sides at each height, where the opening's ends can be
  const sides: { y: number; l: number; r: number }[] = []
  const inside = (x: number, y: number) => evalPaw(p, x, y, 0, true).d < 0
  for (let y = Math.floor(yLo); y <= yHi; y += 1) {
    const edge = (dir: number) => {
      let a = 0
      let b = dir * (p.hi[0] + 5)
      if (!inside(a, y)) return 0
      for (let it = 0; it < 16; it++) {
        const m = (a + b) / 2
        if (inside(m, y)) a = m
        else b = m
      }
      return a
    }
    sides.push({ y, l: edge(-1), r: edge(1) })
  }
  const sideAt = (y: number) => sides[Math.max(0, Math.min(sides.length - 1, Math.round(y - sides[0].y)))]
  const left = Math.min(...sides.map((s) => s.l))
  const right = Math.max(...sides.map((s) => s.r))
  const cols: Column[] = []
  for (let x = Math.floor(left); x <= right; x += 1) {
    const c: Column = { x, pad: -Infinity, bean: Infinity, toe: Infinity }
    for (let y = yLo; y <= yHi; y += 0.5) {
      if (pad.f(x, y) < 0) c.pad = y
      if (c.bean === Infinity && beans.some((b) => b.f(x, y) < 0)) c.bean = y
      if (border && c.toe === Infinity && toeField(p, x, y, true) < 0 && inside(x, y)) c.toe = y
    }
    cols.push(c)
  }

  const x0 = p.palmPad.x
  /** The least room an opening leaves, measured square to it. */
  const room = (h: number, rise: number, w: number): number => {
    let least = Infinity
    for (const c of cols) {
      const t = (c.x - x0) / w
      const y = h + rise * bump(t)
      const s = sideAt(y)
      if (c.x <= s.l || c.x >= s.r) continue
      const slope = (rise / w) * bumpSlope(t)
      const gap = Math.min(y - c.pad, c.bean - y, c.toe - y) / Math.sqrt(1 + slope * slope)
      if (gap < least) least = gap
    }
    return least
  }
  // the most room (up to enough), then the gentlest curve (least bend at the top), then the least rise
  let best = { h: (yLo + yHi) / 2, rise: 0, w: 40, room: -Infinity, bend: Infinity }
  const better = (room: number, bend: number, rise: number) => {
    const a = Math.min(ENOUGH, Math.round(room * 2) / 2)
    const b = Math.min(ENOUGH, Math.round(best.room * 2) / 2)
    if (a !== b) return a > b
    if (Math.abs(bend - best.bend) > 1e-3) return bend < best.bend
    return rise < best.rise
  }
  const tryOne = (h: number, rise: number, w: number) => {
    const r = room(h, rise, w)
    const bend = (4 * rise) / (w * w)
    if (better(r, bend, rise)) best = { h, rise, w, room: r, bend }
  }
  for (let h = yLo; h <= yHi; h += 2) for (let rise = 0; rise <= 60; rise += 3) for (let w = 24; w <= 100; w += 6) tryOne(h, rise, w)
  const c = { ...best }
  for (let h = c.h - 2; h <= c.h + 2; h += 0.5)
    for (let rise = Math.max(0, c.rise - 3); rise <= c.rise + 3; rise += 0.5) for (let w = Math.max(16, c.w - 6); w <= c.w + 6; w += 1) tryOne(h, rise, w)
  return { h: best.h, rise: best.rise, x0, w: best.w, clearance: best.room, border }
}
