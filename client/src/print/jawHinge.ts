import type { Ring } from 'polygon-clipping'
import type { HeadBase } from '../model/headBase'
import { pointInPoly, type HeadRegions } from '../model/regions'
import { buildMouth, rotateJaw } from '../model/mouth'
import type { Vec3 } from '../geometry/vec'
import { type Solid, merge, orientOutward, transform } from './solid'

/**
 * The hinge of a printed moving jaw. The jaw shell stops at the mouth corners, but the hinge sits
 * further back, inside the cheeks. So the jaw gets an arm on each side: a strap glued into the jaw
 * (printed as one part with it) that runs back inside the cheek, clear of the shell however far
 * the jaw opens, and ends in an eye with a hole. The head gets a boss on the inside of each cheek,
 * shaped to the shell, with a matching hole through the boss and the shell.
 *
 * Both hinge options use the same holes. With bolts, an M5 bolt goes in from outside, through the
 * shell, boss, a washer and the jaw arm, and is held by a locknut. With printed pins (no hardware,
 * good for test fits), a printed pin goes the same way and a printed cap presses onto its end.
 *
 * Everything is built on the left side (x > 0); the right side is its mirror. The hinge axis is
 * parallel to x, as in the 3D preview.
 */

export type JawHingeKind = 'bolt' | 'pins'

export const HINGE = {
  /** Arm thickness (along x) and width. */
  arm: 4,
  armWidth: 12,
  /** Radius of the eye at the end of the arm, and of the boss. */
  eye: 8,
  boss: 8,
  /** How far the boss stands in from the inside of the shell. */
  bossDepth: 3,
  /** Gap between boss and arm: room for a washer. */
  washer: 1,
  /** Gap between the arm and the inside of the cheek, at every opening angle. */
  cheekGap: 2,
  /** Hole for an M5 bolt or the printed pin, through the boss and the arm. */
  hole: 2.75,
  /** Hole in the shell under the boss (the boss narrows it back to `hole`). */
  shellHole: 3.4,
  /** Printed pin: shaft radius, head radius and height; cap radius, height and press-fit hole. */
  pin: 2.45,
  pinHead: 5.5,
  pinHeadHeight: 2,
  cap: 5,
  capHeight: 4,
  capHole: 2.35,
  capDepth: 3,
  /** How far the jaw can open without the arms touching the cheeks (radians). */
  open: (32 * Math.PI) / 180,
}

const SEG = 40

export interface JawHinge {
  /** Hinge axis: parallel to x through (y, z). */
  axis: { y: number; z: number }
  /** Hole to cut in the head shell, in (u, v), left side. */
  shellHole: Ring
  /** Boss on the inside of the left cheek (world). */
  boss: Solid
  /** Left jaw arm with its eye (world), to print with the jaw. */
  arm: Solid
  /** Printed pin and cap, standing on the bed (local) and in place on the left side (world). */
  pin: { local: Solid; world: Solid }
  cap: { local: Solid; world: Solid }
  /** From the outside of the shell to the inside of the jaw arm, along the axis (mm). */
  grip: number
  /** A stock bolt length that reaches through, with room for a washer and nut. */
  boltLength: number
  /** Narrowest gap between the arm and the cheek over the opening swing (mm). */
  clearance: number
  /** Length of the arm's joint with the jaw's wall (mm): short on a shallow jaw. */
  bond: number
}

