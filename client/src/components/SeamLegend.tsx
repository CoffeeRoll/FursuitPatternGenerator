import { useEffect, useMemo, useRef, type ReactNode, useState } from 'react'
import { isPhoneMode, useLayoutMode } from '../hooks/useLayoutMode'
import { storedCheck, useStore } from '../state/store'
import { checkLimits } from '../pattern/buildPattern'
import { activeSeamLayer, CHECK_TINT, FAINT_SEAM_COLORS, FOAM_SEAM_COLORS, otherLayerShown, SEAM_COLORS, seamKeyRows, stretchTintShown, type SeamKeyRow } from '../state/seamActions'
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

function PlainChip({ color, dashed, dotted, thin }: { color: string; dashed?: boolean; dotted?: boolean; thin?: boolean }) {
  return (
    <svg className="legend-line" width="24" height="10" aria-hidden="true">
      <line x1="1" y1="5" x2="23" y2="5" stroke={color} strokeWidth={thin ? 2 : 3} strokeDasharray={dotted ? '2 3' : dashed ? '4 3' : undefined} />
    </svg>
  )
}

/** A dart's swatch: a V, as the 3D view draws a dart. */
function VChip({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg className="legend-line" width="24" height="10" aria-hidden="true">
      <path d="M3 1 L12 9 L21 1" fill="none" stroke={color} strokeWidth="2.4" strokeDasharray={dashed ? '4 3' : undefined} />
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
  guide: { chip: <PlainChip color={SEAM_COLORS.guide} dotted thin />, text: 'Centre line: seams can end on it' },
  dart: { chip: <VChip color={FOAM_SEAM_COLORS.builtin} />, text: 'Dart, glued closed' },
  dartBad: { chip: <VChip color={SEAM_COLORS.dangling} dashed />, text: 'Dart not cut (see its card)' },
  other: { chip: <PlainChip color={FAINT_SEAM_COLORS.foam} thin />, text: 'Foam seams, faint (edit them in Foam seams)' },
}

/** How many of the foam's darts are cut, and how many are not. */
function dartCounts(regions: HeadRegions | null): { cut: number; bad: number } {
  const cuts = regions?.dartCuts ?? []
  const bad = new Set(cuts.filter((c) => c.problem).map((c) => c.id))
  const all = new Set(cuts.map((c) => c.id))
  return { cut: all.size - bad.size, bad: bad.size }
}

/** The foam layer's rows: brown lines where pieces of foam are glued edge to edge. */
const FOAM_ROWS: Record<SeamKeyRow, { chip: ReactNode; text: string }> = {
  ...ROWS,
  seam: { chip: <PlainChip color={FOAM_SEAM_COLORS.builtin} />, text: 'Foam seam, glued' },
  drawn: { chip: <PlainChip color={FOAM_SEAM_COLORS.custom} />, text: 'Foam seam you drew' },
  fixed: { chip: <PlainChip color={FOAM_SEAM_COLORS.fixed} />, text: 'Jaw cut (moving jaw)' },
  hidden: { chip: <PlainChip color={FOAM_SEAM_COLORS.hidden} dashed thin />, text: 'Hidden seam, not cut' },
  other: { chip: <PlainChip color={FAINT_SEAM_COLORS.fur} thin />, text: 'Fur seams, faint (edit them in Fur seams)' },
}

/**
 * The Seams tab's key on the 3D view: the layer it shows (the fur pattern, or the foam base in Foam
 * seams), each kind of line on the head, and what the stretch tint means whenever it shows.
 */
export function SeamLegend({ regions }: { regions: HeadRegions | null }) {
  const tint = useStore(stretchTintShown)
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const layer = useStore(activeSeamLayer)
  const check = useStore((s) => storedCheck(s, layer))
  const other = useStore(otherLayerShown) !== null
  // the dotted centre lines: while drawing a seam, or while a seam's handles are out (as the 3D view draws them)
  const ed = useStore((s) => s.seamEditor)
  const foam = layer === 'foam'
  const key = useMemo(() => furCheckKey(design, settings, layer), [design, settings, layer])
  const cuts = check.key === key && !!check.result?.cuts.length
  // the red dots on pieces that are too curved (drawn with the tint, from the check of the layer shown)
  const worst = check.result?.layer === layer && check.result.pieces.some((p) => p.status === 'stretch')
  const lim = checkLimits(layer)
  const pc = (x: number) => Math.round(x * 100)
  const seamsNow = (foam ? regions?.foamSeams : regions?.furSeams) ?? null
  const guide = ed.tool === 'draw' || (ed.tool === 'select' && !!ed.selected && !!seamsNow?.byId.get(ed.selected) && !seamsNow.byId.get(ed.selected)!.hidden)
  const rows = useMemo(
    () =>
      seamKeyRows({
        guide,
        seams: (foam ? regions?.foamSeams.seams : regions?.furSeams.seams) ?? [],
        dangling: (foam ? regions?.foamDangling.length : regions?.danglingSeams.length) ?? 0,
        centre: !foam && !!regions && colourSeamsOf(regions).some((c) => c.kind === 'centre'),
        cuts,
        layer,
        darts: foam ? dartCounts(regions) : undefined,
        other,
      }),
    [regions, cuts, foam, layer, other, guide],
  )
  const text = foam ? FOAM_ROWS : ROWS
  // Phones: the key folds into a button at the view's top right, so it does not cover the small view.
  const phone = isPhoneMode(useLayoutMode())
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // The open key on a phone closes on a tap anywhere outside it, as the menus do.
  const shown = phone && open
  useEffect(() => {
    if (!shown) return
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [shown])
  if (phone && !open)
    return (
      <button type="button" className="cvb-btn legend-key" aria-expanded={false} onClick={() => setOpen(true)}>
        Key
      </button>
    )
  return (
    <div ref={box} className={foam ? 'seam-legend foam' : 'seam-legend'} role="note">
      {phone && (
        <button type="button" className="sheet-close legend-close" aria-label="Hide the key" onClick={() => setOpen(false)}>
          ✕
        </button>
      )}
      <div className="seam-legend-title">{foam ? 'Foam base: seams and darts' : 'Fur pattern: seams and colours'}</div>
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
            Snug {pc(lim.snug)}–{pc(lim.limit)}%
          </span>
          <span>
            <i className="legend-tint" style={{ background: CHECK_TINT.stretch }} />
            Too curved, over {pc(lim.limit)}%
          </span>
          <span>
            <i className="legend-tint" style={{ background: CHECK_TINT.narrow }} />
            Too narrow, under {lim.narrow} mm
          </span>
          {worst && (
            <span>
              <i className="legend-dot" />
              Worst spot: add {foam ? 'a dart or a seam' : 'a seam'} here
            </span>
          )}
        </div>
      )}
    </div>
  )
}
