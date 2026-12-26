import type { HeadParams } from '../../model/params'
import type { QuadMesh } from './subdiv'

// The control cage of the toony head. Sphere topology: 10 rings of 16 points around the head's
// long axis, from the back of the skull to the nose, closed at both ends by a 4 x 4 grid of
// quads (a cap). The front cap is the nose; its centre point is the frontmost point of the cage.
// The cage is mirror-symmetric, so only the right half of each ring is written (9 points from
// the top centre line down to the bottom centre line, 22.5 degrees apart).
//
// Coordinates: mm, x to the head's left (mirrored), y up, z forward; the generic toony head at
// the default sliders. Every slider moves the cage points (a morph): the size sliders scale the
// part of the head each point belongs to (skull, snout or nose, smooth weights per ring), the
// feature sliders (cheeks, ...) push points along the cage's normals with smooth weights.

export type V3 = [number, number, number]

/** The generic toony head the cage below is written for (default slider values). */
export const REF = {
  /** Skull half width, half height, half length (headWidth, headHeight, headLength / 2). */
  A: 125,
  B: 142.5,
  C: 137.5,
  /** Depth of the face line (snout root) and the snout length beyond it. */
  zFace: 124,
  L: 80,
  /** Snout half width, half height, centre height (muzzleWidth, muzzleHeight / 2, muzzleVertical). */
  hw: 62.5,
  hh: 52.5,
  ys: -45,
  /** Nose: half width and half height of the cage's nose ring, its top edge height and its depth. */
  nw: 30,
  nh: 24.5,
  yNoseTop: 8,
  zNose: 214,
}

/** A ring of the cage written as an ellipse: depth z, centre height yc, radii rx, ry. */
function ellipse(z: number, yc: number, rx: number, ry: number): V3[] {
  const pts: V3[] = []
  for (let k = 0; k <= 8; k++) {
    const a = (Math.PI * k) / 8
    pts.push([rx * Math.sin(a), yc + ry * Math.cos(a), z])
  }
  return pts
}

/**
 * Which part of the head a ring's points ride on: weights of the skull, snout and nose frames
 * (summing to 1). A point moves with the size sliders of its part.
 */
type Part = [number, number, number]
const SKULL: Part = [1, 0, 0]
const SNOUT: Part = [0, 1, 0]
const NOSE: Part = [0, 0, 1]

interface Ring {
  name: string
  /** Half ring, top centre line first, bottom centre line last. */
  pts: V3[]
  /** Part per point (one entry: the whole ring). */
  part: Part | Part[]
}

