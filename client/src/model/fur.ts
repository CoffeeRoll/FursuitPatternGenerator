import type { Design, FurFill, Marking } from './design'
import type { Vec3 } from '../geometry/vec'
import { pointInPoly, type HeadRegions } from './regions'

/**
 * Shared fur definitions: the pattern uses the flow for nap arrows, the 3D
 * preview renders the pile, and the fit check allows for it.
 */

/** Wanted fur flow on the head: back from the nose and slightly down. */
export const HEAD_FUR_FLOW: Vec3 = [0, -0.35, -1]

/** Pile multipliers where fursuit makers trim the fur (when trimming is on). */
export const TRIM = { muzzle: 0.55, eyeRim: 0.22, lip: 0.1 }

/** Pile length (mm) of a fur region: its fill's or marking's pile, or the base pile. */
export function regionPile(design: Design, region: { marking?: Marking; fill?: FurFill }): number {
  return region.fill?.pile ?? region.marking?.pile ?? design.fur.pile
}

/** Longest pile anywhere on the design (mm). */
export function maxPile(design: Design): number {
  let m = design.fur.pile
  for (const mk of design.markings) if (mk.enabled && mk.pile !== null) m = Math.max(m, mk.pile)
  for (const f of design.furLayout.fills) if (f.pile !== null) m = Math.max(m, f.pile)
  return m
}

/** Untrimmed pile (mm) at a point in head parameter space. */
export function pileAt(design: Design, regions: HeadRegions, u: number, v: number): number {
  // later regions (markings) win, as in painting
  for (let i = regions.fur.length - 1; i >= 0; i--) {
    const r = regions.fur[i]
    if (r.geom.some((poly) => pointInPoly(u, v, poly))) return regionPile(design, r)
  }
  return design.fur.pile
}

/** How far combed fur stands off the base, as a fraction of its pile length. */
export const FUR_LOFT = 0.6

/** Pile (mm) at a point after trimming: shorter on the muzzle, none on the nose. */
export function trimmedPileAt(design: Design, regions: HeadRegions, u: number, v: number): number {
  if (regions.nose.some((poly) => pointInPoly(u, v, poly))) return 0
  const pile = pileAt(design, regions, u, v)
  if (!design.fur.trim) return pile
  const muzzle = regions.panels.some(
    (p) => (p.id === 'muzzleTop' || p.id === 'muzzleSide' || p.id === 'jaw') && pointInPoly(u, v, p.poly),
  )
  return muzzle ? pile * TRIM.muzzle : pile
}

/** Text for the pattern and cut list, e.g. "22 mm (7/8\") pile". */
export function pileText(mm: number): string {
  const eighths = Math.round((mm / 25.4) * 8)
  const whole = Math.floor(eighths / 8)
  const rest = eighths % 8
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const frac = rest ? `${rest / g(rest, 8)}/${8 / g(rest, 8)}` : ''
  const inch = whole && frac ? `${whole} ${frac}` : whole ? `${whole}` : frac || '0'
  return `${Math.round(mm)} mm (${inch}") pile`
}
