import { newSeamId, PILE_MAX, PILE_MIN, type Design, type FurFill } from './design'
import { regionPile } from './fur'
import { HAIR_LIMITS } from './hair'
import { LOCK_LIMITS, lockPose, type HairLock, type HairLocks, type LockBuild } from './hairLocks'
import { CHEEK_FLUFF_LIMITS } from './cheekFluff'
import { EAR_FLUFF_LIMITS } from './earWrap'
import { pointInPoly, type HeadRegions, type Region } from './regions'

/**
 * Clicking the 3D view picks a part of the head to recolour and set the pile of: a fur piece
 * (found by its point in the head's parameter space), the nose, an eye, an ear surface, the
 * hair puff, a hair lock, the cheek fluff or the neck skirt. These are pure functions over the design; the viewport finds the
 * target and the inspector card shows and changes it.
 */
export type PickTarget =
  | { kind: 'piece'; u: number; v: number }
  | { kind: 'nose' }
  | { kind: 'eye'; side: 'left' | 'right'; part: EyePart }
  | { kind: 'ear'; part: 'outer' | 'inner' | 'rim' | 'tip' | 'fluff'; side: 'left' | 'right' }
  | { kind: 'hair' }
  /** One lock of hair built from locks (a mirrored lock's twin picks the same id). */
  | { kind: 'hairLock'; id: string }
  | { kind: 'cheekFluff' }
  | { kind: 'skirt' }
  | { kind: 'throat' }

/** The parts of an eye with their own colour; the socket wall is there on follow-me eyes. */
export type EyePart = 'sclera' | 'iris' | 'pupil' | 'socket'

/** Which part of the eye artwork a point is on, from its distance to the eye centre (mm). */
export function eyePartAt(irisRadius: number, r: number): EyePart {
  return r < irisRadius * PUPIL_SHARE ? 'pupil' : r < irisRadius ? 'iris' : 'sclera'
}

/** Pupil radius as a share of the iris radius (the eye artwork and the pattern's guides). */
export const PUPIL_SHARE = 0.48

/** What a change to a fur piece applies to. */
export type PickScope = 'piece' | 'marking' | 'base'

export interface PileInfo {
  value: number
  min: number
  max: number
  step: number
  /** The value comes from elsewhere (the base pile, the marking's); `defaultLabel` says where. */
  inherited: boolean
  /** null: this pile cannot be set back to a default. */
  defaultLabel: string | null
}

export interface PickInfo {
  title: string
  /** What the change applies to, in a few words. */
  detail: string
  color: string
  pile: PileInfo | null
  /** For fur pieces: the scopes that make sense, the first being the default. */
  scopes: { value: PickScope; label: string }[]
  scope: PickScope | null
  /** For one side of a mirrored piece: whether the change applies to both sides. */
  mirror: boolean | null
  /** A reset is possible (a piece's own fill, the hair or neck colour following the head). */
  reset: string | null
  /** For an eye: its parts, to choose which one the colour is for. */
  parts?: { value: EyePart; label: string }[]
  /** For an eye: whether each eye has its own iris colour. */
  perEye?: boolean
  /** For a hair lock: its length (mm) and build. */
  /** `length` as set; `shown` as drawn, after the hair's *Length* and its messiness, and shorter where an ear is in the
   * way of a spike (`shortened`). */
  lock?: { id: string; length: number; shown: number; shortened: boolean; min: number; max: number; step: number; build: LockBuild }
}

export interface PickChange {
  color?: string
  /** null: back to the inherited pile. */
  pile?: number | null
  mirror?: boolean
  reset?: boolean
  /** Eyes: give each eye its own iris colour (both start as the current one) or one for both. */
  perEye?: boolean
  /** Hair locks: the lock's length (mm) and build. */
  length?: number
  build?: LockBuild
}

/** How each build of hair lock is made, in a few words (the pick card, the Hair tab). */
export const LOCK_BUILD_NAMES: Record<LockBuild, string> = { flat: 'Flat', double: 'Two-sided', stuffed: 'Stuffed spike' }

