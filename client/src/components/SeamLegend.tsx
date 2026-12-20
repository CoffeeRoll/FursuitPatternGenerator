import { useMemo, type ReactNode } from 'react'
import { useStore } from '../state/store'
import { activeSeamLayer, CHECK_TINT, FOAM_SEAM_COLORS, SEAM_COLORS, seamKeyRows, stretchTintShown, type SeamKeyRow } from '../state/seamActions'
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

/** The foam layer's rows: brown lines where pieces of foam are glued edge to edge. */
const FOAM_ROWS: Record<SeamKeyRow, { chip: ReactNode; text: string }> = {
  ...ROWS,
  seam: { chip: <PlainChip color={FOAM_SEAM_COLORS.builtin} />, text: 'Foam seam, glued' },
  drawn: { chip: <PlainChip color={FOAM_SEAM_COLORS.custom} />, text: 'Foam seam you drew' },
  fixed: { chip: <PlainChip color={FOAM_SEAM_COLORS.fixed} />, text: 'Jaw cut (moving jaw)' },
  hidden: { chip: <PlainChip color={FOAM_SEAM_COLORS.hidden} dashed thin />, text: 'Hidden seam, not cut' },
}

/**
 * The Seams tab's key on the 3D view: the layer it shows (the fur pattern, or the foam base in Foam
 * seams), each kind of line on the head, and what the stretch tint means whenever it shows.
 */
export function SeamLegend({ regions }: { regions: HeadRegions | null }) {
  const tint = useStore(stretchTintShown)
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const check = useStore((s) => s.furCheck)
  const layer = useStore(activeSeamLayer)
  const foam = layer === 'foam'
  const key = useMemo(() => furCheckKey(design, settings, layer), [design, settings, layer])
  const cuts = !foam && check.key === key && !!check.result?.cuts.length
  const rows = useMemo(
    () =>
      seamKeyRows({
        seams: (foam ? regions?.foamSeams.seams : regions?.furSeams.seams) ?? [],
        dangling: (foam ? regions?.foamDangling.length : regions?.danglingSeams.length) ?? 0,
        centre: !foam && !!regions && colourSeamsOf(regions).some((c) => c.kind === 'centre'),
        cuts,
        layer,
      }),
    [regions, cuts, foam, layer],
  )
  const text = foam ? FOAM_ROWS : ROWS
  return (
    <div className={foam ? 'seam-legend foam' : 'seam-legend'} role="note">
      <div className="seam-legend-title">{foam ? 'Foam base: seams' : 'Fur pattern: seams and colours'}</div>
      <div className="seam-legend-row">
        {rows.map((r) => (
          <span key={r}>
            {text[r].chip}
            {text[r].text}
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
