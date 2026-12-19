import { earParamsFor, earsDiffer, type Design } from './design'
import { earWrap, type EarWrap } from './earWrap'

const mm = (x: number) => `${Math.round(x)} mm`
const widths = (w: EarWrap) => `${mm(w.base)} at the base and ${mm(w.tip)} near the tip`

/**
 * The note under the wrap sliders when the band is narrower than asked on an ear (so it keeps an
 * inner ear), naming the ear it applies to when the ears differ; null when every ear gets the
 * widths asked for.
 */
export function earWrapNote(design: Pick<Design, 'params' | 'earRight'>): string | null {
  const left = earWrap(earParamsFor(design, 'left'))
  if (!earsDiffer(design)) return left.narrowed ? `On these ears the back fur wraps ${widths(left)}, so there is still an inner ear.` : null
  const right = earWrap(earParamsFor(design, 'right'))
  if (left.narrowed && right.narrowed) {
    return widths(left) === widths(right)
      ? `On both ears the back fur wraps ${widths(left)}, so there is still an inner ear.`
      : `The back fur wraps ${widths(left)} on the left ear and ${widths(right)} on the right ear, so each still has an inner ear.`
  }
  const [side, w] = left.narrowed ? ['left', left] : ['right', right]
  return w.narrowed ? `On the ${side} ear the back fur wraps ${widths(w)}, so there is still an inner ear.` : null
}