export function buildJawHinge(model: HeadBase, regions: HeadRegions, wall: number, inset: number): JawHinge {
  const mouth = buildMouth(model, regions)
  const H = mouth.hinge
  const zc = model.zMouthCorner
  const corner = mouth.lip[0]

  // The head's surface across the cheek at (y, z) on the left side: where the line along x meets
  // it, solved for over the surface's own parameters (the muzzle and cheek fluff move the surface
  // off its slice, so the slice at z is not good enough near the mouth). Null where the line
  // misses the head: below it, or in front of the chin.
  const surf = (y: number, z: number) => surfaceAt(model, y, z)
  // x of the surface set `d` in from the outside, at (y, z).
  const xIn = (y: number, z: number, d: number) => {
    const s = surf(y, z)
    return s ? s.x - d / s.nx : 0
  }
  const outerX = (y: number, z: number) => xIn(y, z, inset)
  const innerX = (y: number, z: number) => xIn(y, z, inset + wall)

  // ---- the hole in the shell, in (u, v): the hinge is well behind the muzzle, on a plain slice.
  const th0 = model.sideLocate(H.z, H.y)
  const v0 = model.vOfZ(H.z)
  const eps = 1e-4
  const P = (u: number, v: number) => model.evalUV(u, v)
  const len = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const su = len(P(th0 + eps, v0), P(th0, v0)) / eps
  const sv = len(P(th0, v0 + eps), P(th0, v0)) / eps
  const shellHole: Ring = []
  for (let k = 0; k <= 24; k++) {
    const a = (2 * Math.PI * (k % 24)) / 24
    shellHole.push([th0 + (HINGE.shellHole * Math.cos(a)) / su, v0 + (HINGE.shellHole * Math.sin(a)) / sv])
  }

  // ---- the boss: from just under the outside of the shell to bossDepth inside it
  const bossIn = innerX(H.y, H.z) - HINGE.bossDepth
  const boss = column(H.y, H.z, [HINGE.hole, (HINGE.hole + HINGE.boss) / 2, HINGE.boss], bossIn, (y, z) => outerX(y, z) - 0.4)

  // ---- the arm: from inside the jaw, back to the hinge
  // On the jaw: below the lip line and in front of where the jaw parts from the head.
  const jawPoly = regions.jaw!.L
  const onJaw = (q: { z: number; th: number }) => q.z >= zc && pointInPoly(q.th, model.vOfZ(q.z), jawPoly)
  const lipY = lipAt(mouth.lip)
  const start = armStart(lipY, corner, model.zFront, surf, onJaw)
  const A: [number, number] = [start.y, start.z]
  // Where the jaw is shallow the arm starts narrower, widening to full width a third of the way back.
  const w0 = Math.min(HINGE.armWidth, Math.max(6, start.room))
  const widthAt = (s: number) => w0 + (HINGE.armWidth - w0) * smooth(0, 0.33, s)
  const dir: [number, number] = [A[0] - H.y, A[1] - H.z]
  const dLen = Math.hypot(dir[0], dir[1])
  const t: [number, number] = [dir[0] / dLen, dir[1] / dLen]
  const nrm: [number, number] = [-t[1], t[0]]
  const dEnd = HINGE.hole + 1.5
  const E: [number, number] = [H.y + t[0] * dEnd, H.z + t[1] * dEnd]

  // The inside of the cheek at a point of the arm, as the jaw swings open: the arm must clear it
  // at every angle. Where the swing takes the point into the jaw opening, below the head or into
  // the neck opening there is no shell. Within 10 mm of the jaw's edge the jaw's own wall swings
  // through the same place, so there the arm only has to clear the cheek with the jaw shut.
  const cheekLimit = (y: number, z: number): number => {
    let lim = Infinity
    const here = surf(y, z)
    const steps = here && here.z > zc - 10 ? 0 : 8
    for (let k = 0; k <= steps; k++) {
      const q = rotateJaw([0, y, z], H, (HINGE.open * k) / 8)
      const s = surf(q[1], q[2])
      if (!s || s.x < 1 || onJaw(s)) continue
      if ([...regions.neck, ...regions.hood].some((poly) => pointInPoly(s.th, model.vOfZ(s.z), poly))) continue
      lim = Math.min(lim, s.x - (inset + wall) / s.nx - HINGE.cheekGap)
    }
    return lim
  }
  const embedded = (y: number, z: number) => (surf(y, z) ? outerX(y, z) - 0.4 : -Infinity)
  // The arm's centre line: a foot forward along the jaw under the lip (more joint with the jaw
  // where the jaw is shallow), then straight back to the hinge.
  const N = 28
  const path: { y: number; z: number; w: number; n: [number, number] }[] = []
  start.foot.forEach((f, i) => {
    const b = i + 1 < start.foot.length ? start.foot[i + 1] : { y: A[0], z: A[1] }
    const dy = b.y - f.y
    const dz = b.z - f.z
    const l = Math.hypot(dy, dz) || 1
    // Square to the foot, turned the same way as the rest of the arm's width.
    let fn: [number, number] = [-dz / l, dy / l]
    if (fn[0] * nrm[0] + fn[1] * nrm[1] < 0) fn = [-fn[0], -fn[1]]
    path.push({ y: f.y, z: f.z, w: f.w, n: fn })
  })
  for (let i = 0; i <= N; i++) {
    const s = i / N
    path.push({ y: A[0] + (E[0] - A[0]) * s, z: A[1] + (E[1] - A[1]) * s, w: widthAt(s), n: nrm })
  }
  const raw: { y: number; z: number; emb: number; lim: number; w: number; n: [number, number]; jaw: boolean }[] = []
  for (const { y, z, w: width, n: pn } of path) {
    let emb = Infinity
    let lim = Infinity
    let jaw = true
    for (const o of [-1, 0, 1]) {
      const yy = y + (pn[0] * o * width) / 2
      const zz = z + (pn[1] * o * width) / 2
      emb = Math.min(emb, embedded(yy, zz))
      lim = Math.min(lim, cheekLimit(yy, zz))
      const q = surf(yy, zz)
      jaw &&= !!q && onJaw(q)
    }
    // Stay inside the boss near the hinge.
    if (Math.hypot(y - H.y, z - H.z) < HINGE.boss + HINGE.armWidth) lim = Math.min(lim, bossIn - HINGE.washer)
    raw.push({ y, z, emb, lim, w: width, n: pn, jaw })
  }
  // A shallow jaw can leave the front of the arm off the head: start the arm behind that.
  let i0 = 0
  raw.forEach((r, i) => {
    if (!(r.emb > 1) && i < raw.length / 2) i0 = i + 1
  })
  raw.splice(0, i0)
  const n = raw.length - 1
  // The arm keeps clear of the cheek and flares out no steeper than 2 in 1 as it runs back, so it
  // never jogs sideways in one step. Where it runs over the jaw a web fills from the arm out to
  // the jaw's wall, so the arm prints as one with the jaw.
  const step = raw.map((r, i) => (i < n ? Math.hypot(raw[i + 1].y - r.y, raw[i + 1].z - r.z) : 0))
  const xs = raw.map((r) => Math.min(r.lim, r.emb))
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i <= n; i++) xs[i] = Math.min(xs[i], xs[i - 1] + 2 * step[i - 1])
    for (let i = n - 1; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] + 2 * step[i])
  }
  const inJaw = raw.map((r) => r.jaw)
  const samples = raw.map((r, i) => ({ y: r.y, z: r.z, x: xs[i], w: r.w, n: r.n, outer: inJaw[i] ? Math.max(xs[i], r.emb) : xs[i] }))
  let clearance = Infinity
  // The eye lines up with the end of the arm.
  const xEye = samples[n].x
  // How far the arm runs over the jaw, joined to its wall.
  let bond = 0
  for (let i = 0; i < n; i++) if (inJaw[i] && inJaw[i + 1]) bond += step[i]
  samples.forEach((s, i) => {
    if (Number.isFinite(raw[i].lim) && !inJaw[i]) clearance = Math.min(clearance, raw[i].lim + HINGE.cheekGap - s.x)
  })
  const strap = sweep(samples, HINGE.arm)
  const eye = lathe(
    [
      [HINGE.hole, 0],
      [HINGE.eye, 0],
      [HINGE.eye, HINGE.arm],
      [HINGE.hole, HINGE.arm],
    ],
    true,
  )
  // Eye axis along x: local z runs from the arm's inner face outward.
  const toAxis = (x0: number) => (p: Vec3): Vec3 => [x0 + p[2], H.y + p[0], H.z + p[1]]
  const arm = merge(strap, orientOutward(transform(eye, toAxis(xEye - HINGE.arm))))

  // ---- pin and cap
  const grip = outerX(H.y, H.z) - (xEye - HINGE.arm)
  const shaft = grip + HINGE.capDepth - 0.5
  const pinLocal = lathe([
    [0, 0],
    [HINGE.pinHead, 0],
    [HINGE.pinHead, HINGE.pinHeadHeight],
    [HINGE.pin, HINGE.pinHeadHeight],
    [HINGE.pin, HINGE.pinHeadHeight + shaft],
    [0, HINGE.pinHeadHeight + shaft],
  ])
  const capLocal = lathe([
    [0, 0],
    [HINGE.cap, 0],
    [HINGE.cap, HINGE.capHeight],
    [HINGE.capHole, HINGE.capHeight],
    [HINGE.capHole, HINGE.capHeight - HINGE.capDepth],
    [0, HINGE.capHeight - HINGE.capDepth],
  ])
  // In place: the pin's head on the outside of the shell, the shaft pointing in (−x); the cap on
  // the end of the shaft, open side facing out.
  const xOut = outerX(H.y, H.z)
  const inward = (x0: number) => (p: Vec3): Vec3 => [x0 - p[2], H.y + p[1], H.z + p[0]]
  const pinWorld = orientOutward(transform(pinLocal, inward(xOut + HINGE.pinHeadHeight)))
  // The cap's open end against the inside of the arm, its closed end facing into the head.
  const capWorld = orientOutward(transform(capLocal, toAxis(xEye - HINGE.arm - HINGE.capHeight)))
  // Bolt: through the shell, boss, washer and arm, then a washer and a nyloc nut (about 6 mm).
  const boltLength = [16, 20, 25, 30, 35, 40, 45, 50].find((l) => l >= grip + 7) ?? Math.ceil((grip + 7) / 5) * 5

  return {
    axis: H,
    shellHole,
    boss,
    arm,
    pin: { local: pinLocal, world: pinWorld },
    cap: { local: capLocal, world: capWorld },
    grip,
    boltLength,
    clearance,
    bond,
  }
}

