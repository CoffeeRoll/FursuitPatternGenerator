import { add, clamp, cross, DEG, dot, normalize, rotateAround, scale, sub, type Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'
import type { Hair } from './hair'
import type { HeadParams } from './params'
import { EarModel } from './earModel'
import { FurPatch, PATCH_BASE_OFFSET, type PatchAnchor } from './furPatch'
import { gridNormal, surfaceGrid } from './surfaceGrid'

/**
 * Hair built from locks: separate tufts of long fur, each sewn to the head fur along a short root
 * line, the way makers build messy, spiky or layered hair.
 *
 * Roots live in the scalp frame the hair puff uses: s runs back along the top centre line from
 * the hairline (mm along the surface, + toward the back of the head) and w runs across it (mm,
 * + toward the character's left). A lock leaves its root in a direction on the head (0° back,
 * 90° left, 180° forward), rises by its lift, curls up or under, bends sideways (twist) and sags
 * with gravity by how stiff its build is. Its spine is kept out of the head and, roughly, the ears.
 *
 * Messiness is applied when the hair is evaluated, from the seed and each lock's id, so editing or
 * adding one lock never reshuffles the others.
 */

export type LockTip = 'point' | 'round' | 'blunt' | 'fork'
/** flat: one layer of long fur sewn by its root; double: a mirrored pair sewn fur-in and turned; stuffed: a stuffed spike. */
export type LockBuild = 'flat' | 'double' | 'stuffed'
export type LockPreset = 'messy' | 'spiky' | 'bangs' | 'mohawk' | 'swept' | 'tuft'

export interface HairLock {
  /** Stable id: messiness, picking and the pattern follow it. */
  id: string
  /** Sewing order: 0 is sewn first, at the back and bottom; higher layers lie on top. */
  layer: number
  /** Centre of the root line in the scalp frame (s back, w left; mm). */
  root: [number, number]
  /** Length of the root line (mm). */
  rootWidth: number
  /** Turn of the root line from square across the lock (degrees). */
  rootTurn: number
  /** Direction on the head (degrees: 0 back, 90 left, 180 forward, −90 right). */
  direction: number
  /** Finished length from root to tip, fur included (mm). */
  length: number
  /** How much the lock stands up off the head (0 lies down, 1 stands straight up). */
  lift: number
  /** Curls up (+) or under (−), −1..1. */
  curl: number
  /** Bends sideways, −1..1 (+ toward larger w for a lock pointing back); its mirror image bends the other way. */
  twist: number
  tip: LockTip
  /** How much the lock narrows from root to tip (0..1). */
  taper: number
  build: LockBuild
  /** Fur colour; null = the hair's. */
  color: string | null
  /** Pile of its fur (mm); null = the hair's. */
  pile: number | null
  /** Also make its mirror image on the other side of the head. */
  mirror: boolean
}

export interface HairLocks {
  kind: 'locks'
  enabled: boolean
  /** The generator the locks came from; 'custom' once they are edited by hand. */
  preset: LockPreset | 'custom'
  locks: HairLock[]
  /** How much each lock strays from its set pose (0..1), from the seed and the lock's id. */
  messiness: number
  seed: number
  /** Fur colour; null = the head's base colour. */
  color: string | null
  /** Pile of the locks' long fur (mm). */
  pile: number
  /** Scales every lock's length. */
  length: number
  /** Added to every lock's lift. */
  lift: number
  /** A long-fur patch under the roots, hiding the head fur between them. */
  base: { enabled: boolean; puff: number }
}

export const LOCK_TIPS: readonly LockTip[] = ['point', 'round', 'blunt', 'fork']
export const LOCK_BUILDS: readonly LockBuild[] = ['flat', 'double', 'stuffed']
export const LOCK_PRESETS: readonly LockPreset[] = ['messy', 'spiky', 'bangs', 'mohawk', 'swept', 'tuft']

/** Limits of a lock's settings. The smallest root width and length keep a lock buildable. */
export const LOCK_LIMITS = {
  layer: { min: 0, max: 9, step: 1 },
  s: { min: -60, max: 320, step: 1 },
  w: { min: -160, max: 160, step: 1 },
  rootWidth: { min: 15, max: 80, step: 1 },
  rootTurn: { min: -60, max: 60, step: 1 },
  direction: { min: -180, max: 180, step: 1 },
  length: { min: 30, max: 260, step: 1 },
  lift: { min: 0, max: 1, step: 0.05 },
  curl: { min: -1, max: 1, step: 0.05 },
  twist: { min: -1, max: 1, step: 0.05 },
  taper: { min: 0, max: 1, step: 0.05 },
  pile: { min: 10, max: 150, step: 1 },
} as const

export const HAIR_LOCKS_LIMITS = {
  messiness: { min: 0, max: 1, step: 0.05 },
  seed: { min: 0, max: 99999, step: 1 },
  pile: { min: 10, max: 150, step: 1 },
  length: { min: 0.5, max: 1.6, step: 0.05 },
  lift: { min: -0.5, max: 0.5, step: 0.05 },
  basePuff: { min: 0, max: 40, step: 1 },
} as const

export const MAX_LOCKS = 80
/** Messiness shortens a lock by whole steps of this (mm), trimmed off its tip, so the cut list keeps the set sizes. */
export const LENGTH_STEP = 10

const HEX = /^#[0-9a-fA-F]{6}$/
const ID = /^[A-Za-z0-9_-]{1,24}$/

const num = (v: unknown, lim: { min: number; max: number }, f: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : f
const color = (v: unknown) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null)
const pick = <T extends string>(v: unknown, all: readonly T[], f: T): T => (all.includes(v as T) ? (v as T) : f)
/** An angle in degrees brought into (−180, 180]. */
export const wrapDeg = (a: number) => {
  const x = ((((a + 180) % 360) + 360) % 360) - 180
  return x === -180 ? 180 : x
}

export function defaultLock(id: string): HairLock {
  return {
    id,
    layer: 0,
    root: [60, 0],
    rootWidth: 30,
    rootTurn: 0,
    direction: 0,
    length: 90,
    lift: 0.3,
    curl: 0,
    twist: 0,
    tip: 'point',
    taper: 0.5,
    build: 'flat',
    color: null,
    pile: null,
    mirror: false,
  }
}

export function sanitizeLock(input: unknown, id: string): HairLock {
  const d = defaultLock(id)
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const L = LOCK_LIMITS
  const root = Array.isArray(o.root) ? o.root : []
  return {
    id,
    layer: Math.round(num(o.layer, L.layer, d.layer)),
    root: [num(root[0], L.s, d.root[0]), num(root[1], L.w, d.root[1])],
    rootWidth: num(o.rootWidth, L.rootWidth, d.rootWidth),
    rootTurn: num(o.rootTurn, L.rootTurn, d.rootTurn),
    direction: typeof o.direction === 'number' && Number.isFinite(o.direction) ? wrapDeg(o.direction) : d.direction,
    length: num(o.length, L.length, d.length),
    lift: num(o.lift, L.lift, d.lift),
    curl: num(o.curl, L.curl, d.curl),
    twist: num(o.twist, L.twist, d.twist),
    tip: pick(o.tip, LOCK_TIPS, d.tip),
    taper: num(o.taper, L.taper, d.taper),
    build: pick(o.build, LOCK_BUILDS, d.build),
    color: color(o.color),
    pile: o.pile === null || o.pile === undefined ? null : num(o.pile, L.pile, 80),
    mirror: o.mirror === true,
  }
}

/** A fresh lock id not used by any of these locks. */
export function newLockId(locks: readonly { id: string }[], prefix = 'k'): string {
  const used = new Set(locks.map((l) => l.id))
  for (let i = 1; ; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`
}

export function sanitizeHairLocks(input: unknown): HairLocks {
  const d = hairLocksPreset('messy', 1)
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const H = HAIR_LOCKS_LIMITS
  const raws: unknown[] = Array.isArray(o.locks) ? o.locks.slice(0, MAX_LOCKS) : []
  // Valid ids are kept first (the first of each); junk and repeated ids then get new ones that clash with none.
  const taken = new Set<string>()
  const kept = raws.map((x) => {
    const raw = x && typeof x === 'object' ? (x as Record<string, unknown>).id : undefined
    if (typeof raw !== 'string' || !ID.test(raw) || taken.has(raw)) return null
    taken.add(raw)
    return raw
  })
  const locks: HairLock[] = raws.map((x, i) => {
    let id = kept[i]
    for (let n = 1; !id; n++) if (!taken.has(`k${n}`)) id = `k${n}`
    taken.add(id)
    return sanitizeLock(x, id)
  })
  const base = o.base && typeof o.base === 'object' ? (o.base as Record<string, unknown>) : {}
  return {
    kind: 'locks',
    enabled: o.enabled === true,
    preset: pick(o.preset, [...LOCK_PRESETS, 'custom'] as const, 'custom'),
    locks,
    messiness: num(o.messiness, H.messiness, 0),
    seed: Math.round(num(o.seed, H.seed, 1)),
    color: color(o.color),
    pile: num(o.pile, H.pile, d.pile),
    length: num(o.length, H.length, 1),
    lift: num(o.lift, H.lift, 0),
    base: { enabled: base.enabled === true, puff: num(base.puff, H.basePuff, 0) },
  }
}

// ---------------------------------------------------------------------------- messiness

/** A number in [−1, 1) from the seed, a lock id and a channel: the same inputs always give the same number. */
export function lockJitter(seed: number, id: string, channel: number): number {
  let h = 0x811c9dc5 ^ Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca6b)
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  h = Math.imul(h, 0x297a2d39)
  h ^= h >>> 15
  return ((h >>> 0) / 4294967296) * 2 - 1
}

/** The pose a lock takes once the hair's messiness and global length and lift are applied. */
export interface LockPose {
  direction: number
  length: number
  lift: number
  curl: number
  twist: number
}

/** How strongly a hair's messiness moves its locks: slowly at first and faster towards the top, so a little messiness
 * (0.2) keeps the hair neat and a lot (0.8) is clearly messier (in a straight line, 0.2 and 0.8 looked much alike). */
export function messAmount(messiness: number): number {
  return 0.12 * messiness + 1.4 * messiness * messiness
}

/** How far a lock set in `direction` (degrees) points from straight forward (0 forward over the brow, 180 back). */
export function offForward(direction: number): number {
  return Math.abs((((direction % 360) + 360) % 360) - 180)
}

/** How much a lock lies back over the top of the head (the crown, between the ears): set back, rooted in front of s 110.
 * Messiness turns, curls and lifts these little and never trims them: they cover the crown, and turned, curled under or
 * trimmed at high messiness they left it bare (the fox's crown 69 -> 56 % covered at 0.8). */
function topK(lock: HairLock): number {
  return lock.build === 'stuffed' ? 0 : clamp((offForward(lock.direction) - 150) / 20, 0, 1) * clamp((110 - lock.root[0]) / 20, 0, 1)
}

export function lockPose(hair: Pick<HairLocks, 'messiness' | 'seed' | 'length' | 'lift'>, lock: HairLock): LockPose {
  const m = messAmount(hair.messiness)
  const j = (ch: number) => lockJitter(hair.seed, lock.id, ch)
  // a lock that falls forward over the brow (a fringe and its temple locks) is what the front view shows, so messiness
  // moves it more: its lengths more uneven, its tips turned further (crossing, parting) and flicking more; but it never
  // swings round toward an ear (more than 40 degrees, or its own set turn, from straight forward)
  const off = offForward(lock.direction)
  const fwd = clamp((60 - off) / 30, 0, 1)
  // (the middle of a fringe flicks more; its temple locks, beside the ears, less: flicked, they stood out like wings)
  const mid = clamp((25 - off) / 10, 0, 1)
  const temple = fwd * (1 - mid)
  const stuffed = lock.build === 'stuffed'
  // a lock of loose fur that falls back at the side of the head, by or below an ear (set back, its root more than 45 mm out
  // from the middle line): messiness never turns it further out than set, flicks its tip out or lifts it much (turned,
  // flicked or lifted out, these stood out below the ears like wings); it may turn in, across its neighbours
  const outer = stuffed ? 0 : clamp((off - 110) / 30, 0, 1) * clamp((Math.abs(lock.root[1]) - 45) / 15, 0, 1)
  // messiness only ever shortens a lock, by whole steps that are trimmed off its tip after sewing, so the cut list keeps
  // the set sizes: none at 0.2, at most one step at 0.8 (two on a fringe: uneven lengths), never more than half the lock
  // (trimmed more, the hair at 0.8 was smaller than at 0.2: shorter is not messier)
  const set = lock.length * hair.length
  const steps = Math.min(
    Math.floor(((j(4) + 1) / 2) * m * (stuffed ? 1.6 : 2 + 1.05 * fwd) * (1 - topK(lock))),
    1,
    Math.max(0, Math.floor((0.5 * set) / LENGTH_STEP)),
  )
  // a lock rooted on the top of the head that lies back over it (the crown, between the ears) turns less: turned far, it
  // left the crown bare and ran toward an ear
  const top = topK(lock)
  let direction = lock.direction + (55 + 12 * fwd) * (1 - 0.85 * top) * m * j(0)
  // a stuffed spike's messy turn never takes it further out to the side than its set direction (turned out, a spike
  // beside an ear stood out like a horn): it turns the other way instead
  const sw = Math.sign(lock.root[1])
  // nor does a lock falling down the back off the middle line turn further out than set: it turns in, across its
  // neighbours (turned out, it ran round the head and hung out behind an ear like a flap, seen from the front three-quarter
  // view and from behind)
  const downBack = off > 125 && Math.abs(lock.root[1]) > 15
  // nor does a lock falling forward off the middle line (a fringe, the top row): turned out, it ran past the side of the
  // forehead and stood out past the head's outline on the far side like a wing, seen from the three-quarter view; turned
  // in, it crosses its neighbours
  const sideFwd = off < 20 && Math.abs(lock.root[1]) > 10
  if ((stuffed || outer > 0 || downBack || sideFwd) && sw * Math.sin(direction * DEG) > sw * Math.sin(lock.direction * DEG)) direction = 2 * lock.direction - direction
  if (fwd > 0) {
    const limit = Math.max(40, off) + (1 - fwd) * 90
    const turned = offForward(direction)
    // (turned back toward straight forward, which way round that is)
    if (turned > limit) direction += (offForward(direction + 1) > turned ? -1 : 1) * (turned - limit)
  }
  // some locks lifted, some lying: about half the locks of loose fur stand up off the head, by a share that grows with
  // the messiness (volume, a ragged outline), and the others lie down flat; a fringe lifts half as much (lifted, it read
  // as a visor), a temple lock and an outer back lock less still
  const u = (j(1) + 1) / 2
  const lifted = !stuffed && j(5) > -0.35
  const back = clamp((off - 110) / 30, 0, 1)
  // (a lock falling forward from behind the fringe's roots, the top row, lifts as much as any: at high messiness it
  // stands up before it falls, so the front view gains volume and a ragged outline instead of lying flatter)
  const fringeK = clamp((35 - lock.root[0]) / 15, 0, 1)
  // (a lock lying back over the top of the head lifts much less: it covers the crown, and stood up at the hairline it
  // read as a quiff; its tip flicks instead. A lock falling down the back lifts half as much: lifted further, it stood
  // off the back of the crown and arched into the air like a ribbon or a handle)
  // (a third of the locks stand right up off the head, far enough that they no longer lie on it, and arc over as gravity
  // takes them: volume, a ragged outline; another third lift a little, the rest lie flat. Lifted evenly by up to half,
  // most "lifted" locks still lay on the head, and the hair at high messiness was a flat tangle, not a mop)
  // (the top row, falling forward from behind the fringe's roots, never stands right up: it covers the front of the crown,
  // and standing up it left the crown bare at high messiness (the fox's crown 69 -> 57 % covered); it lifts a little)
  const topRow = fwd * (1 - fringeK)
  const high = j(5) > 0.33 && topRow < 0.5 && top < 0.5
  const raise = stuffed
    ? 0.4 * j(1)
    : (high ? 0.42 + 0.26 * u : lifted ? 0.12 + 0.2 * u : -0.04) * (1 - 0.4 * fwd * fringeK - 0.3 * temple) * (1 - 0.8 * outer) * (1 - 0.75 * top) * (1 - 0.35 * back)
  // a lifted lock's tip mostly flicks up and out (bedhead), a lying lock's turns either way, a lock over the crown's
  // either way (flicked up there, it read as a knot between the ears from behind); a lifted lock falling down the back
  // curls a little either way (flicked up, it stuck straight out behind the head like a stick; curled under, it arched
  // off the crown like a ribbon); an outer back lock's tip only turns under
  // (a lock standing right up arcs over: its tip curls back down toward the head, so it reads as a lock of hair falling
  // over, not a plank standing out like a brim or a lid)
  // (a fringe lock standing up falls on over the brow, its tip turned a little either way: curled under, it rolled up and
  // the fringe at high messiness ended higher on the forehead than at low, a smaller band, not a messier one)
  const c = high && !stuffed && top < 0.5
    ? fwd * fringeK > 0.5 ? 0.3 * j(2) : -0.3 - 0.2 * (j(2) + 1)
    : lifted && top < 0.5 ? (back > 0.5 ? 0.35 * j(2) : 0.2 + 0.25 * (j(2) + 1)) : j(2)
  return {
    direction,
    lift: clamp(lock.lift + hair.lift + raise * m, 0, 1),
    // (a stuffed spike holds its shape: messiness curls it half as much as a lock of loose fur)
    // (a lock falling forward curls less: curled far, a fringe at high messiness ended high on the forehead in a tangle
    // instead of falling over it with its tips turned different ways)
    curl: clamp(lock.curl + (stuffed ? 0.4 : (0.8 + 0.25 * mid - 0.4 * temple - 0.45 * fwd) * (1 - 0.6 * top)) * m * (c - outer * (c + Math.abs(c))), -1, 1),
    // (twisted much, a flat lock showed its edge: a wire, and the head fur beside it)
    // (nor does a lock over the crown twist much: twisted, it lay on its edge and the crown showed beside it)
    twist: clamp(lock.twist + 0.4 * (1 - 0.75 * top) * m * j(3), -1, 1),
    length: Math.max(LOCK_LIMITS.length.min, set - steps * LENGTH_STEP),
  }
}

// ---------------------------------------------------------------------------- shape across the lock

/** Thickness of a lock's cross-section against its width, by build: flat thin, two-sided a bit thicker, stuffed round.
 * Flat and two-sided locks are thicker where the loft of their fur is (`lockThickness`). */
export const BUILD_THICKNESS: Record<LockBuild, number> = { flat: 0.3, double: 0.42, stuffed: 0.8 }
/** Loft of long fur lying combed in a lock, against its pile: a lock of 90 mm fur is a soft clump about 25 mm thick. */
export const LOCK_LOFT = 0.28
/** Most a lofted lock is thick against its width: a rounded clump, about half to two-thirds as thick as it is wide. */
export const LOFT_MAX = 0.62
/** Share of a lofted lock's thickness under its spine: its underside is flatter than its top, lying on the fur. */
export const LENS_UNDER = 0.4
/** Share of that underside pressed into the head fur under the lock, so a thick lock does not stand on a stalk. */
const LOFT_SQUASH = 0.3

/** Where a forked tip splits (fraction of the length). */
export const FORK_AT = 0.62

/** Full width of a lock at a fraction t of its length (mm); a fork's is both prongs together. */
export function lockWidth(lock: Pick<HairLock, 'rootWidth' | 'tip' | 'taper'> & Partial<Pick<HairLock, 'build'>>, t: number): number {
  const W = lock.rootWidth
  const k = lock.taper
  t = clamp(t, 0, 1)
  switch (lock.tip) {
    case 'point': {
      // A stuffed spike narrows like a cone. A flat or two-sided lock of long fur stays full most of its length and
      // comes to its point late, like a leaf: a straight taper made long locks read as thin legs.
      const e = lock.build === 'flat' || lock.build === 'double' ? 0.25 + 0.55 * k : 0.45 + 0.9 * k
      return Math.min(W, W * Math.pow(1 - t, e) * (1 + 0.15 * Math.sin(Math.PI * Math.min(1, t * 2.2))))
    }
    case 'round': {
      const e = Math.max(0, (t - 0.7) / 0.3)
      return W * (1 - 0.5 * k * t) * Math.sqrt(Math.max(0, 1 - e * e))
    }
    case 'blunt':
      return W * (1 - 0.55 * k * t)
    case 'fork':
      return W * (1 - 0.35 * k * t)
  }
}

/**
 * Thickness of a lock at a fraction t of its length (mm). A flat or two-sided lock is long fur: as thick as the loft of
 * its `pile` (two-sided a little more, fur on both faces), sewn flat at its root and lofting over the first 15% of its
 * length (a two-sided lock, sewn shut at its root, over the first 45%), thinning toward its tip, never more than
 * LOFT_MAX of its width. A stuffed spike keeps its build's share of its width, and so does any lock when no pile is
 * given.
 */
export function lockThickness(lock: Pick<HairLock, 'rootWidth' | 'tip' | 'taper' | 'build'>, t: number, pile = 0): number {
  const w = lockWidth(lock, t)
  if (w <= 0) return 0
  const thin = Math.min(w, Math.max(2.5, BUILD_THICKNESS[lock.build] * w))
  if (lock.build === 'stuffed' || pile <= 0) return thin
  const u = clamp(t, 0, 1)
  // a two-sided lock is sewn shut along its root and turned: flat there and full only past the middle of its length, and
  // thin again at its end, so where a fringe bends over the hairline it lies low and its end shows as a tip; thick there
  // and at the end, it read from the side as a rounded flap, like a small ear
  const double = lock.build === 'double'
  const ramp = double ? 0.3 + 0.7 * smooth01((u - 0.05) / 0.5) : 0.5 + 0.5 * smooth01(u / 0.15)
  const end = 1 - 0.5 * u - (double ? 0.3 * smooth01((u - 0.5) / 0.5) : 0)
  const loft = LOCK_LOFT * pile * (double ? 1.2 : 1) * end * ramp
  return Math.max(thin, Math.min(LOFT_MAX * w, loft))
}

/** Share of a lock's thickness under its spine: a lofted lock's underside is flatter, a stuffed spike is round. */
export const lockUnder = (build: LockBuild) => (build === 'stuffed' ? 0.5 : LENS_UNDER)

/**
 * Height of a lock's spine over the head where it lies on the head fur (mm): its underside rests on the fur, a lofted
 * lock's pressed into it a little; and a lofted lock lies on top of the fur, so its top stays out of it even where it
 * thins to its tip (a tip that sank into the fur would hide, and the lock would read as a hook out of the fur).
 */
export function lockClearance(build: LockBuild, thick: number, furPile: number): number {
  if (build === 'stuffed') return thick / 2 + FUR_UNDER_LOCK * furPile + 1
  const rests = LENS_UNDER * thick * (1 - LOFT_SQUASH) + FUR_UNDER_LOCK * furPile + 1
  return Math.max(rests, furPile + 2 - (1 - LENS_UNDER) * thick)
}

/** Smoothstep of x clamped to 0..1. */
function smooth01(x: number): number {
  const u = clamp(x, 0, 1)
  return u * u * (3 - 2 * u)
}

/** How stiff a lock is against gravity (0 hangs, 1 holds its pose): stiffer for stuffed builds, short locks and styled-up lift. */
export function lockStiffness(build: LockBuild, length: number, lift: number): number {
  const base = build === 'stuffed' ? 0.86 : build === 'double' ? 0.55 : 0.4
  const s = base * (1 - 0.35 * clamp((length - 60) / 160, 0, 1))
  return clamp(s + (1 - s) * 0.55 * lift, 0, 0.97)
}

// ---------------------------------------------------------------------------- the scalp frame

/** Anchor of the scalp frame: the top centre line, from the hairline a little over halfway down to the eyes (as the hair puff's). */
export function scalpAnchor(model: HeadModel): PatchAnchor {
  return { theta0: 0, v0: model.vOfZ(0.55 * model.eye.center[2]) }
}

/** Extent of the scalp frame the roots can sit in (mm). */
export const SCALP_EXTENT = { s0: LOCK_LIMITS.s.min - 10, s1: LOCK_LIMITS.s.max + 10, w: LOCK_LIMITS.w.max + 10 }

export interface ScalpPoint {
  /** Point on the head and its outward normal. */
  p: Vec3
  n: Vec3
  /** Unit tangents toward +s (back) and +w (left), square to n. */
  back: Vec3
  left: Vec3
}

/** The scalp frame over the whole top of the head, from the forehead to the back and down past the ears. */
export class ScalpFrame extends FurPatch {
  constructor(model: HeadModel) {
    const { s0, s1, w } = SCALP_EXTENT
    const c = (s0 + s1) / 2
    const h = (s1 - s0) / 2
    super(model, scalpAnchor(model), {
      center: [c, 0],
      turn: 0,
      local: [
        [-h, -w],
        [h, -w],
        [h, w],
        [-h, w],
      ],
      puff: 0,
      comb: () => [1, 0],
    })
  }

  /** The head's surface point at a frame point. */
  pointAt(s: number, w: number): Vec3 {
    const [u, v] = this.toParam(s, w)
    return this.model.evalUV(u, v)
  }

  /** The frame point whose head point is nearest to q (a few Gauss-Newton steps from (s, w)). */
  nearestSW(q: Vec3, s: number, w: number): [number, number] {
    const h = 0.5
    for (let k = 0; k < 5; k++) {
      const p = this.pointAt(s, w)
      const ps = scale(sub(this.pointAt(s + h, w), this.pointAt(s - h, w)), 1 / (2 * h))
      const pw = scale(sub(this.pointAt(s, w + h), this.pointAt(s, w - h)), 1 / (2 * h))
      const r = sub(q, p)
      const a = dot(ps, ps)
      const b = dot(ps, pw)
      const c = dot(pw, pw)
      const e = dot(ps, r)
      const f = dot(pw, r)
      const det = a * c - b * b
      if (Math.abs(det) < 1e-9) break
      const ds = (c * e - b * f) / det
      const dw = (a * f - b * e) / det
      s += ds
      w += dw
      if (Math.abs(ds) + Math.abs(dw) < 0.01) break
    }
    return [s, w]
  }

  at(s: number, w: number): ScalpPoint {
    const m = this.model
    const [u, v] = this.toParam(s, w)
    const z = m.zOfV(v)
    const p = m.point(z, u)
    const n = m.normal(z, u)
    const h = 1
    const b = sub(this.pointAt(s + h, w), this.pointAt(s - h, w))
    const l = sub(this.pointAt(s, w + h), this.pointAt(s, w - h))
    const back = normalize(sub(b, scale(n, dot(b, n))), [0, 0, -1])
    const lt = sub(l, scale(n, dot(l, n)))
    const left = normalize(sub(lt, scale(back, dot(lt, back))), [1, 0, 0])
    return { p, n, back, left }
  }
}

const frames = new WeakMap<HeadModel, ScalpFrame>()

/** The scalp frame of a head (made once per head). */
export function scalpFrame(model: HeadModel): ScalpFrame {
  let f = frames.get(model)
  if (!f) {
    f = new ScalpFrame(model)
    frames.set(model, f)
  }
  return f
}

/** Landmarks of a head in the scalp frame, for the generators: the left ear's base, the crown and the back of the head. */
export interface ScalpLayout {
  earS: number
  earW: number
  /** Where the top of the head starts to slope down toward the back. */
  crownS: number
  /** Where the back of the head is upright. */
  backS: number
  /** Millimetres across the head (square to the back direction) per unit of w at s, the least over a row's reach. */
  wScale?: (s: number) => number
  /** How far the head's normal on its middle line at s leans back from straight up (degrees; negative leans forward). */
  tilt?: (s: number) => number
  /** Free width (mm) between the ears across the middle line at s, where a spike's base stands (Infinity clear of them). */
  earRoom?: (s: number) => number
}

export function scalpLayout(model: HeadModel): ScalpLayout {
  const f = scalpFrame(model)
  const [earS, earW] = f.fromParam(model.ear.param.theta, model.vOfZ(model.ear.param.z))
  let crownS = NaN
  let backS = NaN
  for (let s = 0; s < 400; s += 4) {
    const { n } = f.at(s, 0)
    if (Number.isNaN(crownS) && n[1] < 0.75) crownS = s
    if (n[1] < 0.05) {
      backS = s
      break
    }
  }
  if (Number.isNaN(crownS)) crownS = 120
  if (Number.isNaN(backS)) backS = crownS + 60
  // the frame is stretched and sheared toward the back of the head: rows are spaced by the distance across the head
  const ew = Math.abs(earW)
  const S0 = LOCK_LIMITS.s.min
  const scales: number[] = []
  const tilts: number[] = []
  // the ears as the spines meet them (both as the head's own ear, the right one mirrored), probed 8 and 25 mm over the
  // scalp: how wide a spike standing between them may be
  const ears = earObstacles(model, model.p, model.p)
  const rooms: number[] = []
  for (let s = S0; s <= LOCK_LIMITS.s.max; s += 10) {
    const { n } = f.at(s, 0)
    tilts.push(Math.atan2(-n[2], n[1]) / DEG)
    let k = Infinity
    for (const w of [0, 0.45 * ew, 0.9 * ew]) {
      const { left } = f.at(s, w)
      k = Math.min(k, dot(sub(f.pointAt(s, w + 1), f.pointAt(s, w - 1)), left) / 2)
    }
    scales.push(k)
    // (only beside the ears: the rows in front of and behind them are clear)
    let w0 = s > earS - 60 && s < earS + 80 ? 0 : 150
    const hit = (w: number) => {
      const p = f.pointAt(s, w)
      const { n } = f.at(s, w)
      return [8, 25].some((h) => ears.some((e) => insideEar(add(p, scale(n, h)), e, 2)))
    }
    while (w0 < 150 && !hit(w0) && !hit(-w0)) w0 += 2
    rooms.push(w0 >= 150 ? 1e6 : 2 * w0 * k)
  }
  const lerp = (v: number[]) => (s: number) => {
    const x = clamp((s - S0) / 10, 0, v.length - 1)
    const i = Math.min(v.length - 2, Math.floor(x))
    return v[i] + (v[i + 1] - v[i]) * (x - i)
  }
  const room = lerp(rooms)
  return { earS, earW: ew, crownS, backS, wScale: lerp(scales), tilt: lerp(tilts), earRoom: (s: number) => (room(s) >= 1e5 ? Infinity : room(s)) }
}

// ---------------------------------------------------------------------------- ears

/** An ear as an obstacle: its base, local axes (across, up, out of the front) and rough size (mm). */
export interface EarObstacle {
  o: Vec3
  ex: Vec3
  ey: Vec3
  ez: Vec3
  ear: EarModel
  /** Half-thickness of the ear, cup included, and its centre along ez. */
  ht: number
  zc: number
}

/** Both ears as obstacles for the lock spines. The right ear is the mirror image of its own model, as drawn. */
export function earObstacles(model: HeadModel, left: HeadParams, right: HeadParams): EarObstacle[] {
  return [left, right].map((p, i) => {
    const ear = new EarModel(p)
    const T = ear.transform(model)
    const mx = (v: Vec3): Vec3 => (i ? [-v[0], v[1], v[2]] : v)
    const o = mx(T([0, 0, 0]))
    const axis = (v: Vec3) => normalize(sub(mx(T(v)), o))
    const thick = 6 + 0.13 * ear.W
    const ht = thick / 2 + 0.12 * ear.W
    return { o, ex: axis([1, 0, 0]), ey: axis([0, 1, 0]), ez: axis([0, 0, 1]), ear, ht, zc: -ht * 0.8 }
  })
}

/** Whether a point is inside an ear (roughly, as the spines are kept out of it). */
export function insideEar(q: Vec3, e: EarObstacle, margin = 0): boolean {
  const p = pushOutOfEar(q, e, margin)
  return p[0] !== q[0] || p[1] !== q[1] || p[2] !== q[2]
}

/** Moves a point out of an ear (roughly: an elliptic slab around the ear's middle), with a margin. */
function pushOutOfEar(q: Vec3, e: EarObstacle, margin: number): Vec3 {
  const d = sub(q, e.o)
  const y = dot(d, e.ey)
  if (y < -4 || y > e.ear.H + margin) return q
  const x = dot(d, e.ex)
  const z = dot(d, e.ez) - e.zc
  const hw = Math.max(4, e.ear.halfWidth(clamp(y / e.ear.H, 0, 1))) + margin
  const ht = e.ht + margin
  if (Math.hypot(x / hw, z / ht) >= 1) return q
  // leave by the shorter way: past the front or back face, or past the side edge (never across the ear)
  const dz = ht * Math.sqrt(Math.max(0, 1 - (x / hw) ** 2)) - Math.abs(z)
  const dx = hw * Math.sqrt(Math.max(0, 1 - (z / ht) ** 2)) - Math.abs(x)
  return dz <= dx ? add(q, scale(e.ez, (z >= 0 ? 1 : -1) * (dz + 1e-6))) : add(q, scale(e.ex, (x >= 0 ? 1 : -1) * (dx + 1e-6)))
}

// ---------------------------------------------------------------------------- the spine

/** Spine segments per lock. */
export const SPINE_STEPS = 12
/** Share of the head fur's pile a lock lies over (the rest is pressed down under it). */
export const FUR_UNDER_LOCK = 0.75
/** Arc length (mm) over which a lock rises from its sewn root to lie on the head fur. */
export const ROOT_RISE = 25
/** How strongly a lock with no lift is pulled down onto the head per spine step (0..1). */
export const HUG = 0.7
/** Share of its height over its clearance a hanging lock is drawn back toward the head per step (its stiffness and the
 * fur under it keep it close). */
const HANG_PULL = 0.85
/** Most a spine turns in one step when pushed out of the head or an ear (radians). */
const MAX_TURN = (50 * Math.PI) / 180
/** Most a spine step may grow where a push does not settle. */
const STEP_SLACK = 1.25
/** A lock's edges keep at least EDGE_CLEAR mm plus this share of the head fur's pile off the head (they may sink into the
 * fur, not into the head). */
const EDGE_OVER_FUR = 0.25
const EDGE_CLEAR = 1
/** Spine steps over which a lock turns from its set direction at the root to its messy direction. */
const TURN_IN = 3
/** Share of a lock of loose fur's messy turn taken at its root; the rest bends it along its middle, over BEND_IN spine
 * steps from step BEND_FROM. */
const MESS_ROOT_SHARE = 0.35
const BEND_FROM = 4
const BEND_IN = 4

/**
 * Arc (mm) over which a lock rises from its sewn root to its clearance over the head fur: a gentle slope, so a lock does
 * not stand out of the fur on a stalk before it lies down; but up on the fur by a little past half its `length` where that
 * slope is not steeper than 1 in 1.6, so a lock sewn into long fur (a marking's) lies on that fur rather than in it.
 */
export const lockRise = (clearance: number, length = Infinity) =>
  Math.max(ROOT_RISE, Math.min(2.5 * clearance, Math.max(0.55 * length, 1.6 * clearance)))

/** A lock placed on the head: its spine with a frame along it, and its root line. */
export interface LockShape {
  /** The lock's id; a mirror image has the same id with `mirrored`. */
  id: string
  mirrored: boolean
  lock: HairLock
  pose: LockPose
  layer: number
  /** Spine points from the root to the tip (SPINE_STEPS + 1). */
  points: Vec3[]
  /** Unit tangent, unit width axis and unit thickness axis (away from the head at the root) at each spine point. */
  tangents: Vec3[]
  sides: Vec3[]
  ups: Vec3[]
  /** Width and thickness at each spine point (mm). */
  widths: number[]
  thicks: number[]
  /** Pile of the lock's fur (mm): it sets a flat or two-sided lock's loft. */
  pile: number
  /** The root line's ends in the scalp frame and on the head. */
  rootSW: [[number, number], [number, number]]
  rootLine: [Vec3, Vec3]
}

export interface SolveOptions {
  /** Ears to keep the spines out of. */
  ears?: EarObstacle[]
  /** Pile of the head fur the locks lie on (mm): spines keep part of it clear. */
  furPile?: number
  /** Pile of the head fur at a point on the head (mm), where it is not the same everywhere (markings): a lock rests on
   * the fur at its root. Takes the place of `furPile` when given. */
  furPileAt?: (p: Vec3) => number
}

/** Where a lock is sewn: its root point, the heading of its set direction and its root line on the head. */
export interface LockRoot {
  root: ScalpPoint
  /** Unit heading of the set direction along the head and the root line's unit axis, both square to root.n. */
  heading: Vec3
  axis: Vec3
  /** The root line's ends on the head and in the scalp frame. */
  line: [Vec3, Vec3]
  sw: [[number, number], [number, number]]
}

/**
 * The root line of a lock: its ends at ±rootWidth/2 along the width axis of its set direction (turned by its root turn),
 * square at the root point and laid on the head, so it is as long as the root and lies along the lock's root ring however
 * the scalp frame is stretched. The set direction, not the messy one, so the sew marks stay put when the messiness changes.
 */
export function lockRoot(model: HeadModel, lock: HairLock, mirrored = false): LockRoot {
  const frame = scalpFrame(model)
  const sg = mirrored ? -1 : 1
  const root = frame.at(lock.root[0], lock.root[1] * sg)
  const a = lock.direction * DEG
  const heading = normalize(add(scale(root.back, Math.cos(a)), scale(root.left, Math.sin(a) * sg)))
  // (s, w) turns the other way round n
  const axis = rotateAround(normalize(cross(heading, root.n)), root.n, -lock.rootTurn * DEG * sg)
  // a mirror image keeps its ends in the same order as its lock's
  const ends = [-sg, sg].map((k) => {
    const sw = frame.nearestSW(add(root.p, scale(axis, (k * lock.rootWidth) / 2)), lock.root[0], lock.root[1] * sg)
    return { p: frame.pointAt(sw[0], sw[1]), sw }
  })
  return { root, heading, axis, line: [ends[0].p, ends[1].p], sw: [ends[0].sw, ends[1].sw] }
}

/** The root line's ends in the scalp frame. */
export const lockRootSW = (model: HeadModel, lock: HairLock, mirrored = false) => lockRoot(model, lock, mirrored).sw

function rotFrame(f: Vec3[], k: Vec3, a: number): Vec3[] {
  return a === 0 ? f : f.map((v) => rotateAround(v, k, a))
}

/** Rotates a frame by the smallest turn taking unit vector a to unit vector b. */
function alignFrame(f: Vec3[], a: Vec3, b: Vec3): Vec3[] {
  const k = cross(a, b)
  const s = Math.hypot(k[0], k[1], k[2])
  if (s < 1e-9) return f
  return rotFrame(f, scale(k, 1 / s), Math.atan2(s, dot(a, b)))
}

/** Solves one lock (or its mirror image) on the head. */
export function solveLock(
  model: HeadModel,
  hair: Pick<HairLocks, 'messiness' | 'seed' | 'length' | 'lift'> & Partial<Pick<HairLocks, 'pile'>>,
  lock: HairLock,
  mirrored = false,
  opts: SolveOptions = {},
): LockShape {
  if (lock.build !== 'stuffed' || !opts.ears?.length) return solveLockAt(model, hair, lock, mirrored, opts, 1, false).shape
  // a stuffed spike is neither squeezed by an ear into a wire nor bent round one into a hook: a section that touches an
  // ear moves aside a little where that clears it, else the whole spike is shortened to end before the ear (to no less
  // than SPIKE_MIN_SHARE of its length; a spike blocked even then is squeezed as a lock is, so it never enters the ear)
  let share = 1
  for (let k = 0; k < 4; k++) {
    const r = solveLockAt(model, hair, lock, mirrored, opts, share, true)
    if (r.blocked < 0) return r.shape
    const next = (share * (r.blocked - 1)) / SPINE_STEPS
    if (next < SPIKE_MIN_SHARE) break
    share = next
  }
  return solveLockAt(model, hair, lock, mirrored, opts, share, false).shape
}

/** A spike's spine pushed further than this (mm) by an ear has run into it. */
const SPIKE_EAR_TOUCH = 1
/** Least share of its length a stuffed spike is shortened to, to end before an ear. */
export const SPIKE_MIN_SHARE = 0.45
/** Share of its outward (sideways, away from the middle line) lean a stuffed spike keeps from one spine step to the
 * next. */
export const SPIKE_OUT = 0.8
/** Most a spike's section moves aside to clear an ear, against its half width. */
const SPIKE_SHIFT = 0.6

/** One solve of a lock at `share` of its posed length. With `spike`, a section that touches an ear moves aside or, where
 * that does not clear it, ends the solve: `blocked` is the first spine point that ran into an ear (-1: none). */
function solveLockAt(
  model: HeadModel,
  hair: Pick<HairLocks, 'messiness' | 'seed' | 'length' | 'lift'> & Partial<Pick<HairLocks, 'pile'>>,
  lock: HairLock,
  mirrored: boolean,
  opts: SolveOptions,
  share: number,
  spike: boolean,
): { shape: LockShape; blocked: number } {
  const sg = mirrored ? -1 : 1
  const posed = lockPose(hair, lock)
  const pose = share === 1 ? posed : { ...posed, length: posed.length * share }
  // the root ring lies on the root line (set direction); past the root the lock turns to its messy direction
  const rl = lockRoot(model, lock, mirrored)
  const root = rl.root
  const elev = (6 + 78 * pose.lift) * DEG
  let t = normalize(add(scale(rl.heading, Math.cos(elev)), scale(root.n, Math.sin(elev))))
  let b = normalize(sub(rl.axis, scale(t, dot(rl.axis, t))), rl.axis)
  let m = normalize(cross(b, t))
  // a lock of loose fur leaves its root near its set direction, beside its row's neighbours (so the row over it still
  // covers the roots), and bends to its messy direction along its middle: at high messiness its outer half crosses its
  // neighbours and its tip points its own way (turned all at the root, a row's locks crossed at their roots and the
  // fringe and top row radiated from one point like a starfish, roots showing). A stuffed spike turns at its root
  const turnAll = -wrapDeg(pose.direction - lock.direction) * DEG * sg
  const rootShare = lock.build === 'stuffed' ? 1 : MESS_ROOT_SHARE
  const messTurn = (turnAll * rootShare) / TURN_IN
  const bendTurn = (turnAll * (1 - rootShare)) / BEND_IN

  const L = pose.length
  const seg = L / SPINE_STEPS
  const stiff = lockStiffness(lock.build, L, pose.lift)
  // the curl gathers toward the tip (a lock of fur bends at its end, not round its whole length): more so for flat locks
  const curlAt = (i: number) => {
    const t = (i + 0.5) / SPINE_STEPS
    return ((pose.curl * 1.7) / SPINE_STEPS) * (lock.build === 'stuffed' ? 2 * t : 3 * t * t)
  }
  const twistStep = (pose.twist * 1.25 * sg) / SPINE_STEPS
  const sag = ((1 - stiff) * 2.2) / SPINE_STEPS
  // a lock that is not styled up lies down on the head (follows its curve), less so toward the tip so a tip can flick out
  const hug = HUG * (1 - pose.lift) ** 2 * (1 - stiff * 0.6)
  // a lock that is not styled up lies on the head and drapes (a stuffed spike holds its pose); an outward curl frees the
  // end of its tip to flick out
  const lie = lock.build === 'stuffed' ? 0 : 1 - smooth01((pose.lift - 0.1) / 0.4)
  // (curled far, more of the tip comes free: a flick, not a hook at the very end)
  const freeFrom = 0.7 - 0.2 * smooth01((pose.curl - 0.3) / 0.4)
  const freeAt = (i: number) => clamp(pose.curl / 0.15, 0, 1) * smooth01(((i + 0.5) / SPINE_STEPS - freeFrom) / 0.25)
  const pile = lock.pile ?? hair.pile ?? 0
  const ears = opts.ears ?? []
  const down: Vec3 = [0, -1, 0]
  // the head fur the lock rests on: the pile at its root (a marking's own pile there)
  const headPile = opts.furPileAt ? opts.furPileAt(root.p) : (opts.furPile ?? 0)

  const widths: number[] = []
  const thicks: number[] = []
  for (let i = 0; i <= SPINE_STEPS; i++) {
    widths.push(lockWidth(lock, i / SPINE_STEPS))
    thicks.push(lockThickness(lock, i / SPINE_STEPS, pile))
  }

  // the head point under q and its normal: the slice point, refined toward the nearest head point where the slices
  // are steep (the back of the head) or q is off the slice point's normal, where the slice point can be far from the
  // nearest one (its height along its normal would then come out too low, and a lock pulled down to its clearance
  // would stand off the head)
  // the spine loop asks again for the point it has just kept clear (and the next step for the point it ended on): the
  // last few answers are kept, keyed by the exact point, so the shapes are the same as without them
  const memo: { q: Vec3; r: [Vec3, Vec3] }[] = []
  const under = (q: Vec3): [Vec3, Vec3] => {
    for (const e of memo) if (e.q[0] === q[0] && e.q[1] === q[1] && e.q[2] === q[2]) return e.r
    const r = underAt(q)
    if (memo.length >= 4) memo.shift()
    memo.push({ q: [q[0], q[1], q[2]], r })
    return r
  }
  // (the surface and its derivatives come from the head's sampled grid: one interpolation per step instead of eight
  // evaluations of the head, which a slider drag re-solving every lock would otherwise spend most of its time on)
  const grid = surfaceGrid(model)
  const ev = new Float64Array(9)
  const underAt = (q: Vec3): [Vec3, Vec3] => {
    let { z, theta } = model.paramOf(q)
    // behind the back of the head (or ahead of its front) the slice is clamped to the end cap, whose normal points
    // straight back and whose angle does not move a point: start the search a little inside the head instead (else a
    // lock is held at a plane behind the head, runs out past it and droops into a hook)
    if (z < model.zBack + 1) z = model.zBack + 12
    else if (z > model.zFront - 1) z = model.zFront - 12
    grid.eval(z, theta, ev)
    let sp: Vec3 = [ev[0], ev[1], ev[2]]
    let n = gridNormal(ev, z)
    const r0 = sub(q, sp)
    const refine = Math.abs(n[2]) > 0.3 || Math.abs(dot(r0, n)) < 0.97 * Math.hypot(r0[0], r0[1], r0[2])
    for (let k = 0; k < 8 && refine; k++) {
      const fz: Vec3 = [ev[3], ev[4], ev[5]]
      const ft: Vec3 = [ev[6], ev[7], ev[8]]
      const r = sub(q, sp)
      const a = dot(fz, fz)
      const bb = dot(fz, ft)
      const c = dot(ft, ft)
      const det = a * c - bb * bb
      if (det < 1e-9) break
      const dz = (c * dot(fz, r) - bb * dot(ft, r)) / det
      const dt = (a * dot(ft, r) - bb * dot(fz, r)) / det
      z = clamp(z + clamp(dz, -20, 20), model.zBack, model.zFront)
      theta += clamp(dt, -0.5, 0.5)
      grid.eval(z, theta, ev)
      sp = [ev[0], ev[1], ev[2]]
      n = gridNormal(ev, z)
      if (Math.abs(dz) < 0.05 && Math.abs(dt) < 1e-3) break
    }
    return [sp, n]
  }

  // pushing along the normal moves the point to another slice, so check again a few times
  const outOfHead = (q: Vec3, clr: number): Vec3 => {
    for (let k = 0; k < 4; k++) {
      const [sp, n] = under(q)
      const d = dot(sub(q, sp), n)
      if (d >= clr * 0.98) break
      q = add(q, scale(n, clr - d))
    }
    return q
  }

  // pulled down by a share of its height over the head fur
  const toward = (q: Vec3, clr: number, k: number): Vec3 => {
    const [sp, n] = under(q)
    const over = dot(sub(q, sp), n) - clr
    return over > 0 ? sub(q, scale(n, over * k)) : q
  }

  // out of the head, then the ears (the ribbon's half width across the ear included), then the head again (an ear push
  // near the ear's base can nudge toward the head)
  // (a spike notes the first spine point an ear pushed)
  let earPushed = false
  let blocked = -1
  const keepClear = (q: Vec3, clr: number, earGap: number, halfW: number): Vec3 => {
    q = outOfHead(q, clr)
    if (!ears.length) return q
    for (const e of ears) {
      const pq = pushOutOfEar(q, e, earGap + halfW * Math.abs(dot(b, e.ex)))
      if (spike && Math.hypot(pq[0] - q[0], pq[1] - q[1], pq[2] - q[2]) > SPIKE_EAR_TOUCH) earPushed = true
      q = pq
    }
    return outOfHead(q, clr)
  }

  let p = add(root.p, scale(root.n, PATCH_BASE_OFFSET))
  const points: Vec3[] = [p]
  const tangents: Vec3[] = [t]
  const sides: Vec3[] = [b]
  const ups: Vec3[] = [m]
  for (let i = 0; i < SPINE_STEPS; i++) {
    earPushed = false
    // near the root it turns to its messy direction
    if (i < TURN_IN) [t, b, m] = rotFrame([t, b, m], root.n, messTurn)
    else if (bendTurn !== 0 && i >= BEND_FROM && i < BEND_FROM + BEND_IN) [t, b, m] = rotFrame([t, b, m], root.n, bendTurn)
    // a stuffed spike stands up and back from the head, not out along the head's side (from beside the crown it stood
    // out past an ear base like a horn): each step takes a share of an outward lean off it
    if (lock.build === 'stuffed' && t[0] * root.p[0] > 0) [t, b, m] = alignFrame([t, b, m], t, normalize([t[0] * SPIKE_OUT, t[1], t[2]], t))
    // a lying lock drapes: where the head under it faces up or is upright (gravity holds the lock on it) it lies along the
    // head and gravity draws it downhill along it; where the head turns away under it, it hangs down close to it
    let hold = 0
    let hang = 0
    let gv = down
    if (lie > 0) {
      const [, hn] = under(p)
      const held = lie * (1 - freeAt(i))
      const faces = smooth01((hn[1] + 0.35) / 0.3)
      hold = held * faces
      // a hanging lock stays close to the head beside it (not once the head is over it, under the back of the head)
      hang = held * (1 - faces) * smooth01((hn[1] + 0.85) / 0.3)
      const out = dot(t, hn)
      if (hold > 0 && out > 0) [t, b, m] = alignFrame([t, b, m], t, normalize(sub(t, scale(hn, out * hold)), t))
      // and lies flat on it: its width across the head, not tipped up on one edge
      const mt = sub(hn, scale(t, dot(hn, t)))
      const ml = Math.hypot(mt[0], mt[1], mt[2])
      if (hold > 0 && ml > 0.3) {
        const roll = Math.atan2(dot(cross(m, scale(mt, 1 / ml)), t), dot(m, mt) / ml)
        ;[t, b, m] = rotFrame([t, b, m], t, hold * roll)
      }
      gv = sub(down, scale(hn, dot(down, hn) * hold))
    }
    // curl turns the spine toward its up axis, twist toward its side, gravity down (along the head where it holds the lock)
    ;[t, b, m] = rotFrame([t, b, m], b, curlAt(i))
    ;[t, b, m] = rotFrame([t, b, m], m, -twistStep)
    const g = cross(t, gv)
    const gs = Math.hypot(g[0], g[1], g[2])
    if (gs > 1e-6) [t, b, m] = rotFrame([t, b, m], scale(g, 1 / gs), sag * gs)
    const t0 = t
    let q = add(p, scale(t, seg))
    // keep clear of the head (rising out of the fur over the first ROOT_RISE mm from the sewn root, or longer when the
    // clearance is big, so the rise stays a slope a step can climb) and the ears
    const clrFull = lockClearance(lock.build, thicks[i + 1], headPile)
    const clr = Math.min(1, ((i + 1) * seg) / lockRise(clrFull, L)) * clrFull
    const earGap = thicks[i + 1] / 2 + 2
    // (a spine margin of half the width folds wide locks by an ear: the edges are kept clear once the spine is solved)
    const halfW = 0
    // a lock styled partly up is still pulled toward the head, less so toward its tip, so it does not stand out like a
    // leg; a lock the head holds lies at its clearance
    const pull = hug * (1 - lie) * (1 - 0.65 * ((i + 1) / SPINE_STEPS) ** 2)
    if (pull > 0) q = toward(q, clr + 3 + 50 * pose.lift, Math.min(0.75, 1.2 * pull))
    if (hold > 0) q = toward(q, clr, hold)
    if (hang > 0) q = toward(q, clr, HANG_PULL * hang)
    q = keepClear(q, clr, earGap, halfW)
    // a push never turns the spine by more than MAX_TURN in one step (it bends round an obstacle, it does not reverse)
    let tn = normalize(sub(q, p), t)
    const turn = Math.acos(clamp(dot(t, tn), -1, 1))
    if (turn > MAX_TURN) {
      const k = cross(t, tn)
      const ks = Math.hypot(k[0], k[1], k[2])
      tn = rotateAround(t, ks > 1e-9 ? scale(k, 1 / ks) : b, MAX_TURN)
    }
    ;[t, b, m] = alignFrame([t, b, m], t, tn)
    t = tn
    // a push lengthens the step: scale it back to seg along the cleared direction and clear again, so a spine is as long
    // as its lock
    let np = keepClear(add(p, scale(t, seg)), clr, earGap, halfW)
    for (let k = 0; k < 10; k++) {
      const d = sub(np, p)
      const dl = Math.hypot(d[0], d[1], d[2])
      if (Math.abs(dl - seg) <= 0.02 * seg || dl < 1e-9) break
      np = keepClear(add(p, scale(d, seg / dl)), clr, earGap, halfW)
    }
    // the frame follows the step taken; all in all a step turns at most MAX_TURN, and is seg long even where a push
    // did not settle
    const d = sub(np, p)
    const dl = Math.hypot(d[0], d[1], d[2])
    let tf = normalize(d, t)
    const tturn = Math.acos(clamp(dot(t0, tf), -1, 1))
    if (tturn > MAX_TURN) {
      const k = cross(t0, tf)
      const ks = Math.hypot(k[0], k[1], k[2])
      tf = rotateAround(t0, ks > 1e-9 ? scale(k, 1 / ks) : b, MAX_TURN)
    }
    if (tturn > MAX_TURN || Math.abs(dl - seg) > 0.08 * seg) {
      // a push that did not settle (the head's slices are steep at the back): step along the cleared direction, clear
      // once more, and let the step grow by at most STEP_SLACK
      np = keepClear(add(p, scale(tf, seg)), clr, earGap, halfW)
      const e = sub(np, p)
      const el = Math.hypot(e[0], e[1], e[2])
      if (el > STEP_SLACK * seg) np = add(p, scale(e, (STEP_SLACK * seg) / el))
    }
    ;[t, b, m] = alignFrame([t, b, m], t, tf)
    t = tf
    p = np
    points.push(p)
    tangents.push(t)
    sides.push(b)
    ups.push(m)
    if (earPushed && blocked < 0) blocked = i + 1
  }

  // the ribbon's edges, not only its spine, stay out of the ears and the head (the sewn root ring stays on its root line):
  // an edge inside an ear pushes the lock aside by half the overlap and squeezes it by the other half, so its far edge
  // stays put, as a lock pressed against an ear would be; an edge that dips into the head lifts the section a little (less
  // than half a step, so the spine keeps its length) and, where that is not enough, narrows it
  const edgeMin = EDGE_CLEAR + EDGE_OVER_FUR * headPile
  const over = (q: Vec3): [number, Vec3] => {
    const [sp, n] = under(q)
    return [dot(sub(q, sp), n), n]
  }
  const lowest = (c: Vec3, side: Vec3, hw: number): [number, Vec3] => {
    const a = over(add(c, scale(side, hw)))
    const z = over(sub(c, scale(side, hw)))
    return a[0] <= z[0] ? a : z
  }
  for (let i = 1; i <= SPINE_STEPS; i++) {
    let c = points[i]
    const side = sides[i]
    let hw = widths[i] / 2
    if (hw < 0.5) continue
    // near the sewn root the edges come up out of the fur as the spine does
    const rise = Math.min(1, (i * seg) / lockRise(lockClearance(lock.build, thicks[i], headPile), L))
    const emin = Math.max(EDGE_CLEAR, rise * edgeMin)
    // an edge is at most hw from the spine point, so a spine point that high over the head has both edges clear of it
    // (spikes, lifted locks): one height instead of two edges' (this pass is most of a solve's time)
    const high = over(c)[0] - 1.1 * hw >= emin + 2
    // the section only needs checking again after it moved
    let moved = false
    if (!high) {
      const [h, n] = lowest(c, side, hw)
      if (h < emin) {
        c = add(c, scale(n, Math.min(emin - h, 0.35 * seg)))
        moved = true
      }
    }
    if (ears.length) {
      // the stretch of the side line through the spine point that is clear of the ears (in twentieths of the half width):
      // where an edge or the spine is in an ear, the section is squeezed into the longest clear stretch
      const clear = (k: number) => !ears.some((e) => insideEar(add(c, scale(side, hw * k)), e, 1))
      if (spike && (!clear(1) || !clear(-1) || !clear(0))) {
        // a spike keeps its section: it moves aside (away from the ear it touches) where that clears the ear, else the
        // spike is blocked here
        let shift = NaN
        const away = clear(1) ? 1 : -1
        for (let j = 1; j <= 6 && Number.isNaN(shift); j++)
          for (const d of [away, -away].map((g) => (g * j * SPIKE_SHIFT) / 6))
            if ([-1, -0.5, 0, 0.5, 1].every((k) => clear(d + k))) {
              shift = d
              break
            }
        if (Number.isNaN(shift)) {
          if (blocked < 0 || i < blocked) blocked = i
          break
        }
        c = add(c, scale(side, hw * shift))
        moved = !high
      } else if (!clear(1) || !clear(-1) || !clear(0)) {
        let best: [number, number] | null = null
        let start = NaN
        for (let j = -20; j <= 21; j++) {
          const ok = j <= 20 && clear(j / 20)
          if (ok && Number.isNaN(start)) start = j
          if (!ok && !Number.isNaN(start)) {
            if (!best || j - 1 - start > best[1] - best[0]) best = [start, j - 1]
            start = NaN
          }
        }
        if (best) {
          c = add(c, scale(side, (hw * (best[0] + best[1])) / 40))
          hw *= Math.max(0.02, (best[1] - best[0]) / 40)
          // squeezed within its old side line: a high section stays clear of the head
          moved = !high
        }
      }
    }
    if (moved && lowest(c, side, hw)[0] < emin) {
      let lo = 0.05
      let hi = 1
      for (let j = 0; j < 7; j++) {
        const mid = (lo + hi) / 2
        if (lowest(c, side, hw * mid)[0] < emin) hi = mid
        else lo = mid
      }
      hw *= lo
    }
    points[i] = c
    widths[i] = 2 * hw
  }

  return {
    shape: { id: lock.id, mirrored, lock, pose, layer: lock.layer, points, tangents, sides, ups, widths, thicks, pile, rootSW: rl.sw, rootLine: rl.line },
    blocked,
  }
}

/** Every lock of the hair on the head, mirror images included, in sewing order (back and bottom first). */
export function solveHairLocks(model: HeadModel, hair: HairLocks, opts: SolveOptions = {}): LockShape[] {
  const out: LockShape[] = []
  const order = hair.locks.map((l, i) => [l, i] as const).sort((x, y) => x[0].layer - y[0].layer || x[1] - y[1])
  for (const [lock] of order) {
    out.push(solveLock(model, hair, lock, false, opts))
    if (lock.mirror) out.push(solveLock(model, hair, lock, true, opts))
  }
  return out
}

// ---------------------------------------------------------------------------- the base patch

/** Outline of the base patch in the scalp frame: around every root line, padded, counter-clockwise. */
export function baseOutline(model: HeadModel, hair: HairLocks, pad = 10): [number, number][] | null {
  const pts: [number, number][] = []
  for (const l of hair.locks) {
    for (const mirrored of l.mirror ? [false, true] : [false]) {
      const [a, b] = lockRootSW(model, l, mirrored)
      pts.push(a, b)
    }
  }
  if (pts.length < 2) return null
  // pad each root end into a small diamond, then take the convex hull
  const cloud: [number, number][] = []
  for (const [s, w] of pts) cloud.push([s - pad, w], [s + pad, w], [s, w - pad], [s, w + pad])
  const hull = convexHull(cloud)
  return hull.length >= 3 ? hull : null
}

function convexHull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const q of p) {
    while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop()
    lower.push(q)
  }
  const upper: [number, number][] = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop()
    upper.push(q)
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)]
}

/** The base patch under the roots, as a fur patch (dome, comb back, fur mask). */
export class HairBaseModel extends FurPatch {
  constructor(model: HeadModel, hair: HairLocks, outline: [number, number][]) {
    let cs = 0
    let cw = 0
    for (const [s, w] of outline) {
      cs += s / outline.length
      cw += w / outline.length
    }
    super(model, scalpAnchor(model), {
      center: [cs, cw],
      turn: 0,
      local: outline.map(([s, w]) => [s - cs, w - cw]),
      puff: hair.base.puff,
      comb: () => [1, 0],
    })
  }
}

/** The base patch of hair locks: when the hair is built from locks, is on and has its base on. */
export function hairBaseModel(model: HeadModel, hair: Hair): HairBaseModel | null {
  if (hair.kind !== 'locks' || !hair.enabled || !hair.base.enabled) return null
  // close round the roots: the patch only hides the head fur between them
  const outline = baseOutline(model, hair, 4)
  return outline ? new HairBaseModel(model, hair, outline) : null
}

// ---------------------------------------------------------------------------- generators

export interface LockPresetDef {
  id: LockPreset
  name: string
  description: string
  messiness: number
  pile: number
}

export const LOCK_PRESET_DEFS: readonly LockPresetDef[] = [
  { id: 'messy', name: 'Messy', description: 'A shaggy mop of long narrow locks in overlapping rows, an uneven fringe over the brow', messiness: 0.6, pile: 90 },
  { id: 'spiky', name: 'Spiky', description: 'Stuffed spikes standing out from the crown', messiness: 0.4, pile: 50 },
  { id: 'bangs', name: 'Bangs', description: 'Two-sided locks falling over the forehead, flat locks behind', messiness: 0.4, pile: 80 },
  { id: 'mohawk', name: 'Mohawk', description: 'A ridge of stuffed spikes down the middle', messiness: 0.3, pile: 50 },
  { id: 'swept', name: 'Swept', description: 'Layered flat locks swept to one side', messiness: 0.4, pile: 90 },
  { id: 'tuft', name: 'Tuft', description: 'A small tuft of locks on top', messiness: 0.5, pile: 70 },
]

export const lockPresetDef = (id: LockPreset): LockPresetDef => LOCK_PRESET_DEFS.find((p) => p.id === id) ?? LOCK_PRESET_DEFS[0]

/** A typical head's landmarks, used when no head is given. */
const TYPICAL: ScalpLayout = { earS: 75, earW: 70, crownS: 95, backS: 175 }

type Size = { w: number; l: number }

/** Roots of a row are this far apart against their width: side by side, touching. */
const ROW_GAP = 1.04
/** The stretch of the scalp beside the ears (mm in front of and behind the ear's base, along the head). */
const EAR_FRONT = 40
const EAR_BACK = 55
/** Least half widths (mm) a row may use in front of the ears (the forehead: room for a fringe of three clumps) and
 * behind them (the back of the head): a head whose ears sit close together (a rabbit's) is as wide there as any other. */
const OPEN_FRONT = 75
const OPEN_BACK = 61
/** Least share of its width a spike rooted between the ears needs as room between them (its base may be pinched a
 * little where it stands up between them, never to a wire): a spike with less room takes a slimmer size or is left out. */
const SPIKE_EAR_ROOM = 0.6

/** Locks generated for a preset. Each uses two or three lock sizes, keeps the smallest buildable sizes and is layered back to front. */
export function generateLocks(preset: LockPreset, layout: ScalpLayout = TYPICAL): HairLock[] {
  const out: HairLock[] = []
  const { earS, earW, backS } = layout
  // rows sit at fixed shares of the way from the hairline to the back, so they keep their order on any head
  const back = clamp(backS - 15, 90, 260)
  let n = 0
  const add = (layer: number, s: number, w: number, size: Size, o: Partial<HairLock>) => {
    n++
    const r2 = (x: number) => Math.round(x * 100) / 100
    const l: HairLock = { ...defaultLock(`${preset[0]}${n}`), layer, root: [Math.round(s), Math.round(w)], rootWidth: size.w, length: size.l, ...o }
    out.push({ ...l, direction: wrapDeg(Math.round(l.direction)), lift: r2(l.lift), curl: r2(l.curl), twist: r2(l.twist), taper: r2(l.taper) })
  }
  // in front of the ears and behind them a head whose ears sit close together is as wide as any other: only the rows
  // beside the ears are held in by them
  const besideEars = (s: number) => s - earS > -EAR_FRONT && s - earS < EAR_BACK
  /** How far out from the middle a row's roots may go: clear of the ears beside them, round the back of the head behind them. */
  const reach = (s: number, width: number, share = 1) => {
    const lim = besideEars(s)
      ? 0.55 * earW - width / 2
      : s > earS
        ? Math.max(earW, OPEN_BACK) + 24 - width / 2
        : Math.max(earW, OPEN_FRONT) - 8 - width / 2
    return Math.max(0, lim * share)
  }
  const spacing = (s: number, width: number) => (width * ROW_GAP) / Math.max(0.5, layout.wScale?.(s) ?? 1)
  /** Root positions across a row at s: as many locks as fit side by side (touching, not overlapping) within ±half, centred. */
  const row = (s: number, half: number, width: number, max = 9) => {
    const step = spacing(s, width)
    const count = Math.max(1, Math.min(max, Math.floor((2 * half) / step + 1e-6) + 1))
    return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step)
  }
  /** A row of lying locks that would hold only one lock between the ears (ears close together) starts just in front of
   * them or just behind them instead, whichever is nearer, as a full row whose locks fall past the ears: one lock
   * squeezed between the ears read as a crease or a stitch, and the head as bare. */
  const offEars = (s: number, width: number) => {
    if (!besideEars(s) || 2 * reach(s, width) >= spacing(s, width)) return s
    return s - earS < (EAR_BACK - EAR_FRONT) / 2 ? earS - EAR_FRONT - 1 : earS + EAR_BACK + 1
  }
  const alt = (i: number, a: number, b: number) => (i % 2 ? a : b)
  /** The largest of the sizes (widest first) no wider than `size` that a spike rooted at s has room for between the ears
   * (any, in front of or behind them); null where none fits (a head whose ears sit close together, a rabbit's). */
  const spikeFit = (s: number, size: Size, sizes: Size[]) => {
    const room = layout.earRoom?.(s) ?? Infinity
    return room >= size.w * SPIKE_EAR_ROOM ? size : (sizes.find((z) => z.w <= size.w && z.w * SPIKE_EAR_ROOM <= room) ?? null)
  }
  const side = (w: number) => (w > 0 ? 1 : w < 0 ? -1 : 0)
  // how far the head leans back at s (from the head, or roughly from the landmarks): 0 on top, 90 at the upright back
  const tilt = (s: number) => layout.tilt?.(s) ?? clamp(-30 + (120 * s) / Math.max(60, backS), -40, 100)
  /** A spike rooted at s that leans `lean` degrees back from straight up (negative: forward), fanned `fan` degrees to the
   * side: set back or forward and lifted as the head's slope there needs (straight back on the back of the head would
   * stick out like a twig). */
  const stand = (s: number, lean: number, fan = 0) => {
    const a = lean - tilt(s)
    const lift = clamp((90 - Math.abs(a) - 6) / 78, 0, 1)
    return a >= 0 ? { direction: fan, lift } : { direction: 180 - fan, lift }
  }

  switch (preset) {
    case 'messy': {
      // a shaggy mop: many narrow locks of long fur in overlapping rows, sewn from the back forward like shingles, each
      // row lying over the roots of the row behind it. The back rows fall down the back of the head and fan out behind
      // the ears; a crown row between the ears stands up a little before it falls (volume); at the front a fringe of
      // two-sided locks of two lengths falls over the brow, and the front row, rooted between the fringe's roots at the
      // hairline, sweeps back over the top and down the temples, each covering the other's roots. Narrow locks long for
      // their width read as locks of hair: wide short ones read as flaps, like small ears or a visor.
      const XL = { w: 40, l: 140 }
      const L = { w: 36, l: 120 }
      const M = { w: 30, l: 105 }
      const S = { w: 28, l: 90 }
      /** Root positions across a row, with an even or odd count so that the next row's roots fall between them: one lock
       * fewer, or with `more` (the back rows, round the back of the head behind the ears) one more, half a step further
       * out on each side (one fewer left the broad back locks three to a row and half the back bare). */
      const stag = (s: number, width: number, odd: boolean, more = false, half = reach(s, width)) => {
        const all = row(s, half, width)
        if (all.length < 2 || (all.length % 2 === 1) === odd) return all
        return more ? row(s, half + (spacing(s, width) / 2) * 1.01, width, all.length + 1) : row(s, half, width, all.length - 1)
      }
      // the row just behind the ears is rooted where the ears end (clear of them 8 and 25 mm over the scalp), not a fixed
      // 58 mm behind their bases: there the head behind the ears was bare, seen from behind and from the side
      let behind = earS + EAR_BACK + 3
      const roomAt = layout.earRoom
      if (roomAt) {
        for (let s = earS + 16; s < behind - 6; s += 3) {
          if ([0, 6, 12].every((d) => roomAt(s + d) === Infinity)) {
            behind = s + 6
            break
          }
        }
      }
      // the back rows, from the bottom up: long locks lying down the back of the head, their tips flicking a little
      const backRows: [number, Size, boolean][] = [
        [earS + 120, XL, true],
        [earS + 88, XL, false],
        [behind, L, true],
      ]
      let layer = 0
      // all leaning one way a little and fanned out only a little (at most 15 degrees), so the back reads as one combed
      // mass (fanned out from the crown they crossed and splayed like legs); the outer ones, beside the ears, turn under
      // instead of flicking out (flicked, they stood out from the ears like small wings)
      for (const [s, size, odd] of backRows) {
        // (the row just behind the ears keeps its extra lock but draws its roots in to its reach, overlapping a little:
        // set out half a step further, its outer lock hung down behind an ear like a floppy ear)
        // (clear of the ears, the row behind them reaches round the back of the head like the rows below it)
        const lim = s === behind && behind < earS + EAR_BACK + 3 ? Math.max(earW, OPEN_BACK) + 24 - size.w / 2 : reach(s, size.w)
        let ws = stag(s, size.w, odd, true, lim)
        const far = Math.max(...ws.map(Math.abs))
        if (s < earS + EAR_BACK + 10 && far > lim) ws = ws.map((w) => (w * lim) / far)
        const edge = Math.max(...ws.map(Math.abs))
        ws.forEach((w, i) => {
          const k = layer + i
          const outer = ws.length > 2 && Math.abs(w) >= edge - 1
          // (the outer locks of the row just behind the ears are shorter and fall straight back, drawn in a little: long
          // and fanned out, they hung down behind the ears like floppy ears, seen from the front three-quarter view)
          const byEar = outer && s < earS + EAR_BACK + 10
          add(layer, s, w, byEar ? M : size, {
            direction: byEar ? -side(w) * 8 : clamp(w * 0.3, -15, 15) + 3 + alt(k, 5, -5),
            // (the outer ones lie on the head: lifted, they stood off its outline beside and behind the ears like flaps)
            lift: outer ? 0 : 0.04 * layer,
            curl: outer ? -0.1 : alt(k, 0.14, -0.06),
            twist: outer ? 0 : alt(k, 0.15, -0.15),
            // (cut like the crown lock, so the cut list keeps its pieces)
            taper: byEar ? 0.5 : 0.4,
            tip: (k % 3 === 2 && !byEar ? 'fork' : 'point') as LockTip,
          })
        })
        layer++
      }
      // the crown: a row rooted just behind the top row's roots, lying back between the ears over the back rows' roots and
      // drawn in a little toward the middle, so the top of the head between the fringe and the back rows is covered (it was
      // bare head fur), standing up a little (volume); as many as the room between the ears takes (one where they sit close
      // together, none where there is no room for one)
      const coverS = earS - EAR_FRONT + 9
      const room = Math.min(...[10, 25, 40, 55, 70].map((d) => layout.earRoom?.(coverS + d) ?? Infinity))
      if (room >= M.w * 0.6) {
        // (two drawn in toward each other where the room takes them, so their edges pass the ears; else one on the middle line)
        const two = room >= M.w * 1.3 && 2 * reach(coverS, M.w) >= spacing(coverS, M.w)
        const ws = two ? row(coverS, Math.min(reach(coverS, M.w), M.w * 0.55), M.w, 2) : [0]
        ws.forEach((w, i) => {
          add(layer, coverS, w, M, { direction: -w * 0.6 + alt(i, 5, -5), lift: 0.05, curl: alt(i, 0.08, -0.06), twist: alt(i, 0.2, -0.2), taper: 0.5, tip: 'point' })
        })
        layer++
      }
      // the top, in front of the ears: a row falling forward over the fringe's roots, shorter than the fringe, so the
      // fringe is layered (set back over the crown instead, these ran into the ears at high Messiness)
      const topS = earS - EAR_FRONT - 1
      const tops = stag(topS, M.w, false)
      const topEdge = Math.max(...tops.map(Math.abs))
      tops.forEach((w, i) => {
        // (its outer locks fall straight forward and lie on the head: fanned out, they stood out past the head's outline
        // on the far side of the forehead like wings, seen from the three-quarter view)
        const edge = tops.length > 2 && Math.abs(w) >= topEdge - 1
        // (combed nearly parallel, so the hair at low Messiness is neat: fanned out and twisted either way, the outer ones
        // stood out past the head's outline on the far side like wings, and the hair looked messy at any Messiness)
        add(layer, topS, w, edge ? S : M, { direction: edge ? 180 + side(w) * 12 : 180 - w * 0.1 + alt(i, 6, -6), lift: edge ? 0 : 0.05, curl: alt(i, -0.06, 0.04), twist: alt(i, 0.15, -0.15), taper: edge ? 0.4 : 0.55, tip: (i % 2 && !edge ? 'fork' : 'point') as LockTip })
      })
      layer++
      // the fringe: two-sided locks of two lengths across the forehead, rooted a little behind the hairline, falling forward
      // over the brow, ending in points or split tips that turn under a little
      const fringeS = 15
      const fringe = row(fringeS, Math.max(earW, OPEN_FRONT) - S.w / 2, S.w)
      // (no temple locks: short locks at its ends, falling forward and down the temples, read as extra lop ears on the
      // sides of the forehead, stood out past the head's outline on the far side like wings, and showed as tabs by the ear
      // bases from behind; the top row's outer locks cover the temples)
      const inner = fringe.length > 3 ? fringe.slice(1, -1) : fringe
      // (its ends, where the forehead has room for five: short and falling straight forward, turned in a little toward the
      // middle and lying on the head, like the top row's outer locks, so the fringe covers the forehead between the outer
      // corners of the eyes instead of a small cluster in the middle; not down the temples, where they read as lop ears)
      if (inner !== fringe)
        for (const w of [fringe[0], fringe[fringe.length - 1]])
          add(layer, fringeS, w + side(w) * 2, S, { build: 'double', direction: 180 + side(w) * 12, lift: 0, curl: -0.06, twist: 0, taper: 0.4, tip: 'point' })
      inner.forEach((w, i) => {
        const mid = Math.abs(i - (inner.length - 1) / 2)
        // (counted along the whole row, so the fringe alternates as it did with its temple locks)
        const k = i + (inner === fringe ? 0 : 1)
        add(layer, fringeS, w, mid % 2 < 0.5 ? M : S, {
          build: 'double',
          direction: 180 - w * 0.1 + alt(k, 4, -4),
          lift: 0,
          curl: alt(k, -0.05, -0.12),
          twist: alt(k, 0.12, -0.12),
          taper: 0.55,
          tip: (k % 2 ? 'fork' : 'point') as LockTip,
        })
      })
      layer++
      // the front row, rooted at the hairline between the middle of the fringe's roots: one lock, or two side by side, back
      // over the top to the line of the ears; the fringe covers their roots and they cover the fringe's. Short and straight
      // back, they end on top of the head in front of the ears (longer and fanned out, they ran round the ears and their
      // tips stood out beside the ear bases from behind, like small wings)
      const frontS = -5
      stag(frontS, L.w, fringe.length % 2 === 0)
        .filter((w) => Math.abs(w) <= 25)
        .forEach((w, i) => {
          add(layer, frontS, side(w) * 15, S, { direction: -side(w) * 2, lift: 0.12, curl: -0.1, twist: alt(i, 0.15, -0.15), taper: 0.4, tip: 'point' })
        })
      break
    }
    case 'spiky': {
      // stuffed spikes: the back ones lean back and up from the back of the head, the crown ones stand up
      const S = { w: 35, l: 75 }
      const M = { w: 40, l: 95 }
      // (between close-set ears: a slimmer, shorter spike)
      const XS = { w: 30, l: 65 }
      const c = back * 0.4
      const spike = { build: 'stuffed' as const, tip: 'point' as const, taper: 0.7 }
      const s0 = back * 0.74
      row(s0, reach(s0, M.w, 0.9), M.w).forEach((w) => add(0, s0, w, M, { ...spike, ...stand(s0, 50, w * 0.6), curl: -0.1 }))
      const s1 = back * 0.52
      const m1 = spikeFit(s1, M, [M, S, XS])
      // (lifted 0.7: at 0.55 messiness could curl one down over the back of the head like a horn)
      if (m1) row(s1, reach(s1, m1.w, 0.95), m1.w).forEach((w) => add(1, s1, w, m1, { ...spike, direction: Math.atan2(w, s1 - c + 20) / DEG, lift: 0.7 }))
      const s2 = spikeFit(c - 10, S, [S, XS])
      if (s2) add(2, c - 10, 0, s2, { ...spike, direction: 0, lift: 0.95 })
      const s3 = back * 0.15
      row(s3, reach(s3, S.w, 0.75), S.w).forEach((w) => add(3, s3, w, S, { ...spike, direction: 180 - Math.atan2(w, c - s3 + 25) / DEG, lift: 0.7 }))
      break
    }
    case 'bangs': {
      // flat locks behind; two-sided locks rooted at the hairline that fall forward over the forehead
      const S = { w: 30, l: 75 }
      const M = { w: 35, l: 95 }
      const L = { w: 45, l: 95 }
      const s0 = offEars(back * 0.76, L.w)
      row(s0, reach(s0, L.w), L.w).forEach((w) => add(0, s0, w, L, { direction: w * 0.4, lift: 0, curl: -0.15, tip: 'round' }))
      const s1 = offEars(back * 0.5, L.w)
      row(s1, reach(s1, L.w), L.w).forEach((w) => add(1, s1, w, L, { direction: w * 0.5, lift: 0.05, curl: -0.1, tip: 'round' }))
      const s2 = offEars(back * 0.1, M.w)
      row(s2, reach(s2, M.w), M.w).forEach((w, i) =>
        add(2, s2, w, M, { build: 'double', direction: 180 - w * 0.3, lift: 0, curl: -0.1, taper: 0.6, tip: i % 3 === 1 ? 'round' : 'point' }),
      )
      const s3 = -28
      row(s3, reach(s3, S.w), S.w).forEach((w) => add(3, s3, w, S, { build: 'double', direction: 180 - w * 0.4, lift: 0, curl: -0.15, taper: 0.7 }))
      break
    }
    case 'mohawk': {
      const S = { w: 30, l: 70 }
      const M = { w: 35, l: 95 }
      const L = { w: 40, l: 120 }
      const spike = { build: 'stuffed' as const, tip: 'point' as const, taper: 0.75, rootTurn: 0 }
      const rows = 6
      for (let i = 0; i < rows; i++) {
        const f = i / (rows - 1)
        const s = back - 5 - f * (back - 15)
        // between the ears a spike stands in the middle, as wide as they leave room for, or is left out
        const size = spikeFit(s, f < 0.2 || f > 0.85 ? S : f > 0.35 && f < 0.7 ? L : M, [L, M, S])
        if (!size) continue
        // back to front, sewn in that order; each leans from straight up (whatever the slope of the head under it), the back ones back, the front one forward
        add(i, s, besideEars(s) ? 0 : i % 2 ? 6 : -6, size, { ...spike, ...stand(s, 40 - 70 * f) })
      }
      break
    }
    case 'swept': {
      // overlapping flat locks combed over to the left, the front ones across the forehead
      const M = { w: 40, l: 100 }
      const L = { w: 45, l: 90 }
      const N = { w: 32, l: 100 }
      const rows: [number, Size, number, number][] = [
        [back * 0.76, L, 30, 0],
        [back * 0.6, L, 55, 0.05],
        [back * 0.4, M, 80, 0.1],
        [back * 0.21, M, 105, 0.15],
        [back * 0.03, M, 140, 0.15],
      ]
      rows.forEach(([s0, size, dir, lift], layer) => {
        const s = offEars(s0, size.w)
        // the hairline row, seen from the front: locks of two widths whose ends taper to points (even, rounded ones read
        // as a row of tubes)
        const front = layer === rows.length - 1
        row(s, reach(s, size.w), size.w).forEach((w, i) =>
          add(layer, s, w, front && i % 2 ? N : size, {
            direction: dir + w * 0.25,
            lift,
            twist: 0.2 + 0.03 * layer,
            curl: layer < 2 ? -0.1 : 0.15 + 0.03 * layer,
            ...(front ? { taper: alt(i, 0.8, 0.65) } : {}),
          }),
        )
      })
      break
    }
    case 'tuft': {
      const S = { w: 25, l: 65 }
      const M = { w: 30, l: 85 }
      const c = Math.min(45, back * 0.3)
      row(c + 22, 32, M.w, 3).forEach((w) => add(0, c + 22, w, M, { direction: w * 1.5, lift: 0.6, curl: 0.2 }))
      row(c, 16, M.w, 2).forEach((w) => add(1, c, w, M, { direction: 180 + w * 2, lift: 0.7, curl: 0.3 }))
      add(2, c - 16, 0, S, { direction: 180, lift: 0.8, curl: 0.45 })
      break
    }
  }
  return out
}

/** A whole hair from a preset: its locks, messiness and pile. */
export function hairLocksPreset(preset: LockPreset, seed = 1, layout?: ScalpLayout): HairLocks {
  const def = lockPresetDef(preset)
  return {
    kind: 'locks',
    enabled: true,
    preset,
    locks: generateLocks(preset, layout),
    messiness: def.messiness,
    seed,
    color: null,
    pile: def.pile,
    length: 1,
    lift: 0,
    base: { enabled: false, puff: 0 },
  }
}
