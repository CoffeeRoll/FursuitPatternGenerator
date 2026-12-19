import { useMemo } from 'react'
import { useStore } from '../state/store'
import { CHECK_TINT, SEAM_COLORS, stretchTintShown } from '../state/seamActions'
import { furCheckKey } from '../hooks/useFurCheck'

function LineChip({ dashed }: { dashed?: boolean }) {
  const edge = SEAM_COLORS.colourEdge
  return (
    <svg className="legend-line" width="24" height="10" aria-hidden="true">
      <line x1="1" y1="5" x2="23" y2="5" stroke={edge} strokeWidth="6" strokeDasharray={dashed ? '6 3' : undefined} />
      <line x1="1" y1="5" x2="23" y2="5" stroke={SEAM_COLORS.colour} strokeWidth="2.4" strokeDasharray={dashed ? '6 3' : undefined} />
    </svg>
  )
}

/**
 * The Seams tab's key on the 3D view: the layer it shows (the fur pattern), what each kind of line
 * is, and what the stretch tint means whenever it shows.
 */
export function SeamLegend() {
  const tint = useStore(stretchTintShown)
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const check = useStore((s) => s.furCheck)
  const key = useMemo(() => furCheckKey(design, settings), [design, settings])
  const cuts = check.key === key && !!check.result?.cuts.length
  return (
    <div className="seam-legend" role="note">
      <div className="seam-legend-title">Fur pattern: seams and colours</div>
      <div className="seam-legend-row">
        <span>
          <svg className="legend-line" width="24" height="10" aria-hidden="true">
            <line x1="1" y1="5" x2="23" y2="5" stroke={SEAM_COLORS.builtin} strokeWidth="3" />
          </svg>
          Seam
        </span>
        <span>
          <LineChip />
          Colour edge, also sewn
        </span>
        {cuts && (
          <span>
            <LineChip dashed />
            Pattern splits it here (too curved)
          </span>
        )}
      </div>
      {tint && (
        <div className="seam-legend-row">
          <span>
            <i className="legend-tint" style={{ background: CHECK_TINT.snug }} />
            Snug
          </span>
          <span>
            <i className="legend-tint" style={{ background: CHECK_TINT.stretch }} />
            Too curved
          </span>
          <span>
            <i className="legend-tint" style={{ background: CHECK_TINT.narrow }} />
            Too narrow
          </span>
        </div>
      )}
    </div>
  )
}