/** The rings, back to front. */
const RINGS: Ring[] = [
  // The back of the skull, around the back cap.
  { name: 'occiput', pts: ellipse(-118, 0, 75, 86), part: SKULL },
  { name: 'back', pts: ellipse(-62, 2, 119, 136), part: SKULL },
  // The widest ring: over the crown, where the ears sit.
  { name: 'crown', pts: ellipse(8, 4, 131, 150), part: SKULL },
  // Over the top of the dome and down the sides to under the jaw; tilted back at the sides.
  {
    name: 'temple',
    pts: [
      [0, 140, 62],
      [52, 131, 60],
      [96, 104, 54],
      [124, 57, 46],
      [132, 2, 40],
      [132, -60, 40],
      [112, -106, 44],
      [57, -133, 50],
      [0, -141, 52],
    ],
    part: SKULL,
  },
  // The face: over the forehead, round the outer side of the eye area, down the cheeks (the
  // widest points) and under the jaw.
  {
    name: 'face',
    pts: [
      [0, 102, 108],
      [42, 94, 104],
      [84, 70, 95],
      [120, 28, 80],
      [134, -22, 72],
      [138, -75, 72],
      [118, -112, 74],
      [58, -134, 80],
      [0, -140, 84],
    ],
    part: SKULL,
  },
  // The snout root: the stop between the eyes, under the eyes, the front of the cheeks, under
  // the chin. Between the face ring and this one lies the flat eye area.
  {
    name: 'root',
    pts: [
      [0, 25, 137],
      [32, 22, 136],
      [70, 2, 128],
      [105, -28, 121],
      [115, -62, 116],
      [102, -96, 117],
      [64, -114, 122],
      [32, -122, 128],
      [0, -124, 130],
    ],
    part: [
      [0.3, 0.7, 0],
      [0.3, 0.7, 0],
      [0.6, 0.4, 0],
      [0.7, 0.3, 0],
      [0.7, 0.3, 0],
      [0.6, 0.4, 0],
      [0.3, 0.7, 0],
      [0.3, 0.7, 0],
      [0.3, 0.7, 0],
    ],
  },
  // The snout: halfway along, then its front rim (where the sides turn into the front face).
  {
    name: 'snoutMid',
    pts: [
      [0, 12, 166],
      [32, 10, 166],
      [59, -6, 163],
      [72, -32, 160],
      [73, -60, 158],
      [64, -86, 158],
      [42, -100, 160],
      [21, -106, 160],
      [0, -107, 160],
    ],
    part: SNOUT,
  },
  {
    name: 'snoutFront',
    pts: [
      [0, 7, 194],
      [26, 5, 193],
      [49, -9, 191],
      [60, -32, 189],
      [60, -59, 187],
      [52, -82, 187],
      [33, -94, 188],
      [16, -99, 188],
      [0, -100, 187],
    ],
    part: SNOUT,
  },
  // Round the nose on the snout's front face: the bridge just behind the nose, the whisker
  // pads, the two lip pads under the nose and the cleft between them.
  {
    name: 'noseBase',
    pts: [
      [0, 5, 206],
      [22, 4, 206],
      [40, -8, 205],
      [46, -30, 205],
      [43, -54, 204],
      [35, -70, 205],
      [22, -82, 208],
      [10, -85, 209],
      [0, -81, 207],
    ],
    part: SNOUT,
  },
  // The nose's rim: a rounded triangle, its wide top edge at the snout's top front edge (the
  // two top corners are cap corners), the sides converging to a narrow apex at the bottom.
  {
    name: 'nose',
    pts: [
      [0, 8, 214],
      [13, 8, 214],
      [27, 3, 213],
      [30, -8, 213],
      [25, -21, 214],
      [16, -32, 215],
      [7, -39, 215],
      [3, -41, 215],
      [0, -41, 215],
    ],
    part: NOSE,
  },
]

/**
 * The caps' inner points (a 3 x 3 grid; right half: the centre column top to bottom, then the
 * right column top to bottom). Front cap: the nose, its centre the frontmost point (nose tip).
 */
const FRONT_CAP: V3[] = [
  [0, -1, 224],
  [0, -13, 228],
  [0, -27, 225],
  [14, -1, 222],
  [17, -16, 224],
  [8, -30, 223],
]
const BACK_CAP: V3[] = [
  [0, 40, -136],
  [0, 0, -142],
  [0, -40, -136],
  [36, 40, -132],
  [36, 0, -136],
  [36, -40, -132],
]

/** Grid (row, column) of a cap's boundary point k (ring index 0..15, 0 = top centre). */
const CAP_RIM: [number, number][] = [
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 4],
  [2, 4],
  [3, 4],
  [4, 4],
  [4, 3],
  [4, 2],
  [4, 1],
  [4, 0],
  [3, 0],
  [2, 0],
  [1, 0],
  [0, 0],
  [0, 1],
]

/** The cage's topology (fixed): faces as vertex indices; vertex i of ring r is r * 16 + i. */
interface Topology {
  faces: Int32Array
  nVerts: number
  /** Index of the front cap's centre point (the nose tip). */
  tip: number
}

