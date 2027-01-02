import { useState } from 'react'
import { PARAM_DEF_MAP } from '../model/params'
import { baseDef } from '../model/bases'
import { findEyeAlignment, findScaleToFit } from '../pattern/runPattern'
import { EYE_TARGET, eyesLinedUp, scaleSizes } from '../model/scaleToFit'
import { wearerOffsetForEyes, type AlignMode, type VisionReport } from '../model/vision'
import { useStore } from '../state/store'

/**
 * Fitting the head to the wearer: Scale to fit and Line up the eyes, shared by Fit › Scale to fit, Eyes › Vision and
 * Start › Presets (where a preset can be fitted before designing on it).
 */

export const mmText = (mm: number) => `${Math.round(mm)} mm`

/** The room the wearer is given by Scale to fit unless they choose another (Fit › Scale to fit). */
export const SCALE_ROOM = 10

export function visionHeadline(v: VisionReport): string {
  if (v.status === 'clear') return 'The wearer sees straight ahead through both eye openings.'
  if (v.status === 'one') return `Only the wearer’s ${v.lines.L.clear ? 'left' : 'right'} eye sees straight ahead.`
  return 'The wearer can’t see straight ahead through the eye openings.'
}

export const ALIGN_MODES: { value: AlignMode | 'wearer'; label: string; title: string }[] = [
  {
    value: 'headroom',
    label: 'Head room',
    title: 'Make the head taller above the face so the wearer sits higher; the face keeps its shape and proportions',
  },
  { value: 'face', label: 'Face', title: 'Move the eyes, muzzle and cheeks together, so the face keeps its look' },
  { value: 'eyes', label: 'Eyes only', title: 'Move only the eye openings' },
  { value: 'wearer', label: 'Wearer', title: 'Move the wearer up or down inside the head instead (with padding)' },
]

/**
 * Grow or shrink the whole head evenly until it fits the wearer: `target` mm of room, and the eye openings in front of
 * their eyes (one undo step, a toast says what).
 */