/** The lock a pick names, with the hair it belongs to. */
function pickedLock(design: Design, id: string): { hair: HairLocks; lock: HairLock } | null {
  const hair = design.hair
  if (hair.kind !== 'locks' || !hair.enabled) return null
  const lock = hair.locks.find((l) => l.id === id)
  return lock ? { hair, lock } : null
}

const SIDE_NAME = { L: 'left', R: 'right', C: '' } as const

/** The fur piece at a point of the head's parameter space (later pieces lie on top). */
export function findPiece(regions: HeadRegions, u: number, v: number): Region | null {
  for (let i = regions.fur.length - 1; i >= 0; i--) {
    const r = regions.fur[i]
    if (r.geom.some((poly) => pointInPoly(u, v, poly))) return r
  }
  return null
}

/** The point of a piece's other side (the character's other half), or null for a centre piece. */
function twinPoint(r: Region, u: number, v: number): [number, number] | null {
  return r.side === 'C' || Math.abs(u) < 1e-6 ? null : [-u, v]
}

/** The scope a piece is edited in unless the user picks another. */
export function defaultScope(r: Region): PickScope {
  return r.fill ? 'piece' : r.marking ? 'marking' : 'piece'
}

/**
 * The piece's own fill as the design has it now. The regions are rebuilt a moment after each
 * edit, so during a slider drag they can be a step behind: look the fill up in the design (by
 * id, or by its point lying in the piece) rather than trusting the region's copy.
 */
function ownFill(design: Design, r: Region, u: number, v: number): FurFill | null {
  const fills = design.furLayout.fills
  if (r.fill) {
    const f = fills.find((x) => x.id === r.fill!.id)
    if (f) return f
  }
  const poly = r.geom.find((p) => pointInPoly(u, v, p)) ?? r.geom[0]
  for (let i = fills.length - 1; i >= 0; i--) {
    const f = fills[i]
    if (pointInPoly(f.u, f.v, poly) || (f.mirror && pointInPoly(-f.u, f.v, poly))) return f
  }
  return null
}

/** The piece's marking as the design has it now. */
const markingOf = (design: Design, r: Region) => (r.marking ? (design.markings.find((m) => m.id === r.marking!.id) ?? null) : null)

const furPile = (value: number, inherited: boolean, defaultLabel: string | null): PileInfo => ({
  value,
  min: PILE_MIN,
  max: PILE_MAX,
  step: 0.5,
  inherited,
  defaultLabel,
})