function topology(): Topology {
  const nr = RINGS.length
  const faces: number[] = []
  for (let r = 0; r + 1 < nr; r++) {
    for (let k = 0; k < 16; k++) {
      const k1 = (k + 1) % 16
      faces.push(r * 16 + k, r * 16 + k1, (r + 1) * 16 + k1, (r + 1) * 16 + k)
    }
  }
  let next = nr * 16
  const cap = (ring: number, front: boolean) => {
    const g: number[][] = []
    for (let i = 0; i < 5; i++) g.push([0, 0, 0, 0, 0])
    CAP_RIM.forEach(([i, j], k) => (g[i][j] = ring * 16 + k))
    for (let i = 1; i <= 3; i++) for (let j = 1; j <= 3; j++) g[i][j] = next++
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const q = [g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]]
        faces.push(...(front ? q : [q[0], q[3], q[2], q[1]]))
      }
    }
    return g
  }
  cap(0, false)
  const gf = cap(nr - 1, true)
  return { faces: Int32Array.from(faces), nVerts: next, tip: gf[2][2] }
}

const TOPO = topology()

/** The full cage at the reference shape, with each point's part weights. */
function referenceCage(): { pts: V3[]; part: Part[] } {
  const pts: V3[] = []
  const part: Part[] = []
  const mirror = (q: V3): V3 => [-q[0], q[1], q[2]]
  for (const ring of RINGS) {
    const pp = Array.isArray(ring.part[0]) ? (ring.part as Part[]) : (Array(9).fill(ring.part) as Part[])
    for (let k = 0; k < 16; k++) {
      const h = k <= 8 ? k : 16 - k
      pts.push(k <= 8 ? ring.pts[h] : mirror(ring.pts[h]))
      part.push(pp[h])
    }
  }
  // Cap inner points in the order `topology` numbers them: rows 1..3, columns 1..3.
  for (const [capPts, p] of [
    [BACK_CAP, SKULL],
    [FRONT_CAP, NOSE],
  ] as [V3[], Part][]) {
    for (let i = 1; i <= 3; i++) {
      for (let j = 1; j <= 3; j++) {
        const half = j === 2 ? capPts[i - 1] : capPts[3 + i - 1]
        pts.push(j === 1 ? mirror(half) : half)
        part.push(p)
      }
    }
  }
  return { pts, part }
}

const REF_CAGE = referenceCage()

/** Reads a slider of this base that has no classic key (see `ownKey`), with its default. */
export function own(p: HeadParams, key: string, fallback: number): number {
  const v = (p as unknown as Record<string, number | undefined>)[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** A smooth floor: about x for x well above m, m at x = 0, never below. */
function softFloor(x: number, m: number): number {
  return 0.5 * (x + Math.sqrt(x * x + 4 * m * m))
}

/** Smooth minimum of a and b (rounded over a width of about k). */
function softMin(a: number, b: number, k: number): number {
  return 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + k * k))
}

/** Compact, curvature-continuous bump: 1 at d = 0, 0 from d = 1 (Wendland C4). */
export function bump(d: number): number {
  if (d >= 1) return 0
  const u = 1 - d
  return u * u * u * u * u * u * (1 + 6 * d + (35 / 3) * d * d)
}

/** What the head class needs from the cage besides the mesh. */
export interface CageLayout {
  A: number
  B: number
  C: number
  zFace: number
  /** The snout: front (tip) depth, length used, centre height, half sizes. */
  zSnoutTip: number
  snoutLength: number
  ys: number
  hw: number
  hh: number
  /** Nose: centre height, top and bottom edge heights, half width and half height. */
  noseY: number
  noseTop: number
  noseBottom: number
  noseW: number
  noseH: number
  /** Cheek centre (on the right side). */
  cheek: V3
}

/** How much quicker the cheek lift starts (see buildCage). */
const CHEEK_EASE_IN = 0.3
/** The root ring's points (skull share 0.3 to 0.7) follow the cheek this much more: no groove. */
const CHEEK_ROOT = 1.4
/** Upward distances from the cheek centre count this much more (the cheek stays under the eyes). */
const CHEEK_UP = 1.6
/** Share of the cage normal's forward part that the cheek push keeps. */
const CHEEK_FORWARD_PUSH = 0.35