export function useScaleToFit() {
  const [busy, setBusy] = useState(false)
  const checkpoint = useStore((s) => s.checkpoint)
  const editDesign = useStore((s) => s.editDesign)
  const showToast = useStore((s) => s.showToast)
  const run = async (target: number) => {
    const before = useStore.getState().design
    setBusy(true)
    try {
      const r = await findScaleToFit(before, target)
      if (useStore.getState().design.params !== before.params) {
        showToast('The head changed while sizing it. Try again.')
        return
      }
      const pct = Math.round((r.scale - 1) * 1000) / 10
      const eyesOff = eyesLinedUp(r.eyes) ? '' : `The eye openings are ${mmText(Math.abs(r.eyes))} ${r.eyes > 0 ? 'above' : 'below'} the wearer’s eyes: Line up the eyes to move them.`
      if (Math.abs(pct) < 0.5) {
        showToast(eyesOff || `Already the right size: ${mmText(r.clearance)} of room.`)
        return
      }
      checkpoint()
      // The right ear's own sizes (when it has them) scale with the head.
      editDesign((d) => ({ ...d, params: r.params, earRight: d.earRight && scaleSizes(d.earRight, r.scale, d.base) }))
      const parts = [`${pct > 0 ? 'Enlarged' : 'Shrunk'} the head by ${Math.abs(pct)}%: ${mmText(r.clearance)} of room now.`]
      if (!r.reached) parts.push(`${mmText(target)} is not reachable by scaling.`)
      if (eyesOff) parts.push(eyesOff)
      if (r.limited.length) parts.push(`At their slider limit: ${r.limited.map((k) => (baseDef(useStore.getState().design.base).paramDefMap[k] ?? PARAM_DEF_MAP[k]).label.toLowerCase()).join(', ')}.`)
      showToast(parts.join(' '))
    } catch (e) {
      showToast(`Could not size the head: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

/**
 * The label of the Scale to fit button for this much room and the eye openings this far above the wearer's eyes, and
 * whether there is anything to do.
 */
export function scaleLabel(room: number | undefined, eyes: number | undefined, target: number): { label: string; settled: boolean } {
  const settled = room !== undefined && room >= target && (eyes === undefined || eyesLinedUp(eyes))
  // Short of room, or openings above the wearer's eyes: a bigger head.
  const grow = (room !== undefined && room < target) || (eyes !== undefined && eyes > EYE_TARGET)
  return { settled, label: settled ? 'Fits' : grow ? 'Enlarge to fit' : 'Shrink to fit' }
}

/** Line the eye openings up with the wearer's eyes in one of the ways (one undo step, a toast says what). */
export function useLineUpEyes() {
  const [busy, setBusy] = useState(false)
  const checkpoint = useStore((s) => s.checkpoint)
  const setParams = useStore((s) => s.setParams)
  const updateMarking = useStore((s) => s.updateMarking)
  const showToast = useStore((s) => s.showToast)
  const run = async (mode: AlignMode | 'wearer', v: VisionReport | undefined) => {
    if (!v) return
    const before = useStore.getState().design
    if (mode === 'wearer') {
      const r = wearerOffsetForEyes(before.params, v)
      const dy = r.wearerOffsetY - before.params.wearerOffsetY
      if (Math.abs(dy) < 1) {
        showToast('The wearer’s eyes are already level with the eye openings.')
        return
      }
      checkpoint()
      setParams({ wearerOffsetY: r.wearerOffsetY })
      const parts = [`Moved the wearer ${dy > 0 ? 'up' : 'down'} ${mmText(Math.abs(dy))}.`]
      if (r.limited) parts.push('That is as far as the wearer offset goes.')
      parts.push(dy > 0 ? 'Check the fit: there may not be room above their head.' : 'Pad the top of the head to hold them there.')
      showToast(parts.join(' '))
      return
    }
    setBusy(true)
    try {
      const r = await findEyeAlignment(before, mode)
      if (useStore.getState().design.params !== before.params) {
        showToast('The head changed while lining up the eyes. Try again.')
        return
      }
      if (r.moved === 0 && r.spacing === 0 && r.taller === 0 && r.resized === 0) {
        showToast(
          r.reached
            ? 'The eye openings are already lined up.'
            : r.folds
              ? 'Lining up the eyes would crease the head. Try moving the wearer instead.'
              : r.crowded
                ? 'The eyes can’t be lined up without pulling the openings onto the muzzle or into each other. Try moving the wearer instead.'
                : 'Could not find a better place for the eye openings.',
        )
        return
      }
      checkpoint()
      const p = r.params
      setParams({
        eyeHeight: p.eyeHeight,
        eyeSpacing: p.eyeSpacing,
        eyeSize: p.eyeSize,
        muzzleVertical: p.muzzleVertical,
        cheekHeight: p.cheekHeight,
        headHeight: p.headHeight,
      })
      for (const b of r.blaze) updateMarking(b.id, { size: b.size })
      const what = r.mode === 'face' ? 'face' : 'eyes'
      const parts: string[] = []
      if (r.mode === 'headroom') {
        if (r.taller) parts.push(`Made the head ${mmText(r.taller)} taller above the face, so the wearer sits ${mmText(r.taller)} higher`)
      } else if (r.moved) parts.push(`Moved the ${what} ${r.moved < 0 ? 'down' : 'up'} ${mmText(Math.abs(r.moved))}`)
      if (r.spacing) parts.push(`${parts.length ? 'and set' : 'Set'} the eyes ${mmText(Math.abs(r.spacing))} ${r.spacing < 0 ? 'closer together' : 'further apart'}`)
      if (r.resized) parts.push(`${parts.length ? 'and made them' : 'Made the eyes'} ${mmText(Math.abs(r.resized))} ${r.resized < 0 ? 'smaller' : 'larger'}`)
      // Another way than the one asked for: say why first.
      let msg = `${r.mode !== mode ? `${mode === 'headroom' ? 'More head room' : 'Moving the whole face'} would not work. ` : ''}${parts.join(' ')}.`
      if (r.blaze.length) {
        const was = before.markings.find((m) => m.id === r.blaze[0].id)?.size ?? r.blaze[0].size
        msg += ` The blaze ${r.blaze[0].size < was ? 'narrowed' : 'widened'} to keep its place between the eyes.`
      }
      msg += r.reached ? ' The wearer sees straight ahead now.' : ' The wearer still can’t see straight ahead; try larger eyes or moving the wearer.'
      if (r.limited) msg += ' A slider limit held it back.'
      showToast(msg)
    } catch (e) {
      showToast(`Could not line up the eyes: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}
