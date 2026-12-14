import type { HeadModel } from './headModel'
import type { HeadRegions } from './regions'
import { type Vec3, clamp, lerp } from '../geometry/vec'

/**
 * Mouth geometry shared by the 3D preview and the pattern: the upper lip line,
 * the jaw hinge, and the mouth lining (a flat palate above, a sagging trough
 * below) that spans the lip lines of both sides.
 */
export interface MouthGeometry {
  /** Left upper lip line in rest pose, from the mouth corner (0) to the centre under the nose (last). */
  lip: Vec3[]
  /** Cumulative 3D length along the lip line. */
  lipArc: number[]
  /** Cumulative length of the lip line projected on the YZ plane (palate development). */
  palateArc: number[]
  /** Depth of the lower lining below the lip line, per lip sample. */
  sag: number[]
  /** Index of the lip sample where the line turns under the nose (canine position). */
  canineIndex: number
  /** Hinge axis: parallel to X through (y, z). */
  hinge: { y: number; z: number }
  lipLength: number
}

const N = 48

export function buildMouth(model: HeadModel, regions: HeadRegions): MouthGeometry {
  const p = model.p
  // 3D points of the lip polyline, then resample evenly by length.
  const raw = regions.lip.map(([u, v]) => model.evalUV(u, v))
  const rawArc = [0]
  for (let i = 1; i < raw.length; i++) rawArc.push(rawArc[i - 1] + dist(raw[i], raw[i - 1]))
  const total = rawArc[rawArc.length - 1]
  const lip: Vec3[] = []
  for (let k = 0; k < N; k++) lip.push(sampleAt(raw, rawArc, (total * k) / (N - 1)))
  // force the last point onto the centre line
  lip[N - 1] = [0, lip[N - 1][1], lip[N - 1][2]]

  const lipArc = [0]
  const palateArc = [0]
  for (let i = 1; i < N; i++) {
    lipArc.push(lipArc[i - 1] + dist(lip[i], lip[i - 1]))
    palateArc.push(palateArc[i - 1] + Math.hypot(lip[i][1] - lip[i - 1][1], lip[i][2] - lip[i - 1][2]))
  }

  // The corner of the nose base: first raw point that leaves the straight mouth seam.
  const tMo = regions.seamKey.thetaMouth
  let cornerRaw = regions.lip.findIndex(([u]) => u > tMo + 1e-6)
  if (cornerRaw < 0) cornerRaw = regions.lip.length - 1
  const sCanine = Math.max(0, rawArc[cornerRaw] - 6)
  let canineIndex = 0
  for (let i = 0; i < N; i++) if (lipArc[i] <= (sCanine * lipArc[N - 1]) / total) canineIndex = i

  const sag: number[] = []
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1)
    const [, y, z] = lip[i]
    const chinY = model.point(clamp(z, model.zBack + 1, model.zFront - 1), Math.PI)[1]
    const room = Math.max(4, 0.7 * (y - chinY))
    sag.push(clamp(p.mouthDepth * (0.65 + 0.35 * Math.sin(Math.PI * t)), 4, room))
  }

  const corner = lip[0]
  const hinge = { y: corner[1] + 6, z: corner[2] - p.jawHingeBack }
  return { lip, lipArc, palateArc, sag, canineIndex, hinge, lipLength: lipArc[N - 1] }
}

/** Rotate a rest-pose point of the lower jaw open by `angle` (radians) around the hinge. */
export function rotateJaw(p: Vec3, hinge: { y: number; z: number }, angle: number): Vec3 {
  const dy = p[1] - hinge.y
  const dz = p[2] - hinge.z
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [p[0], hinge.y + dy * c - dz * s, hinge.z + dy * s + dz * c]
}

/** Point on the lower lining: s in [-1, 1] across, sample index i (fractional allowed). */
export function troughPoint(m: MouthGeometry, i: number, s: number): Vec3 {
  const [x, y, z] = lerpLip(m, i)
  const sag = lerpArr(m.sag, i)
  return [s * x, y - sag * Math.sqrt(Math.max(0, 1 - s * s)), z]
}

export function palatePoint(m: MouthGeometry, i: number, s: number): Vec3 {
  const [x, y, z] = lerpLip(m, i)
  return [s * x, y, z]
}

export function lerpLip(m: MouthGeometry, i: number): Vec3 {
  const a = Math.max(0, Math.min(m.lip.length - 1, Math.floor(i)))
  const b = Math.min(m.lip.length - 1, a + 1)
  const t = i - a
  return [lerp(m.lip[a][0], m.lip[b][0], t), lerp(m.lip[a][1], m.lip[b][1], t), lerp(m.lip[a][2], m.lip[b][2], t)]
}

function lerpArr(arr: number[], i: number): number {
  const a = Math.max(0, Math.min(arr.length - 1, Math.floor(i)))
  const b = Math.min(arr.length - 1, a + 1)
  return lerp(arr[a], arr[b], i - a)
}

/** Half the perimeter of an ellipse with semi-axes a, b (Ramanujan). */
export function halfEllipseArc(a: number, b: number): number {
  if (a < 1e-9 || b < 1e-9) return 2 * Math.max(a, b)
  return (Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))) / 2
}

/** Lip-arc positions (mm from the corner) of teeth for a style. */
export function toothPositions(m: MouthGeometry, style: 'fangs' | 'full', toothSize: number): { s: number; canine: boolean }[] {
  const sCanine = m.lipArc[m.canineIndex]
  if (style === 'fangs') return [{ s: sCanine, canine: true }]
  const out: { s: number; canine: boolean }[] = [{ s: sCanine, canine: true }]
  const step = toothSize * 1.15
  // molars / premolars behind the canine
  for (let s = sCanine - step * 1.1; s > 8; s -= step) out.push({ s, canine: false })
  // incisors in front of it (smaller), stopping short of the centre
  for (let s = sCanine + step * 0.95; s < m.lipLength - step * 0.3; s += step * 0.75) out.push({ s, canine: false })
  return out.sort((a, b) => a.s - b.s)
}

/** Fractional lip sample index at arc length s. */
export function indexAtArc(m: MouthGeometry, s: number): number {
  const arc = m.lipArc
  if (s <= 0) return 0
  for (let i = 1; i < arc.length; i++) {
    if (arc[i] >= s) return i - 1 + (s - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1])
  }
  return arc.length - 1
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function sampleAt(pts: Vec3[], arc: number[], s: number): Vec3 {
  for (let i = 1; i < pts.length; i++) {
    if (arc[i] >= s) {
      const t = (s - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1])
      const a = pts[i - 1]
      const b = pts[i]
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
    }
  }
  return pts[pts.length - 1]
}

/** Size and placement of the tongue (shared by the 3D view and the pattern). */
export function tongueSize(m: MouthGeometry, lengthFrac: number, widthFrac: number) {
  const last = m.lip.length - 1
  const zFront = m.lip[last][2] - 8
  const zCorner = m.lip[0][2]
  const L = Math.max(20, lengthFrac * (zFront - zCorner))
  const widest = Math.max(...m.lip.map((q) => q[0]))
  const W = widthFrac * widest
  return { L, W, T: Math.max(6, W * 0.32), z0: zFront - L, zFront }
}

/** Plan-view half width of the tongue at xi in [-1 (back), 1 (tip)]. */
export function tongueHalfWidth(W: number, xi: number): number {
  return W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(xi), 3)), 1 / 3)
}