export function describePick(
  design: Design,
  regions: HeadRegions | null,
  target: PickTarget,
  scope?: PickScope | null,
  /** A lock's length as drawn in the 3D view, where known. */
  drawnLength?: (id: string) => number | undefined,
  /** The pattern's label of a hair lock (A1, B3 ...), so the card names it as the pattern and the guide do. */
  lockLabel?: (id: string) => string | null,
): PickInfo | null {
  const base = design.fur.pile
  switch (target.kind) {
    case 'piece': {
      if (!regions) return null
      const r = findPiece(regions, target.u, target.v)
      if (!r) return null
      const sc = scope && (scope === 'piece' || (scope === 'marking') === !!r.marking) ? scope : defaultScope(r)
      const side = SIDE_NAME[r.side]
      const scopes: PickInfo['scopes'] = [{ value: 'piece', label: 'This piece' }]
      if (r.marking) scopes.push({ value: 'marking', label: `Whole ${r.marking.name.toLowerCase()}` })
      else scopes.push({ value: 'base', label: 'All base fur' })
      const twin = twinPoint(r, target.u, target.v)
      const title = side ? `${r.name} (${side})` : r.name
      if (sc === 'base') {
        return {
          title,
          detail: 'The head’s base colour and pile: every piece without a marking or its own colour.',
          color: design.colors.base,
          pile: furPile(base, false, null),
          scopes,
          scope: sc,
          mirror: null,
          reset: null,
        }
      }
      const mk = markingOf(design, r)
      if (sc === 'marking' && mk) {
        const m = mk
        return {
          title,
          detail: `The ${m.name.toLowerCase()} marking: every piece it covers.`,
          color: m.color,
          pile: furPile(m.pile ?? base, m.pile === null, 'Base pile'),
          scopes,
          scope: sc,
          mirror: null,
          reset: null,
        }
      }
      const own = ownFill(design, r, target.u, target.v)
      const mirror = twin ? (own ? own.mirror : true) : null
      return {
        title,
        detail: mirror ? 'This piece and the matching piece on the other side.' : 'Only this piece.',
        color: own?.color ?? mk?.color ?? design.colors.base,
        pile: furPile(regionPile(design, { marking: mk ?? undefined, fill: own ?? undefined }), own?.pile == null, mk?.pile != null ? 'Marking’s pile' : 'Base pile'),
        scopes,
        scope: sc,
        mirror,
        reset: own ? 'Reset piece' : null,
      }
    }
    case 'eye':
      return describeEye(design, target.side, target.part)
    case 'nose':
      return { title: 'Nose', detail: 'The nose colour.', color: design.colors.nose, pile: null, scopes: [], scope: null, mirror: null, reset: null }
    case 'ear': {
      const both = 'Both ears.'
      if (target.part === 'outer' || target.part === 'rim') {
        const p = design.earFur.back
        return {
          title: target.part === 'rim' ? 'Ear front border' : 'Ear (back)',
          detail: target.part === 'rim' ? 'The back fur wrapping onto the front: the same fur as the ear backs, on both ears.' : both,
          color: design.colors.earOuter,
          pile: furPile(p ?? base, p === null, 'Base pile'),
          scopes: [],
          scope: null,
          mirror: null,
          reset: null,
        }
      }
      if (target.part === 'fluff') {
        const h = EAR_FLUFF_LIMITS.pile
        return {
          title: 'Ear fluff',
          detail: 'The tuft of long fur in both ears.',
          color: design.earFluff.color,
          pile: { value: design.earFluff.pile, min: h.min, max: h.max, step: h.step, inherited: false, defaultLabel: null },
          scopes: [],
          scope: null,
          mirror: null,
          reset: null,
        }
      }
      if (target.part === 'inner') {
        const p = design.earFur.inner
        return {
          title: 'Inner ear',
          detail: both,
          color: design.colors.innerEar,
          pile: furPile(p ?? base, p === null, 'Base pile'),
          scopes: [],
          scope: null,
          mirror: null,
          reset: null,
        }
      }
      const tip = earTip(design, target.side)
      if (!tip) return null
      const back = design.earFur.back ?? base
      return {
        title: tip.name,
        detail: tip.side === 'both' ? `The ${tip.name.toLowerCase()} marking on both ears.` : `The ${tip.name.toLowerCase()} marking.`,
        color: tip.color,
        pile: furPile(tip.pile ?? back, tip.pile === null, 'Ear pile'),
        scopes: [],
        scope: null,
        mirror: null,
        reset: null,
      }
    }
    case 'hair': {
      const h = HAIR_LIMITS.pile
      return {
        title: 'Hair',
        detail:
          design.hair.kind === 'locks'
            ? `The base patch and every lock without its own colour or pile${design.hair.color === null ? ' (now the head’s base colour)' : ''}.`
            : design.hair.color === null
              ? 'The hair puff (now the head’s base colour).'
              : 'The hair puff.',
        color: design.hair.color ?? design.colors.base,
        pile: { value: design.hair.pile, min: h.min, max: h.max, step: h.step, inherited: false, defaultLabel: null },
        scopes: [],
        scope: null,
        mirror: null,
        reset: design.hair.color !== null ? 'Use base colour' : null,
      }
    }
    case 'hairLock': {
      const found = pickedLock(design, target.id)
      if (!found) return null
      const { hair, lock } = found
      const ownPile = lock.pile !== null
      const order = [...new Set(hair.locks.map((l) => l.layer))].sort((a, b) => a - b).indexOf(lock.layer) + 1
      const build = { flat: 'A flat lock', double: 'A two-sided lock', stuffed: 'A stuffed spike' }[lock.build]
      const tip = { point: 'a pointed tip', round: 'a round tip', blunt: 'a blunt tip', fork: 'a forked tip' }[lock.tip]
      const where = lock.mirror ? ', one on each side' : ''
      const posed = Math.round(lockPose(hair, lock).length)
      const drawn = drawnLength?.(lock.id)
      return {
        title: `Hair lock ${lockLabel?.(lock.id) ?? lock.id}`,
        detail: `${build} with ${tip}${where}, sewn in layer ${order}.${lock.color === null ? ' Colour: the hair’s.' : ''}`,
        color: lock.color ?? hair.color ?? design.colors.base,
        pile: {
          value: lock.pile ?? hair.pile,
          min: LOCK_LIMITS.pile.min,
          max: LOCK_LIMITS.pile.max,
          step: LOCK_LIMITS.pile.step,
          inherited: !ownPile,
          defaultLabel: 'Hair pile',
        },
        scopes: [],
        scope: null,
        mirror: null,
        reset: lock.color !== null ? 'Use the hair colour' : null,
        lock: { id: lock.id, length: lock.length, shown: drawn ?? posed, shortened: drawn !== undefined && drawn < posed, ...LOCK_LIMITS.length, build: lock.build },
      }
    }
    case 'cheekFluff': {
      const h = CHEEK_FLUFF_LIMITS.pile
      const cf = design.cheekFluff
      return {
        title: 'Cheek fluff',
        detail: cf.color === null ? 'Both cheeks (now the head’s base colour).' : 'Both cheeks.',
        color: cf.color ?? design.colors.base,
        pile: { value: cf.pile, min: h.min, max: h.max, step: h.step, inherited: false, defaultLabel: null },
        scopes: [],
        scope: null,
        mirror: null,
        reset: cf.color !== null ? 'Use base colour' : null,
      }
    }
    case 'skirt':
      return {
        title: 'Neck',
        detail: 'The fur neck. Its pile is the head’s base pile.',
        color: design.skirt.color ?? design.colors.base,
        pile: null,
        scopes: [],
        scope: null,
        mirror: null,
        reset: design.skirt.color !== null ? 'Use base colour' : null,
      }
    case 'throat':
      return {
        title: 'Throat panel',
        detail: 'The panel down the front of the neck.',
        color: design.skirt.throat ?? design.skirt.color ?? design.colors.base,
        pile: null,
        scopes: [],
        scope: null,
        mirror: null,
        reset: null,
      }
  }
}

