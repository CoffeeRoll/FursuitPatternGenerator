import { earParamsFor, type Design } from '../model/design'
import { earWrap, innerTipSplits } from '../model/earWrap'
import { HAIR_STYLES } from '../model/hair'
import { CHEEK_FLUFF_STYLES } from '../model/cheekFluff'
import { skirtPanels } from '../model/neckSkirt'
import { describePick, type PickTarget } from '../model/picking'
import { earTipFor, earTipZone } from '../render/featureGeometry'

/** The Seams tab's card for hair locks until they are in the pattern. */
export const LOCKS_NOT_YET = 'Hair locks: the pieces come in the next stage.'

/** A part sewn on as its own pieces, as the Seams tab's card names it. */
export interface PartPieces {
  /** The pattern pieces it becomes, as the Pattern page names them (without "(left)", "(right)" or a count). */
  names: string[]
  /** The pattern may cut it further when it is too curved to lie flat (the hair puff and cheek fluff). */
  mayCut: boolean
  /** Said instead of the piece names when the part has none in the pattern yet (hair locks). */
  note?: string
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
      // with locks, this is the base patch under the roots
      if (hair.kind === 'locks') return { names: [], mayCut: false, note: LOCKS_NOT_YET }
      const st = HAIR_STYLES.find((s) => s.id === hair.style) ?? HAIR_STYLES[0]
      return { names: [`Hair (${st.name})`], mayCut: true }
    }
    case 'hairLock':
      return design.hair.kind === 'locks' ? { names: [], mayCut: false, note: LOCKS_NOT_YET } : null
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
