/**
 * The nose's outline, seen square on: a round button at shape 0 that grows into a rounded
 * triangle at shape 1 (a wide, slightly arched top edge, straight sides that converge, and a
 * narrow rounded tip at the bottom that runs into the philtrum).
 *
 * The outline always fills the box X, Y in -1..1 (half-widths and half-heights from the middle
 * of the nose), so the nose's width and height stay what the sliders say whatever the shape.
 */
export interface NosePlan {
  /** 1 on the outline, less inside, more outside. Smooth, and it grows steadily outward. */
  gauge: (X: number, Y: number) => number
  /**
   * The same measure on rounder contours, for the point `gauge` was last asked about: never
   * less than the gauge, so its contours lie inside the outline's. A dome shaped on it has no
   * ridges running in from the outline's corners.
   */
  inner: number
  /** The right half of the outline, from the tip at the bottom (0, -1) round to the top (0, 1). */
  outline: [number, number][]
}

/** How much of the triangle a shape value mixes in: most of it arrives early, so mid values already read as a triangle. */
export const triangleShare = (shape: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, shape)), 1.6)

/**
 * The triangle is drawn like a shield: two sides that run up and out from the bottom tip to the
 * widest point, and a rounded cap over the top from there. Wrapped over the snout's top front
 * corner, the nose shows its sides from the front and its cap from above; with the widest point
 * near where the snout turns over (rather than at the very top, which lies on top of the snout
 * and is seen at a slant from the front), it reads as a rounded triangle from both.
 *
 * CAP is the height of the widest point in the unscaled triangle, whose tip is at -1 and whose
 * top is at 1. The sides bow out by BOW_SOFT at shape 0.6 and below, and straighten toward shape
 * 1 into a crisp triangle.
 */
const CAP = 0.4
const BOW_SOFT = 0.2

/**
 * Unscaled gauge: a mix of a circle and that triangle, with corners (+-1, CAP) and (0, -1). Its
 * three edges (two sides and the cap, half an ellipse) are joined by taking the 6-norm of their
 * gauges, which rounds the corners. Each edge's gauge is 0 at the middle and 1 on the edge.
 */
let rawInner = 0
function rawGauge(share: number, bow: number, X: number, Y: number): number {
  const round = Math.sqrt(X * X + Y * Y)
  if (share <= 0) {
    rawInner = round
    return round
  }
  const k = 1 + CAP
  // (Along a side, measured from the point of it nearest the middle: X + kY and kY - X.)
  const s2 = X + k * Y
  const s3 = k * Y - X
  const e2 = Math.max(0, k * X - Y + bow * s2 * s2)
  const e3 = Math.max(0, -k * X - Y + bow * s3 * s3)
  const m = Y > CAP ? (Y - CAP) / (1 - CAP) : 0
  const a = X * X + m * m
  const b = e2 * e2
  const c = e3 * e3
  const tri = Math.cbrt(Math.sqrt(a * a * a + b * b * b + c * c * c))
  // The plain sum rounds the corners far more than the 6-norm and is never smaller.
  rawInner = (1 - share) * round + share * Math.sqrt(a + b + c)
  return (1 - share) * round + share * tri
}

const cache = new Map<number, NosePlan>()

export function nosePlan(shape: number): NosePlan {
  const key = Math.round(Math.min(1, Math.max(0, shape)) * 1000)
  const hit = cache.get(key)
  if (hit) return hit
  const share = triangleShare(key / 1000)
  const crisp = Math.min(1, Math.max(0, (key / 1000 - 0.6) / 0.4))
  const bow = (BOW_SOFT * (1 - crisp * crisp * (3 - 2 * crisp))) / (1 + (1 + CAP) * (1 + CAP))
  // Trace the unscaled outline along rays from the origin (which is always inside).
  const N = 96
  const raw: [number, number][] = []
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / N
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let lo = 0
    let hi = 4
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2
      if (rawGauge(share, bow, mid * dx, mid * dy) < 1) lo = mid
      else hi = mid
    }
    raw.push([i === 0 || i === N ? 0 : lo * dx, lo * dy])
  }
  let xMax = 0
  for (const q of raw) xMax = Math.max(xMax, q[0])
  const y0 = raw[0][1]
  const y1 = raw[N][1]
  const yMid = (y0 + y1) / 2
  const yHalf = (y1 - y0) / 2
  const plan: NosePlan = {
    gauge: (X, Y) => {
      const g = rawGauge(share, bow, X * xMax, yMid + Y * yHalf)
      plan.inner = rawInner
      return g
    },
    inner: 0,
    outline: raw.map((q) => [q[0] / xMax, (q[1] - yMid) / yHalf]),
  }
  if (cache.size > 64) cache.clear()
  cache.set(key, plan)
  return plan
}

