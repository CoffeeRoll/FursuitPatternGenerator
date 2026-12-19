/**
 * Ear styles: a range of ear shapes, from small nubs to large fluffy ears,
 * to pick from as a starting point. A style sets the ear's shape (height,
 * width, pointiness, cup) and its fur; it leaves where the ears sit alone.
 */
import { earParamsFor, type Design, type EarFur, type EarSide } from './design'
import { PARAM_DEF_MAP, defaultParams, type HeadParams } from './params'
import { EarModel } from './earModel'

export type EarShape = Pick<HeadParams, 'earHeight' | 'earWidth' | 'earPointiness' | 'earCup'>

export interface EarStyle {
  id: string
  name: string
  /** Who has ears like these. */
  hint: string
  shape: EarShape
  /** Ear pile; null = the head's pile. */
  fur: EarFur
}

const plain: EarFur = { back: null, inner: null }

/** Smallest to largest, the fluffy ones last. */
export const EAR_STYLES: EarStyle[] = [
  {
    id: 'nub',
    name: 'Nubs',
    hint: 'Tiny rounded ears: otters, seals, mustelids',
    shape: { earHeight: 48, earWidth: 58, earPointiness: 0.1, earCup: 0.45 },
    fur: plain,
  },
  {
    id: 'round',
    name: 'Round',
    hint: 'Small round ears: bears, ferrets, hamsters',
    shape: { earHeight: 72, earWidth: 86, earPointiness: 0.05, earCup: 0.6 },
    fur: plain,
  },
  {
    id: 'soft',
    name: 'Soft point',
    hint: 'Rounded points: raccoons, red pandas, skunks',
    shape: { earHeight: 92, earWidth: 92, earPointiness: 0.35, earCup: 0.6 },
    fur: plain,
  },
  {
    id: 'feline',
    name: 'Feline',
    hint: 'Wide-based triangles: cats, big cats',
    shape: { earHeight: 108, earWidth: 104, earPointiness: 0.78, earCup: 0.55 },
    fur: plain,
  },
  {
    id: 'canine',
    name: 'Canine',
    hint: 'Upright pointed ears: dogs, wolves, huskies',
    shape: { earHeight: 125, earWidth: 90, earPointiness: 0.85, earCup: 0.6 },
    fur: plain,
  },
  {
    id: 'tall',
    name: 'Tall & sharp',
    hint: 'Tall narrow points: foxes, jackals, deer',
    shape: { earHeight: 160, earWidth: 98, earPointiness: 0.9, earCup: 0.6 },
    fur: plain,
  },
  {
    id: 'bat',
    name: 'Big & wide',
    hint: 'Large wide ears: fennecs, corgis, bat-eared foxes',
    shape: { earHeight: 195, earWidth: 150, earPointiness: 0.72, earCup: 0.7 },
    fur: plain,
  },
  {
    id: 'long',
    name: 'Long',
    hint: 'Long upright ears: rabbits, hares',
    shape: { earHeight: 235, earWidth: 80, earPointiness: 0.15, earCup: 0.65 },
    fur: plain,
  },
  {
    id: 'fluffyRound',
    name: 'Fluffy round',
    hint: 'Big round ears with long fur and a long inner ear pile: koalas, toony bears',
    shape: { earHeight: 115, earWidth: 140, earPointiness: 0.05, earCup: 0.5 },
    fur: { back: 40, inner: 55 },
  },
  {
    id: 'fluffy',
    name: 'Big fluffy',
    hint: 'Large pointed ears with long fur and a long inner ear pile: maned and fluffy canines, lynxes',
    shape: { earHeight: 175, earWidth: 132, earPointiness: 0.62, earCup: 0.6 },
    fur: { back: 45, inner: 65 },
  },
]

/**
 * Outline values a style resets to plain (no lean, straight edges). A notch is kept: it is a
 * mark on the character's ear, not part of its style.
 */
export const EAR_STYLE_RESETS = ['earTipLean', 'earInnerCurve', 'earOuterCurve', 'earInnerPeak', 'earOuterPeak'] as const

function styleValues(style: EarStyle): Partial<HeadParams> {
  const out: Partial<HeadParams> = { ...style.shape }
  for (const k of EAR_STYLE_RESETS) out[k] = PARAM_DEF_MAP[k].default
  return out
}

/**
 * The design with a style's ear shape and fur (placement unchanged). With `side` 'right' and ears
 * of their own, only the right ear's shape changes; 'left' changes the left ear (and the right
 * one too while it mirrors the left).
 */
export function applyEarStyle(design: Design, style: EarStyle, side: EarSide = 'left'): Design {
  const values = styleValues(style)
  const earFur = { ...style.fur }
  if (side === 'right' && design.earRight) return { ...design, earRight: { ...design.earRight, ...values }, earFur }
  return { ...design, params: { ...design.params, ...values }, earFur }
}

/** The style an ear matches, if any. */
export function activeEarStyle(design: Design, side: EarSide = 'left'): EarStyle | null {
  const p = earParamsFor(design, side)
  return (
    EAR_STYLES.find(
      (s) =>
        Math.abs(p.earHeight - s.shape.earHeight) < 0.5 &&
        Math.abs(p.earWidth - s.shape.earWidth) < 0.5 &&
        Math.abs(p.earPointiness - s.shape.earPointiness) < 0.005 &&
        Math.abs(p.earCup - s.shape.earCup) < 0.005 &&
        EAR_STYLE_RESETS.every((k) => Math.abs(p[k] - PARAM_DEF_MAP[k].default) < 0.005) &&
        design.earFur.back === s.fur.back &&
        design.earFur.inner === s.fur.inner,
    ) ?? null
  )
}

/** Flat outline of an ear (mm, base at y = 0, tip up, +x the outer edge), closed, for drawing. */
export function earOutline(shape: Partial<HeadParams>, n = 32): [number, number][] {
  return new EarModel({ ...defaultParams(), ...shape }).outline(n)
}
