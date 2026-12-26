import { baseDef, type BaseDef } from '../model/bases'
import { useStore } from '../state/store'

/** The head base of the design being edited (its sliders and their ranges). */
export function useBaseDef(): BaseDef {
  return baseDef(useStore((s) => s.design.base))
}