/** Cheek Definition's falloff change per unit away from 0.5 (see buildCage). */
const CHEEK_DEF = 1.2

/** How much of Taper each ring takes (root stays, the front rings take all). */
const TAPER = [0, 0, 0, 0, 0, 0, 0.45, 0.85, 1, 0]

/**
 * Morphs that move named groups of cage points (right half; mirrored after). Neutral values
 * (the cage as written): lowerHeadWidth 0.92, whiskerPads 0.3, chinRecede 0.55, lipPuff 0.5.
 * Each group: [ring, point, weight]; rings 4 face, 5 root, 6 snoutMid, 7 snoutFront, 8 noseBase.
 */
const JOWL: [number, number, number][] = [
  [3, 6, 0.3], [3, 7, 0.3], [4, 4, 0.5], [4, 5, 1], [4, 6, 1], [4, 7, 0.6], [5, 4, 0.4], [5, 5, 0.7], [5, 6, 0.5],
]
const WHISKER: [number, number, number][] = [[8, 2, 0.5], [8, 3, 1], [8, 4, 1], [7, 2, 0.4], [7, 3, 0.9], [7, 4, 0.9], [7, 5, 0.4]]
const CHIN: [number, number, number][] = [[7, 6, 0.8], [7, 7, 1], [7, 8, 1], [6, 7, 0.4], [6, 8, 0.4]]
const LIP_PAD: [number, number, number][] = [[8, 5, 0.5], [8, 6, 1], [8, 7, 1], [8, 8, 0.7], [7, 6, 0.3], [7, 7, 0.3]]

function morphGroups(v: Float64Array, p: HeadParams, s: { sx: number; sW: number; sH: number; sL: number }): void {
  const add = (g: [number, number, number][], f: (w: number, j: number) => [number, number, number]): void => {
    for (const [r, k, w] of g) {
      const j = (r * 16 + k) * 3
      const [dx, dy, dz] = f(w, j)
      v[j] += dx
      v[j + 1] += dy
      v[j + 2] += dz
    }
  }
  // Jowl width: the lower sides of the head, wider or narrower.
  const jw = 0.9 * (p.lowerHeadWidth - 0.92)
  add(JOWL, (w, j) => [v[j] * jw * w, 0, 0])
  // Whisker pads: either side of the nose, out and a little forward.
  const wp = p.whiskerPads - 0.3
  add(WHISKER, (w) => [12 * wp * w * s.sW, 0, 4 * wp * w * s.sL])
  // Chin recede: the chin under the lip pads goes back (and a little up).
  const cr = p.chinRecede - 0.55
  add(CHIN, (w) => [0, 6 * cr * w * s.sH, -24 * cr * w * Math.min(1, s.sL)])
  // Lip puff: the two pads under the nose bulge forward, down and out over the lower lip.
  const lp = p.lipPuff - 0.5
  add(LIP_PAD, (w) => [3 * lp * w * s.sW, -6 * lp * w * s.sH, 8 * lp * w * Math.min(1, s.sL)])
}

/** The snout length that keeps the snout rings apart (a short snout never folds the cage). */
const SNOUT_MIN = 18

