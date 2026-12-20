import { earParamsFor, type Design } from '../model/design'
import { earWrap, innerTipSplits } from '../model/earWrap'
import { designHead } from '../model/designHead'
import { HAIR_STYLES, locksOf } from '../model/hair'
import { CHEEK_FLUFF_STYLES } from '../model/cheekFluff'
import { skirtPanels } from '../model/neckSkirt'
import { describePick, type PickTarget } from '../model/picking'
import { earTipFor, earTipZone } from '../render/featureGeometry'
import { groupQuantity, lockCutList, patternLockShapes, stiffenerOutline, type LockGroup } from './lockPieces'

/** A part sewn on as its own pieces, as the Seams tab's card names it. */
export interface PartPieces {
  /** The pattern pieces it becomes, as the Pattern page names them (without "(left)", "(right)" or a count). */
  names: string[]
  /** The pattern may cut it further when it is too curved to lie flat (the hair puff and cheek fluff). */
  mayCut: boolean
  /** How many of each piece are cut, parallel to `names` (hair locks: "Hair lock B ×4"). */
  counts?: number[]
  /** Said after the piece names (which lock this is). */
  note?: string
}

/** The pieces one size of hair lock is cut as, named as the Pattern page names them, with how many of each. */
function lockGroupPieces(g: LockGroup): { name: string; count: number }[] {
  const name = `Hair lock ${g.letter}`
  if (g.build !== 'stuffed') return [{ name, count: groupQuantity(g) }]
  const out = [
    { name: `${name} · half`, count: groupQuantity(g) },
    { name: `${name} · base`, count: g.members.length },
  ]
  if (stiffenerOutline(g)) out.push({ name: `${name} · stiffener`, count: g.members.length })
  return out
}

/** The pattern's lock sizes for a design (the same solve and grouping as `buildPattern`), kept per design object
 *  so a card re-drawn for the same design does not solve the locks again. */
const lockGroupCache = new WeakMap<Design, LockGroup[]>()
/** The pattern's label of a hair lock (its own, not its mirror image's), or null when it is not cut. */
export function lockLabel(design: Design, id: string): string | null {
  if (design.hair.kind !== 'locks') return null
  const found = lockGroups(design).flatMap((g) => g.members.filter((m) => m.shape.id === id))
  return (found.find((m) => !m.shape.mirrored) ?? found[0])?.label ?? null
}

function lockGroups(design: Design): LockGroup[] {
  let groups = lockGroupCache.get(design)
  if (!groups) {
    const hair = locksOf(design.hair)
    groups = hair ? lockCutList(hair, patternLockShapes(designHead(design), design, hair), design.colors.base) : []
    lockGroupCache.set(design, groups)
  }
  return groups
}

const listed = (pieces: { name: string; count: number }[], note?: string): PartPieces => ({
  names: pieces.map((p) => p.name),
  counts: pieces.map((p) => p.count),
  mayCut: false,
  ...(note ? { note } : {}),
})

/** The piece names of a card as a sentence part: "Hair lock A ×6, Hair lock B · half ×4". */
export function pieceList(pieces: PartPieces): string {
  return pieces.names.map((n, i) => (pieces.counts?.[i] != null ? `${n} ×${pieces.counts[i]}` : n)).join(', ')
}

/**
 * Which pattern pieces a part of the 3D view becomes: an ear zone, the hair puff, the cheek fluff, the fur
 * neck or its throat panel. Follows `buildPattern`'s own choices (the ear's wrap band, tip marking and fluff
 * tuft, the hair and cheek fluff styles, the neck's panels); a test checks it against the pattern on every
 * preset. Null for anything else (a head piece is its own piece, named by the Check list).
 */
export function partPieces(design: Design, target: PickTarget): PartPieces | null {
  switch (target.kind) {
    case 'ear': {
      const tip = earTipFor(design, target.side)
      const zone = earTipZone(tip)
      const hasTip = !!tip && zone.start < 0.98
      const wrap = earWrap(earParamsFor(design, target.side))
      const t = tip?.name ?? ''
      const names = (() => {
        switch (target.part) {
          case 'outer':
            return ['Ear back']
          // The band on the front's edge is the front piece, cut from the back fur; the inner ear lies on it.
          case 'rim':
            return ['Ear front']
          case 'inner':
            return ['Inner ear']
          case 'fluff':
            return ['Ear fluff']
          case 'tip': {
            if (!hasTip) return []
            const innerTip = zone.inner && (!wrap.wrapped || innerTipSplits(wrap, zone.start))
            return [`Ear back · ${t}`, ...(wrap.wrapped ? [`Ear front · ${t}`] : []), ...(innerTip ? [`Inner ear · ${t}`] : [])]
          }
        }
      })()
      return { names, mayCut: false }
    }
    case 'hair': {
      const hair = design.hair
      // with locks, this is the base patch under the roots (without one, the hair as a whole)
      if (hair.kind === 'locks') return hair.base.enabled ? { names: ['Hair base'], mayCut: true } : listed(lockGroups(design).flatMap(lockGroupPieces))
      const st = HAIR_STYLES.find((s) => s.id === hair.style) ?? HAIR_STYLES[0]
      return { names: [`Hair (${st.name})`], mayCut: true }
    }
    case 'hairLock': {
      if (design.hair.kind !== 'locks') return null
      // the lock and its mirror image (same id); a twin an ear shortens may be cut at another size
      const found = lockGroups(design).flatMap((g) => g.members.filter((m) => m.shape.id === target.id).map((m) => ({ g, m })))
      if (!found.length) return { names: [], mayCut: false, note: 'This lock is not cut: its layer is hidden or the hair is off.' }
      const own = found.find((f) => !f.m.shape.mirrored) ?? found[0]
      const twin = found.find((f) => f !== own)
      const groups = [...new Set(found.map((f) => f.g))]
      const n = own.g.members.length
      const note =
        `This lock is ${own.m.label}${twin ? ` (its mirror image ${twin.m.label})` : ''}; ` +
        (n > 1 ? `the pieces of size ${own.g.letter} are for all ${n} locks of that size.` : `the pieces of size ${own.g.letter} are for this lock only.`)
      return listed(groups.flatMap(lockGroupPieces), note)
    }
    case 'cheekFluff': {
      const st = CHEEK_FLUFF_STYLES.find((s) => s.id === design.cheekFluff.style) ?? CHEEK_FLUFF_STYLES[0]
      return { names: [`Cheek fluff (${st.name})`], mayCut: true }
    }
    case 'skirt':
    case 'throat': {
      const throat = target.kind === 'throat'
      const names = skirtPanels(design.skirt)
        .filter((p) => p.throat === throat)
        .map((p) => p.name)
      return { names: [...new Set(names)], mayCut: false }
    }
    default:
      return null
  }
}

/** How a part looks in the fur colours, for its card: the colour and pile Paint gives it. The hair and the
 *  cheek fluff (and each hair lock) are drawn see-through in the Seams view (so the head's seams under them stay visible), which
 *  blends their colour with the head's there; the card shows the colour itself. */
export interface PartLook {
  color: string
  /** Pile in mm, or null for a part without a pile setting. */
  pile: number | null
  seeThrough: boolean
}

export function partLook(design: Design, target: PickTarget): PartLook | null {
  const info = describePick(design, null, target)
  if (!info) return null
  return { color: info.color, pile: info.pile?.value ?? null, seeThrough: target.kind === 'hair' || target.kind === 'hairLock' || target.kind === 'cheekFluff' }
}