/**
 * How triangular an outline is: 1 - (width a quarter of the way up) / (width three quarters of
 * the way up). 0 for an ellipse, 2/3 for a sharp triangle standing on its tip.
 */
export function triangularity(outline: [number, number][]): number {
  const widthAt = (y: number) => {
    let w = 0
    for (let i = 0; i + 1 < outline.length; i++) {
      const a = outline[i]
      const b = outline[i + 1]
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
      w = Math.max(w, Math.abs(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])))
    }
    return w
  }
  let lo = Infinity
  let hi = -Infinity
  for (const q of outline) {
    lo = Math.min(lo, q[1])
    hi = Math.max(hi, q[1])
  }
  const top = widthAt(lo + 0.75 * (hi - lo))
  return top > 1e-9 ? 1 - widthAt(lo + 0.25 * (hi - lo)) / top : 0
}

/** The top front corner of the snout on the centre line, as the nose sees it (z forward, y up, mm). */
export interface SnoutCorner {
  /** The front of the snout (its upright face). */
  zFront: number
  /** Height of the bridge where it would meet that face. */
  yTop: number
  /** How much the bridge climbs per mm toward the back. */
  rise: number
  /** How much the face leans back per mm down, below the corner. */
  lean: number
  /** Fillet radius of the corner as sculpted. */
  radius: number
  /** Room on the bridge behind the corner and on the face below it (mm). */
  bridgeRoom: number
  faceRoom: number
  /** How far below the corner's fillet the snout's frontmost point really is, where the built snout differs from this simple corner (mm). */
  frontDrop?: number
}

/** Where the nose sits on the corner (see `seatNose`). */
export interface NoseSeat {
  /** The nose's own axis: this far above straight ahead (radians). */
  tilt: number
  /** Fillet radius of the corner under the nose (the sculpted one, or tighter so the nose can wrap it). */
  radius: number
  /** Half-height of the outline seen along the axis (mm); may be less than asked on a small snout. */
  H: number
  /** The point of the corner that faces along the axis (z, y): the outline is measured from here. */
  qz: number
  qy: number
  /** Centre of the outline, up the tilted plane from that point (mm). */
  offset: number
  /** How far the snout lies behind the tilted plane at the outline's top edge and bottom tip (mm). */
  depthTop: number
  depthTip: number
  /** Height of the middle of the nose and of its bottom tip on the snout. */
  yCentre: number
  yTip: number
  /** How far the snout lies behind the tilted plane, `up` mm up that plane from (qz, qy). */
  depth: (up: number) => number
}

/** The centre-line profile around the corner, in the nose's tilted frame. */
function cornerProfile(k: SnoutCorner, r: number, tilt: number) {
  const psiB = Math.PI / 2 - Math.atan(k.rise)
  const yF = -r * Math.sin(tilt)
  const yB = r * Math.sin(psiB - tilt)
  const face = Math.min(tilt + Math.atan(k.lean), 85 * (Math.PI / 180))
  const back = Math.min(psiB - tilt, 85 * (Math.PI / 180))
  const tanF = Math.tan(face)
  const tanB = Math.tan(back)
  const dF = r * (1 - Math.cos(tilt))
  const dB = r * (1 - Math.cos(psiB - tilt))
  return {
    /** How far the snout lies behind the tilted plane, Y up that plane from the point facing along the axis. */
    depth: (Y: number) => (Y < yF ? dF + (yF - Y) * tanF : Y > yB ? dB + (Y - yB) * tanB : r - Math.sqrt(Math.max(0, r * r - Y * Y))),
    /** Distance along the profile from the snout's frontmost point (up and back is positive). */
    along: (Y: number) => (Y < yF ? -(yF - Y) / Math.cos(face) : Y > yB ? r * psiB + (Y - yB) / Math.cos(back) : r * (tilt + Math.asin(Math.max(-1, Math.min(1, Y / r))))),
    /** Y at a distance along the profile. */
    at: (l: number) => (l < 0 ? yF + l * Math.cos(face) : l > r * psiB ? yB + (l - r * psiB) * Math.cos(back) : r * Math.sin(l / r - tilt)),
    topEnd: r * psiB,
  }
}