/** Where the line along x through (y, z) meets the left side of the head, by Newton's method. */
export function surfaceAt(model: HeadBase, y: number, z: number): { x: number; nx: number; z: number; th: number } | null {
  const clampZ = (v: number) => Math.min(model.zFront, Math.max(model.zBack, v))
  let sz = clampZ(z)
  let th = model.sideLocate(sz, y)
  let p = model.point(sz, th)
  for (let it = 0; it < 16; it++) {
    const ry = p[1] - y
    const rz = p[2] - z
    if (Math.hypot(ry, rz) < 0.05) break
    const hz = 0.25
    const ht = 1e-3
    const pz = model.point(sz + hz, th)
    const pt = model.point(sz, th + ht)
    const a = (pz[1] - p[1]) / hz
    const b = (pt[1] - p[1]) / ht
    const c = (pz[2] - p[2]) / hz
    const d = (pt[2] - p[2]) / ht
    const det = a * d - b * c
    if (Math.abs(det) < 1e-9) break
    let dz = (-d * ry + b * rz) / det
    let dt = (c * ry - a * rz) / det
    const k = Math.min(1, 10 / Math.abs(dz || 1e-9), 0.3 / Math.abs(dt || 1e-9))
    dz *= k
    dt *= k
    sz = clampZ(sz + dz)
    th = Math.min(Math.PI - 1e-3, Math.max(1e-3, th + dt))
    p = model.point(sz, th)
  }
  if (Math.hypot(p[1] - y, p[2] - z) > 0.5 || p[0] <= 0) return null
  return { x: p[0], nx: Math.max(0.35, model.normal(sz, th)[0]), z: sz, th }
}

