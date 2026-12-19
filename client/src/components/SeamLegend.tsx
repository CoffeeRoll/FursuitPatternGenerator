import { useMemo, type ReactNode } from 'react'
import { useStore } from '../state/store'
import { CHECK_TINT, SEAM_COLORS, seamKeyRows, stretchTintShown, type SeamKeyRow } from '../state/seamActions'
import { furCheckKey } from '../hooks/useFurCheck'
import { colourSeamsOf } from '../model/colourSeams'
import type { HeadRegions } from '../model/regions'

function LineChip({ dashed }: { dashed?: boolean }) {
  const edge = SEAM_COLORS.colourEdge
  return (
    <svg className="legend-line" width="24" height="10" aria-hidden="true">
      <line x1="1" y1="5" x2="23" y2="5" stroke={edge} strokeWidth="6" strokeDasharray={dashed ? '6 3' : undefined} />
      <line x1="1" y1="5" x2="23" y2="5" stroke={SEAM_COLORS.colour} strokeWidth="2.4" strokeDasharray={dashed ? '6 3' : undefined} />
    </svg>
  )
}

function PlainChip({ color, dashed, thin }: { color: string; dashed?: boolean; thin?: boolean }) {
  return (
    <svg className="legend-line" width="24" height="10" aria-hidden="true">
      <line x1="1" y1="5" x2="23" y2="5" stroke={color} strokeWidth={thin ? 2 : 3} strokeDasharray={dashed ? '4 3' : undefined} />
    </svg>
  )
}

/** Each row of the line key: its swatch, drawn as the 3D view draws that kind of line, and its words. */
const ROWS: Record<SeamKeyRow, { chip: ReactNode; text: string }> = {
  seam: { chip: <PlainChip color={SEAM_COLORS.builtin} />, text: 'Seam' },
  drawn: { chip: <PlainChip color={SEAM_COLORS.custom} />, text: 'Seam you drew' },
  fixed: { chip: <PlainChip color={SEAM_COLORS.fixed} />, text: 'Lip line, centre seam' },
  colour: { chip: <LineChip />, text: 'Colour edge, also sewn' },
  cut: { chip: <LineChip dashed />, text: 'Pattern splits it here (too curved)' },
  hidden: { chip: <PlainChip color={SEAM_COLORS.hidden} dashed thin />, text: 'Hidden seam, not sewn' },
  open: { chip: <PlainChip color={SEAM_COLORS.dangling} />, text: 'Loose end: divides nothing' },
}

/**
 * The Seams tab's key on the 3D view: the layer it shows (the fur pattern), each kind of line on the
 * head, and what the stretch tint means whenever it shows.
 */
export function SeamLegend({ regions }: { regions: HeadRegions | null }) {
  const tint = useStore(stretchTintShown)
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const check = useStore((s) => s.furCheck)
  const key = useMemo(() => furCheckKey(design, settings), [design, settings])
  const cuts = check.key === key && !!check.result?.cuts.length
  const rows = useMemo(
    () =>
      seamKeyRows({
        seams: regions?.furSeams.seams ?? [],
        dangling: regions?.danglingSeams.length ?? 0,
        centre: !!regions && colourSeamsOf(regions).some((c) => c.kind === 'centre'),
        cuts,
      }),
    [regions, cuts],
  )
  return (
    <div className="seam-legend" role="note">
      <div className="seam-legend-title">Fur pattern: seams and colours</div>
      <div className="seam-legend-row">
        {rows.map((r) => (
          <span key={r}>
            {ROWS[r].chip}
            {ROWS[r].text}
          </span>
        ))}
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
