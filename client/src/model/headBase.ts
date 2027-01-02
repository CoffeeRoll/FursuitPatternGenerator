import type { Details } from './details'
import type { Vec3 } from '../geometry/vec'
import type { EyeOutline } from './eyeShape'
import type { HeadParams } from './params'
import type { Beak } from './beak'
import type { EarAnchor, EyeFrame, LipLine, SurfaceParam } from './headModel'

export type { EarAnchor, EyeFrame, LipLine, SurfaceParam } from './headModel'

/**
 * Which head base a design is built on. The valid ids are the keys of `BASES` in `bases.ts`;
 * `classic` is the original head model, and a design without a base is classic.
 */
export type BaseId = string

/**
 * What the rest of the app needs from a head base: a parametric surface over
 * (u = theta in [-pi, pi], v in [0, 1]) plus the landmarks the seams and features attach to.
 *
 * Every base must keep these invariants (nothing checks them at run time):
 * - +Y up, +Z forward, +X the character's left; the cranium centre near the origin, the face at +z.
 * - theta 0 = top centre, +pi/2 = left, +-pi = bottom centre; v = normalised arc length along z,
 *   0 at the front pole (`zFront`), 1 at the back pole (`zBack`), with `zFront` > `zBack`.
 * - Sphere topology: `point(zFront, theta)` is one point for every theta (likewise at `zBack`).
 * - Mirror symmetry: `point(z, -theta)` is `point(z, theta)` with x negated (normals too).
 * - The slice parameter z is close to world z (`paramOf(q).z` is about `q[2]`).
 * - Each z-slice is star-shaped around its centre line; `radialOffset(q)` < 0 means inside.
 * - The front pole lies inside `noseOutline()` with margin at every slider setting.
 * - Normals point outward and survive a 26 mm inward offset without folding.
 * - The base is a pure function of (params, options) and rebuilds from its `tables`.
 */
export interface HeadBase {
  readonly base: BaseId
  /** The design's sliders. Shared feature sliders (eyes, ears, mouth interior, fit) are read from here. */
  readonly p: HeadParams

  // ---- the surface
  readonly zFront: number
  readonly zBack: number
  readonly meridianLength: number
  point(z: number, theta: number): Vec3
  evalUV(u: number, v: number): Vec3
  normal(z: number, theta: number): Vec3
  ring(z: number, thetas: ArrayLike<number>, out: Float32Array, offset: number): void
  vOfZ(z: number): number
  zOfV(v: number): number
  paramOf(q: Vec3): SurfaceParam
  project(target: Vec3, guess: SurfaceParam, iterations?: number): SurfaceParam
  radialOffset(q: Vec3): number
  frontLocate(x: number, y: number): SurfaceParam
  sideLocate(z: number, y: number): number
  topLocate(x: number, z: number): number
  bottomLocate(x: number, z: number): number
  tangentFrame(param: SurfaceParam): { center: Vec3; normal: Vec3; e1: Vec3; e2: Vec3 }
  exitDistance(o: Vec3, d: Vec3, inset?: number, tMax?: number): number | null
  entryDistance(o: Vec3, d: Vec3, tMax?: number): number | null
  flatBedAt?(q: Vec3): { h: number; n: Vec3 } | null
  dimensions(): { width: number; height: number; length: number }
  wearerHead(): { center: Vec3; radii: Vec3 }

  // ---- landmarks
  readonly eye: EyeFrame
  readonly eyeOutline: EyeOutline
  eyeShape(t: number): [number, number]
  readonly ear: EarAnchor
  readonly lip: LipLine
  readonly zMouthCorner: number
  readonly zSeamCorner: number
  readonly zStop: number
  readonly zFace: number
  /**
   * A point standing for the cheek. Only cheek fluff reads it, through `paramOf`, so only its
   * depth (z) and its direction around the slice centre (theta) matter. Classic gives the centre
   * of its cheek bulge (inside the head); TableSurface's `placeCheek` gives the surface point.
   */
  readonly cheekCenter: Vec3
  readonly cheekParam: SurfaceParam
  /** Layout scale lengths: half the skull width, height and length. */
  readonly A: number
  readonly B: number
  readonly C: number
  /**
   * The nose opening's edge on the left half, as (theta, v) points with theta strictly
   * increasing from 0 (top centre) to pi (bottom centre). `buildNose` mirrors and closes it.
   */
  noseOutline(): [number, number][]
  /** Size of the cheek marking (classic: the Cheek spread slider). */
  readonly cheekRadius: number
  /** Seam layout angles where a base differs from classic (mouth corner 112 deg, muzzle top 36 deg). */
  readonly layout?: Partial<{ thetaMouth: number; thetaMuzzleTop: number }>
  /** Transferable data (numbers and typed arrays) the base rebuilds itself from on the main thread. */
  readonly tables: object
  /** A bird's beak, built along with the head (a separate part over the nose region); absent on mammals. */
  readonly beak?: Beak
  /** True for a head without ears (birds): no ear parts, pattern pieces or printed ears. */
  readonly earless?: boolean
  /** The head without its details at (u, v): what details are placed and sculpted on. With `setDetails`. */
  plainAt?(u: number, v: number): Vec3
  /** Puts a design's sculpted details on the head (see details.ts); absent on a base without them. */
  setDetails?(details: Details | undefined, which: 'base' | 'all'): void
  /**
   * A mask head's shell edge: the base (foam or print) is a shell over the face that stops there,
   * and a fabric hood covers the rest of the head. Absent on a helmet head (the base goes all round).
   */
  readonly shellEdge?: ShellEdge
}

/** Where a mask head's shell stops and its hood begins. */
export interface ShellEdge {
  /** How far (mm) a point of the head is behind the edge: negative on the shell, positive on the hood. */
  behind(x: Vec3): number
  /** Width (mm) of the band behind the edge over which the surface eases in to the hood. */
  band: number
}