/** The design colour an eye part uses: the right eye has its own iris with heterochromia. */
function eyeColorKey(design: Design, side: 'left' | 'right', part: EyePart): 'sclera' | 'iris' | 'irisRight' | 'pupil' | 'eyeSocket' {
  if (part === 'iris') return side === 'right' && design.features.heterochromia ? 'irisRight' : 'iris'
  return part === 'socket' ? 'eyeSocket' : part
}

const EYE_PART_NAME: Record<EyePart, string> = { sclera: 'White', iris: 'Iris', pupil: 'Pupil', socket: 'Socket' }

function describeEye(design: Design, side: 'left' | 'right', part: EyePart): PickInfo {
  const followMe = design.features.eyeStyle === 'followMe'
  const p: EyePart = part === 'socket' && !followMe ? 'sclera' : part
  const parts: { value: EyePart; label: string }[] = (['sclera', 'iris', 'pupil'] as EyePart[]).map((value) => ({ value, label: EYE_PART_NAME[value] }))
  if (followMe) parts.push({ value: 'socket', label: EYE_PART_NAME.socket })
  const own = p === 'iris' && design.features.heterochromia
  const what =
    p === 'socket' ? 'The wall of both eye sockets.' : own ? `The ${side} eye’s iris (each eye has its own: “Different colour per eye” is on).` : `The ${EYE_PART_NAME[p].toLowerCase()} of both eyes.`
  return {
    title: own ? `${side === 'left' ? 'Left' : 'Right'} eye` : 'Eyes',
    detail: what,
    color: design.colors[eyeColorKey(design, side, p)],
    pile: null,
    scopes: [],
    scope: null,
    mirror: null,
    reset: null,
    parts,
    perEye: design.features.heterochromia,
  }
}