/**
 * Seats a nose of half-height H with the given outline on the snout's top front corner, facing
 * `tilt` above straight ahead.
 *
 * The nose is a pad with its own flat back, pressed onto the corner: its outline is drawn in the
 * plane square to its axis. It sits balanced when the snout falls away from that plane as much
 * under the top edge as under the bottom tip; then the pad as a whole faces along its axis. Two
 * more rules keep the head well formed: the bottom tip reaches below the snout's own frontmost
 * point (so the nose, not the lip under it, is the front of the head), and where the corner is
 * too round for a small nose to wrap, the corner under the nose is cut tighter.
 */
export function seatNose(k: SnoutCorner, plan: NosePlan, halfHeight: number, tilt: number): NoseSeat {
  const psiB = Math.PI / 2 - Math.atan(k.rise)
  tilt = Math.min(Math.max(tilt, 0), psiB - 0.06)
  const out = plan.outline
  const balance = (prof: ReturnType<typeof cornerProfile>, H: number, c: number) => {
    let s = 0
    for (let i = 0; i + 1 < out.length; i++) s += prof.depth(c + H * 0.5 * (out[i][1] + out[i + 1][1])) * (out[i + 1][0] - out[i][0])
    return s
  }
  const place = (r: number, H: number) => {
    const prof = cornerProfile(k, r, tilt)
    let lo = -3 * H - 2 * r
    let hi = 3 * H + 2 * r
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (balance(prof, H, mid) > 0) lo = mid
      else hi = mid
    }
    return { prof, c: (lo + hi) / 2 }
  }
  // The soft edge of the pad must lie wholly below the frontmost point of the snout.
  const tipMargin = (H: number) => (0.2 * H) / Math.cos(Math.min(tilt + Math.atan(k.lean), 80 * (Math.PI / 180))) + 1.5 + (k.frontDrop ?? 0)
  const tipSlack = (r: number, H: number) => {
    const { prof, c } = place(r, H)
    return -prof.along(c - H) - tipMargin(H)
  }
  // A nose too tall for the snout is built as the tallest one that fits on it (found by halving
  // between a height that fits and one that does not), so the built height rises with the slider
  // and then stays put.
  const fit = (H: number) => {
    let r = k.radius
    const rMin = Math.min(r, Math.max(3, 0.6 * H))
    if (tipSlack(r, H) < 0 && rMin < r) {
      let lo = rMin
      let hi = r
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2
        if (tipSlack(mid, H) < 0) hi = mid
        else lo = mid
      }
      r = lo
    }
    const placed = place(r, H)
    let c = placed.c
    const tipMax = placed.prof.at(-tipMargin(H))
    if (c - H > tipMax) c = tipMax + H
    const topMin = placed.prof.at(0.3 * H)
    if (c + H < topMin) c = Math.min(topMin - H, tipMax + H)
    const over = Math.max(placed.prof.along(c + H) - (placed.prof.topEnd + k.bridgeRoom), -k.faceRoom - placed.prof.along(c - H))
    return { r, prof: placed.prof, c, over }
  }
  let H = halfHeight
  let best = fit(H)
  if (best.over > 0 && H > 4) {
    let bad = H
    let good = H
    for (let pass = 0; pass < 12; pass++) {
      good = Math.max(4, bad * 0.88)
      best = fit(good)
      if (best.over <= 0 || good <= 4) break
      bad = good
    }
    if (best.over <= 0) {
      for (let i = 0; i < 8; i++) {
        const mid = (good + bad) / 2
        const f = fit(mid)
        if (f.over <= 0) {
          good = mid
          best = f
        } else bad = mid
      }
    }
    H = good
  }
  const { r, prof, c } = best
  const sin = Math.sin(tilt)
  const cos = Math.cos(tilt)
  const qz = k.zFront - r + r * cos
  const qy = k.yTop - r * (1 - k.rise) + r * sin
  const yAt = (Y: number) => qy + Y * cos - prof.depth(Y) * sin
  return { tilt, radius: r, H, qz, qy, offset: c, depthTop: prof.depth(c + H), depthTip: prof.depth(c - H), yCentre: yAt(c), yTip: yAt(c - H), depth: prof.depth }
}