/** The lip line's height at z: the first crossing from the mouth corner forward. */
function lipAt(lip: Vec3[]): (z: number) => number {
  return (z: number) => {
    if (z <= lip[0][2]) return lip[0][1]
    for (let i = 1; i < lip.length; i++) {
      const a = lip[i - 1]
      const b = lip[i]
      if ((a[2] - z) * (b[2] - z) <= 0 && a[2] !== b[2]) return a[1] + ((b[1] - a[1]) * (z - a[2])) / (b[2] - a[2])
    }
    return lip[lip.length - 1][1]
  }
}

/**
 * Where the arm starts, inside the jaw: a little in front of the mouth corner, high on the jaw's
 * side wall just under the lip, where that wall is tallest. That keeps the arm close to level with
 * the hinge, so it swings through the wide part of the cheek as the jaw opens rather than down
 * into the throat; and off the chin, where the two arms would meet. `room` is the height of side
 * wall there, and `foot` the points of a short foot on forward along the wall (front first).
 */
function armStart(
  lipY: (z: number) => number,
  corner: Vec3,
  zFront: number,
  surf: (y: number, z: number) => { x: number; nx: number; z: number; th: number } | null,
  onJaw: (q: { z: number; th: number }) => boolean,
): { y: number; z: number; room: number; foot: { y: number; z: number; w: number }[] } {
  // The run of the jaw's side wall down from the lip at z: on the jaw, facing out, no folds.
  const runAt = (z: number) => {
    let top = NaN
    let bottom = NaN
    let px = NaN
    for (let y = lipY(z) + 2; y > lipY(z) - 70; y -= 1) {
      const q = surf(y, z)
      const ok = !!q && q.nx >= 0.45 && onJaw(q) && !(Math.abs(q.x - px) > 3)
      if (ok && Number.isNaN(top)) top = y
      if (ok) bottom = y
      else if (!Number.isNaN(top)) break
      px = q ? q.x : NaN
    }
    if (Number.isNaN(top)) return { top: lipY(z) - 3, room: -Infinity }
    // A little off the lip, where the jaw parts from the head, and off the turn under the chin.
    return { top: top - 1.5, room: top - bottom - 3 }
  }
  let best = { z: corner[2] + 12, top: lipY(corner[2] + 12) - 3, room: -Infinity, score: -Infinity }
  for (let dz = 2; dz <= 26; dz += 2) {
    const z = corner[2] + dz
    if (z > zFront - 4) break
    const r = runAt(z)
    const score = Math.min(r.room, HINGE.armWidth + 2) - 0.1 * Math.abs(dz - 12)
    if (score > best.score) best = { z, ...r, score }
  }
  const { z, top } = best
  const room = Math.max(4, best.room)
  const w = Math.min(HINGE.armWidth, Math.max(6, room))
  // The foot: on forward along the jaw while there is room, up to 12 mm.
  const foot: { y: number; z: number; w: number }[] = []
  for (let dz = 2.5; dz <= 12; dz += 2.5) {
    if (z + dz > zFront - 4) break
    const r = runAt(z + dz)
    if (r.room < 5) break
    const fw = Math.min(HINGE.armWidth, Math.max(6, r.room))
    foot.push({ y: r.top - fw / 2, z: z + dz, w: fw })
  }
  return { y: top - w / 2, z, room, foot: foot.reverse() }
}

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * A round column along x through (cy, cz): rings at `radii` (the first may be 0 for a solid
 * column, or a hole radius), with a flat end at x = x0 and the other end following `x1(y, z)`.
 */