function earTip(design: Design, side: 'left' | 'right') {
  return design.markings.find((m) => m.enabled && m.type === 'earTips' && (m.side === 'both' || m.side === side)) ?? null
}

/** The design with a change to the picked part. Unknown targets leave it as it is. */
export function applyPick(design: Design, regions: HeadRegions | null, target: PickTarget, scope: PickScope | null, change: PickChange): Design {
  const pile = (p: number) => Math.min(PILE_MAX, Math.max(PILE_MIN, p))
  switch (target.kind) {
    case 'piece': {
      if (!regions) return design
      const r = findPiece(regions, target.u, target.v)
      if (!r) return design
      const sc = scope && (scope === 'piece' || (scope === 'marking') === !!r.marking) ? scope : defaultScope(r)
      if (sc === 'base') {
        return {
          ...design,
          colors: change.color !== undefined ? { ...design.colors, base: change.color } : design.colors,
          fur: change.pile != null ? { ...design.fur, pile: pile(change.pile) } : design.fur,
        }
      }
      if (sc === 'marking' && r.marking) {
        const id = r.marking.id
        return {
          ...design,
          markings: design.markings.map((m) =>
            m.id !== id
              ? m
              : {
                  ...m,
                  ...(change.color !== undefined ? { color: change.color } : {}),
                  ...(change.pile !== undefined ? { pile: change.pile === null ? null : pile(change.pile) } : {}),
                },
          ),
        }
      }
      return withFills(design, pieceFills(design.furLayout.fills, ownFill(design, r, target.u, target.v), r, target.u, target.v, change, pile))
    }
    case 'nose':
      return change.color !== undefined ? { ...design, colors: { ...design.colors, nose: change.color } } : design
    case 'eye': {
      let next = design
      if (change.perEye !== undefined && change.perEye !== design.features.heterochromia) {
        // Turning it on, both eyes keep the colour they show now, ready to change the clicked one
        // on its own; turning it off, both take the clicked eye's colour.
        const iris = target.side === 'right' && design.features.heterochromia ? design.colors.irisRight : design.colors.iris
        next = {
          ...next,
          features: { ...next.features, heterochromia: change.perEye },
          colors: change.perEye ? { ...next.colors, irisRight: next.colors.iris } : { ...next.colors, iris },
        }
      }
      if (change.color === undefined) return next
      const part = target.part === 'socket' && next.features.eyeStyle !== 'followMe' ? 'sclera' : target.part
      return { ...next, colors: { ...next.colors, [eyeColorKey(next, target.side, part)]: change.color } }
    }
    case 'ear': {
      if (target.part === 'tip') {
        const tip = earTip(design, target.side)
        if (!tip) return design
        return {
          ...design,
          markings: design.markings.map((m) =>
            m.id !== tip.id
              ? m
              : {
                  ...m,
                  ...(change.color !== undefined ? { color: change.color } : {}),
                  ...(change.pile !== undefined ? { pile: change.pile === null ? null : pile(change.pile) } : {}),
                },
          ),
        }
      }
      if (target.part === 'fluff') {
        const h = EAR_FLUFF_LIMITS.pile
        let ef = design.earFluff
        if (change.color !== undefined) ef = { ...ef, color: change.color }
        if (change.pile != null) ef = { ...ef, pile: Math.min(h.max, Math.max(h.min, change.pile)) }
        return ef === design.earFluff ? design : { ...design, earFluff: ef }
      }
      // The border on the front is the back fur wrapping round the edge.
      const outer = target.part === 'outer' || target.part === 'rim'
      let next = design
      if (change.color !== undefined) next = { ...next, colors: { ...next.colors, [outer ? 'earOuter' : 'innerEar']: change.color } }
      if (change.pile !== undefined) {
        next = { ...next, earFur: { ...next.earFur, [outer ? 'back' : 'inner']: change.pile === null ? null : pile(change.pile) } }
      }
      return next
    }
    case 'hair': {
      const h = HAIR_LIMITS.pile
      let hair = design.hair
      if (change.reset) hair = { ...hair, color: null }
      if (change.color !== undefined) hair = { ...hair, color: change.color }
      if (change.pile != null) hair = { ...hair, pile: Math.min(h.max, Math.max(h.min, change.pile)) }
      return hair === design.hair ? design : { ...design, hair }
    }
    case 'hairLock': {
      const found = pickedLock(design, target.id)
      if (!found) return design
      const { hair, lock } = found
      const L = LOCK_LIMITS
      let next = lock
      if (change.reset) next = { ...next, color: null }
      if (change.color !== undefined) next = { ...next, color: change.color }
      if (change.pile !== undefined) next = { ...next, pile: change.pile === null ? null : Math.min(L.pile.max, Math.max(L.pile.min, Math.round(change.pile))) }
      if (change.length !== undefined) next = { ...next, length: Math.min(L.length.max, Math.max(L.length.min, Math.round(change.length))) }
      if (change.build !== undefined) next = { ...next, build: change.build }
      if (next === lock) return design
      // a new shape makes the locks the person's own; a colour or pile keeps the preset's name
      const preset = next.length !== lock.length || next.build !== lock.build ? 'custom' : hair.preset
      return { ...design, hair: { ...hair, preset, locks: hair.locks.map((l) => (l.id === lock.id ? next : l)) } }
    }
    case 'cheekFluff': {
      const h = CHEEK_FLUFF_LIMITS.pile
      let cf = design.cheekFluff
      if (change.reset) cf = { ...cf, color: null }
      if (change.color !== undefined) cf = { ...cf, color: change.color }
      if (change.pile != null) cf = { ...cf, pile: Math.min(h.max, Math.max(h.min, change.pile)) }
      return cf === design.cheekFluff ? design : { ...design, cheekFluff: cf }
    }
    case 'skirt': {
      let skirt = design.skirt
      if (change.reset) skirt = { ...skirt, color: null }
      if (change.color !== undefined) skirt = { ...skirt, color: change.color }
      return skirt === design.skirt ? design : { ...design, skirt }
    }
    case 'throat':
      return change.color !== undefined ? { ...design, skirt: { ...design.skirt, throat: change.color } } : design
  }
}

