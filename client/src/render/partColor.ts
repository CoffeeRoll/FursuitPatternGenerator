/** The colour of a part's own surface in the 3D view, drawn under its fur. */

/** Under Realistic strands a part is drawn dark, so the gaps between strands read as depth (as before the hair locks). */
export const UNDER_STRANDS = 0.4
/** Under shell fur (Fluffy). */
export const UNDER_SHELLS = 0.55
/** A hair lock's core under its own Realistic strands: lighter, so the lock's colour carries. Hair locks only. */
export const LOCK_CORE = 0.55

/** `hex` (#rrggbb) with each channel times `k`, as a CSS rgb() colour. */
export function shadeRgb(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

/**
 * The material colour of a part: darker under strands (by `strandShade`, default UNDER_STRANDS) or under shell fur,
 * white under a texture map, else its own colour.
 */
export function partColor(
  color: string | undefined,
  o: { strands?: boolean; furry?: boolean; map?: boolean; strandShade?: number },
): string | undefined {
  if (o.strands) return shadeRgb(color ?? '#888888', o.strandShade ?? UNDER_STRANDS)
  if (o.furry) return shadeRgb(color ?? '#888888', UNDER_SHELLS)
  return o.map ? '#ffffff' : color
}