export function column(cy: number, cz: number, radii: number[], x0: number, x1: (y: number, z: number) => number, seg = SEG): Solid {
  const positions: number[] = []
  const indices: number[] = []
  const solidCore = radii[0] === 0
  const rings = solidCore ? radii.slice(1) : radii
  const nr = rings.length
  const vid = (face: 0 | 1, k: number, j: number) => face * nr * seg + k * seg + (j % seg)
  for (const face of [0, 1] as const) {
    for (const r of rings) {
      for (let j = 0; j < seg; j++) {
        const a = (2 * Math.PI * j) / seg
        const y = cy + r * Math.cos(a)
        const z = cz + r * Math.sin(a)
        positions.push(face === 1 ? x1(y, z) : x0, y, z)
      }
    }
  }
  const centre = [0, 1].map((face) => {
    if (!solidCore) return -1
    positions.push(face === 1 ? x1(cy, cz) : x0, cy, cz)
    return positions.length / 3 - 1
  })
  // Ends: the x1 end faces +x, the x0 end −x (CCW in (y, z) faces +x).
  for (const face of [0, 1] as const) {
    const tri = (a: number, b: number, c: number) => (face === 1 ? indices.push(a, b, c) : indices.push(a, c, b))
    for (let k = 0; k + 1 < nr; k++) {
      for (let j = 0; j < seg; j++) {
        const a = vid(face, k, j)
        const b = vid(face, k + 1, j)
        const c = vid(face, k + 1, j + 1)
        const d = vid(face, k, j + 1)
        tri(a, b, c)
        tri(a, c, d)
      }
    }
    if (solidCore) for (let j = 0; j < seg; j++) tri(centre[face], vid(face, 0, j), vid(face, 0, j + 1))
  }
  // Outer wall faces out; the hole's wall faces the axis.
  for (let j = 0; j < seg; j++) {
    const o1 = vid(1, nr - 1, j)
    const o2 = vid(1, nr - 1, j + 1)
    const i1 = vid(0, nr - 1, j)
    const i2 = vid(0, nr - 1, j + 1)
    indices.push(o1, i1, o2, o2, i1, i2)
    if (!solidCore) {
      const a1 = vid(1, 0, j)
      const a2 = vid(1, 0, j + 1)
      const b1 = vid(0, 0, j)
      const b2 = vid(0, 0, j + 1)
      indices.push(a1, a2, b1, a2, b2, b1)
    }
  }
  return orientOutward({ positions, indices })
}