const withFills = (design: Design, fills: FurFill[]): Design =>
  fills === design.furLayout.fills ? design : { ...design, furLayout: { ...design.furLayout, fills } }

/** The fills after a change to one piece: its own fill is changed, created or removed. */
function pieceFills(fills: FurFill[], own: FurFill | null, r: Region, u: number, v: number, change: PickChange, pile: (p: number) => number): FurFill[] {
  if (change.reset) return own ? fills.filter((f) => f.id !== own.id) : fills
  const twin = twinPoint(r, u, v)
  const poly = r.geom.find((p) => pointInPoly(u, v, p)) ?? r.geom[0]
  let f: FurFill = own ?? { id: newSeamId('f'), u, v, color: null, mirror: !!twin, pile: null }
  if (change.color !== undefined) f = { ...f, color: change.color }
  if (change.pile !== undefined) f = { ...f, pile: change.pile === null ? null : pile(change.pile) }
  if (change.mirror !== undefined && twin) {
    f = { ...f, mirror: change.mirror }
    // Turning both sides off keeps the fill on the piece that was clicked.
    if (!change.mirror && !pointInPoly(f.u, f.v, poly)) f = { ...f, u: -f.u }
  }
  if (f.color === null && f.pile === null) return own ? fills.filter((x) => x.id !== own.id) : fills
  return own ? fills.map((x) => (x.id === own.id ? f : x)) : [...fills, f]
}