/** The cage for these sliders, and the layout of its features. */
export function buildCage(p: HeadParams): { mesh: QuadMesh; layout: CageLayout } {
  const A = p.headWidth / 2
  const B = p.headHeight / 2
  const C = p.headLength / 2
  const sx = A / REF.A
  const sy = B / REF.B
  const sz = C / REF.C
  const zFace = REF.zFace * sz
  const hw = p.muzzleWidth / 2
  const hh = p.muzzleHeight / 2
  const ys = p.muzzleVertical
  const sL = softFloor(p.muzzleLength, SNOUT_MIN) / softFloor(REF.L, SNOUT_MIN)
  // Nose: hangs from its top edge, which stays on the snout's top line at the tip.
  // A nose wider than the snout's front would hang over its sides and fold the cuts: its half
  // width eases towards 0.8 of the snout's (a smooth minimum, no hard stop).
  // Taper: the snout's front rings (and the nose's place on them) scale by `tf` round the
  // snout's centre line; the root stays. The nose keeps its size but eases to the tip's width.
  const tf = 1 + 0.7 * (p.muzzleTaper - 0.72)
  const nw = softMin(p.noseWidth / 2, 0.8 * hw * tf, 8)
  const nh = p.noseHeight / 2
  const nsx = nw / REF.nw
  const nsy = nh / REF.nh
  const yTop = ys + ((REF.yNoseTop - REF.ys) * hh * tf) / REF.hh
  const zNose = zFace + (REF.zNose - REF.zFace) * sL
  const nsz = Math.sqrt(nsx * nsy)

  const { pts, part } = REF_CAGE
  const v = new Float64Array(TOPO.nVerts * 3)
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i]
    const [ws, wm, wn] = part[i]
    let X = 0
    let Y = 0
    let Z = 0
    if (ws) {
      X += ws * x * sx
      Y += ws * y * sy
      Z += ws * z * sz
    }
    if (wm) {
      const t = i < RINGS.length * 16 ? 1 + (tf - 1) * TAPER[Math.floor(i / 16)] : 1
      X += wm * x * (hw / REF.hw) * t
      Y += wm * (ys + ((y - REF.ys) * hh * t) / REF.hh)
      Z += wm * (zFace + (z - REF.zFace) * sL)
    }
    if (wn) {
      X += wn * x * nsx
      Y += wn * (yTop + (y - REF.yNoseTop) * nsy)
      Z += wn * (zNose + (z - REF.zNose) * nsz)
    }
    v[i * 3] = X
    v[i * 3 + 1] = Y
    v[i * 3 + 2] = Z
  }
  const zSnoutTip = zFace + (REF.zNose - REF.zFace) * sL
  morphGroups(v, p, { sx, sW: hw / REF.hw, sH: hh / REF.hh, sL })
  mirrorRight(v)

  // Cheeks: the cage points round the cheek centre move out along the cage's normal, by
  // Fullness times a smooth bump of their distance from the centre (side view). The bump's
  // reach grows with the fullness, so the cheek's outline grows with its height.
  const size = p.cheekSize
  const spread = p.cheekSpread
  const zCheek = zFace - 0.5 * C + 0.55 * C * p.cheekForward
  const cheek: V3 = [A * 1.02, p.cheekHeight, zCheek]
  if (size > 0) {
    const nrm = cageNormals(v)
    // The lift eases off towards full (a little less than linear), and the reach never falls
    // far below the lift: a narrow Spread with a full cheek stays a soft mound, not a ball.
    // A little quicker at first (the limit surface smooths a small, narrow push away more
    // than a big one, so without it the first steps of the slider do less than the others).
    const f = size / 70
    const lift = 1.3 * size * (1 + CHEEK_EASE_IN * (1 - f) ** 3 - 0.15 * f * f)
    const reach = Math.hypot(spread * (0.7 + 0.5 * f), 0.9 * lift)
    // Definition reshapes the falloff: s(d) = d (1 - a) + a d^2 is monotone for |a| < 1, so
    // a > 0 flattens the top and steepens the rim (a distinct pad), a < 0 a softer blend.
    const a = CHEEK_DEF * (p.cheekDefinition - 0.5)
    for (let i = 0; i < pts.length; i++) {
      const x = v[i * 3]
      if (x <= 0) continue
      // Upwards the cheek reaches less far (CHEEK_UP): it fills out under the eyes, not the
      // eye area itself, so the eyes stay where they are.
      const dy = v[i * 3 + 1] - cheek[1]
      const d0 = Math.hypot(dy > 0 ? dy * CHEEK_UP : dy, v[i * 3 + 2] - cheek[2]) / reach
      const d = d0 * (1 - a + a * Math.min(1, d0))
      const side = Math.min(1, Math.max(0, (x / A - 0.25) / 0.5))
      // Only the skull's share of a point moves: the snout (and the mouth corner on it) keeps
      // its shape, the cheek flows into it through the blended root ring.
      const w = bump(d) * side * side * (3 - 2 * side) * Math.min(1, CHEEK_ROOT * part[i][0])
      if (w <= 0) continue
      // Out and down along the normal, little forward: a cheek pushed forward would stand in
      // front of a short snout and break the constant-z cuts (cat at full Fullness).
      v[i * 3] += lift * w * nrm[i * 3]
      v[i * 3 + 1] += lift * w * nrm[i * 3 + 1]
      v[i * 3 + 2] += lift * w * nrm[i * 3 + 2] * CHEEK_FORWARD_PUSH
    }
    mirrorRight(v)
  }

  return {
    mesh: { v, f: TOPO.faces },
    layout: {
      A,
      B,
      C,
      zFace,
      zSnoutTip,
      snoutLength: zSnoutTip - zFace,
      ys,
      hw,
      hh,
      noseY: yTop - 0.9 * nh,
      noseTop: yTop - 0.1 * nh,
      noseBottom: yTop - 1.8 * nh,
      noseW: nw,
      noseH: nh,
      cheek,
    },
  }
}