/**
 * Revolve a profile of (radius, height) points about the z axis. An open profile must start and
 * end on the axis (radius 0); a closed one is a loop off the axis.
 */
export function lathe(profile: [number, number][], closed = false, seg = SEG): Solid {
  const positions: number[] = []
  const indices: number[] = []
  const ids: number[][] = profile.map(([r, h]) => {
    if (r === 0) {
      positions.push(0, 0, h)
      return [positions.length / 3 - 1]
    }
    const ring: number[] = []
    for (let j = 0; j < seg; j++) {
      const a = (2 * Math.PI * j) / seg
      positions.push(r * Math.cos(a), r * Math.sin(a), h)
      ring.push(positions.length / 3 - 1)
    }
    return ring
  })
  const n = profile.length
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const A = ids[k]
    const B = ids[(k + 1) % n]
    for (let j = 0; j < seg; j++) {
      const a1 = A[j % A.length]
      const a2 = A[(j + 1) % A.length]
      const b1 = B[j % B.length]
      const b2 = B[(j + 1) % B.length]
      if (A.length > 1) indices.push(a1, b1, a2)
      if (B.length > 1) indices.push(a2, b1, b2)
    }
  }
  return orientOutward({ positions, indices })
}

/**
 * A bar of rectangular section along a path of samples: its outer face through the samples, its
 * width across the path in (y, z), and `thick` measured square to the bar (width per sample), toward the axis (−x),
 * so a bar that runs at a slant across the cheek keeps its full thickness.
 */
function sweep(samples: { y: number; z: number; x: number; w: number; n: [number, number]; outer?: number }[], thick: number): Solid {
  const positions: number[] = []
  const indices: number[] = []
  samples.forEach((s, i) => {
    const w: Vec3 = [0, s.n[0], s.n[1]]
    const a = samples[Math.max(0, i - 1)]
    const b = samples[Math.min(samples.length - 1, i + 1)]
    const tan: Vec3 = [b.x - a.x, b.y - a.y, b.z - a.z]
    // Square to the bar and to its width; pointing inward.
    let d: Vec3 = [tan[1] * w[2] - tan[2] * w[1], tan[2] * w[0] - tan[0] * w[2], tan[0] * w[1] - tan[1] * w[0]]
    const l = Math.hypot(d[0], d[1], d[2]) || 1
    d = [d[0] / l, d[1] / l, d[2] / l]
    if (d[0] > 0) d = [-d[0], -d[1], -d[2]]
    for (const [o, k] of [
      [-1, 0],
      [1, 0],
      [1, thick],
      [-1, thick],
    ]) {
      // The outer face may stand further out than the bar (a web out to the jaw's wall).
      const x = k === 0 ? Math.max(s.x, s.outer ?? s.x) : s.x + d[0] * k
      positions.push(x, s.y + (w[1] * o * s.w) / 2 + d[1] * k, s.z + (w[2] * o * s.w) / 2 + d[2] * k)
    }
  })
  const m = samples.length
  for (let i = 0; i + 1 < m; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k
      const b = i * 4 + ((k + 1) % 4)
      const c = (i + 1) * 4 + ((k + 1) % 4)
      const d = (i + 1) * 4 + k
      indices.push(a, b, c, a, c, d)
    }
  }
  indices.push(0, 2, 1, 0, 3, 2)
  const e = (m - 1) * 4
  indices.push(e, e + 1, e + 2, e, e + 2, e + 3)
  return orientOutward({ positions, indices })
}
