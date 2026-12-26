import type { ViewTool } from './state/store'
import type { SeamLayer } from './model/regions'

/** The longest hint the phone view's bottom line shows (it is one line, cut with an ellipsis past the view's width). */
export const TOUCH_HINT_MAX = 60

/**
 * The one-line hint at the bottom of the 3D view on phones: what a finger does with the current tool, on the layer
 * the seam tools change (the fur seams or the foam base's seams). The longer help sits in the Tool menu.
 * `shell`: Seams › Foam seams on a printed base, where there is nothing to edit.
 */
export function touchHint(tool: ViewTool, layer: SeamLayer, shell = false): string {
  if (shell) return 'Printed base: no seams here; drag to turn the head'
  const foam = layer === 'foam'
  switch (tool) {
    case 'paint':
      return 'Tap a piece to fill it with the colour above'
    case 'draw':
      return foam ? 'Foam: tap to add seam points; end on a seam' : 'Tap to add seam points; end on the start or a seam'
    case 'move':
      return foam ? 'Foam: drag a handle to move it; tap a seam' : 'Drag a handle to move it; tap a seam to select it'
    case 'dart':
      return 'Tap a foam seam, then where the dart’s tip goes'
    default:
      return foam ? 'Foam base: pick Tool › Move seam, Draw seam or Add dart' : 'Drag to turn the head; tap a part to edit it'
  }
}