/** Unit outward normals of the cage's points (mean of the faces around each point). */
function cageNormals(v: Float64Array): Float64Array {
  const F = TOPO.faces
  const n = new Float64Array(v.length)
  for (let f = 0; f < F.length / 4; f++) {
    const [a, b, c, d] = [F[f * 4], F[f * 4 + 1], F[f * 4 + 2], F[f * 4 + 3]]
    const ux = v[c * 3] - v[a * 3]
    const uy = v[c * 3 + 1] - v[a * 3 + 1]
    const uz = v[c * 3 + 2] - v[a * 3 + 2]
    const wx = v[d * 3] - v[b * 3]
    const wy = v[d * 3 + 1] - v[b * 3 + 1]
    const wz = v[d * 3 + 2] - v[b * 3 + 2]
    const nx = uy * wz - uz * wy
    const ny = uz * wx - ux * wz
    const nz = ux * wy - uy * wx
    for (const q of [a, b, c, d]) {
      n[q * 3] += nx
      n[q * 3 + 1] += ny
      n[q * 3 + 2] += nz
    }
  }
  // Orient outward: the mean normal of the cage points away from the centre.
  let dot = 0
  for (let i = 0; i < v.length; i++) dot += n[i] * v[i]
  const sgn = dot < 0 ? -1 : 1
  for (let i = 0; i < v.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] *= sgn / l
    n[i + 1] *= sgn / l
    n[i + 2] *= sgn / l
  }
  return n
}

/** Copies the right half (x > 0) onto the left half, so the cage stays exactly mirrored. */
function mirrorRight(v: Float64Array): void {
  for (let r = 0; r < RINGS.length; r++) {
    for (let k = 9; k < 16; k++) {
      const a = (r * 16 + (16 - k)) * 3
      const b = (r * 16 + k) * 3
      v[b] = -v[a]
      v[b + 1] = v[a + 1]
      v[b + 2] = v[a + 2]
    }
  }
  // Cap inner points: column 1 mirrors column 3 (stored rows 1..3 x columns 1..3).
  for (let c = 0; c < 2; c++) {
    const base = RINGS.length * 16 + c * 9
    for (let i = 0; i < 3; i++) {
      const a = (base + i * 3 + 2) * 3
      const b = (base + i * 3) * 3
      v[b] = -v[a]
      v[b + 1] = v[a + 1]
      v[b + 2] = v[a + 2]
    }
  }
}

/** Index of the nose tip in the cage (front cap centre). */
export const TIP_INDEX = TOPO.tip

/** Index of the nose ring's first point (top centre); its right half follows, to the bottom centre. */
export const NOSE_RING = (RINGS.length - 1) * 16
