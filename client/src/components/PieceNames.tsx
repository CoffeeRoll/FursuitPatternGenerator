import { useEffect, useMemo, useRef, useState } from 'react'
import type { HeadRegions } from '../model/regions'
import { newSeamId, pieceName, PIECE_NAME_MAX } from '../model/design'
import { pointInPoly } from '../model/paramPath'
import { furPieceRows, withPieceName, type FurPieceRow } from '../model/pieceNames'
import { useStore } from '../state/store'
import { pieceSelection, selectedPiecePoint } from '../state/seamActions'
import { Group } from './Controls'
import { useSeamDraft } from '../state/seamDraft'

/** Where a piece is cut: both sides, one side, or across the centre. */
function sideText(row: FurPieceRow): string {
  if (row.pair) return '×2'
  return row.side === 'C' ? 'centre' : row.side === 'L' ? 'left' : 'right'
}

/** The rows of the Pieces list, as the fur regions divide the head now. */
function usePieceRows(regions: HeadRegions | null): FurPieceRow[] {
  return useMemo(() => (regions ? furPieceRows(regions.fur) : []), [regions])
}

/** The row of the piece at a point (or, for a pair, at its mirror image). */
function rowAt(rows: readonly FurPieceRow[], at: [number, number] | null): FurPieceRow | null {
  if (!at) return null
  return (
    rows.find((r) => pointInPoly(at[0], at[1], r.poly)) ?? rows.find((r) => r.pair && pointInPoly(-at[0], at[1], r.poly)) ?? null
  )
}

/** Names a piece: its own name, or (empty, or its name from the seams) back to the name the seams give it. */
function useNamePiece() {
  const setFurFills = useStore((s) => s.setFurFills)
  return (row: FurPieceRow, raw: string) => {
    const name = pieceName(raw)
    if (row.named ? name === row.name : !name || name === row.name) return
    const fills = useStore.getState().design.furLayout.fills
    setFurFills(withPieceName(fills, row.poly, row.at, name, row.pair, () => newSeamId('f')))
  }
}

/** A piece's name as a text box: the change is kept on Enter or when it loses focus, Esc puts it back. */
function NameField({ row, onName, label, focusFrom = 0 }: { row: FurPieceRow; onName: (raw: string) => void; label: string; focusFrom?: number }) {
  // A patch just closed: the box takes the typing (also once the new piece's outline comes in, a moment later).
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focusFrom || Date.now() - focusFrom > 3000) return
    box.current?.focus()
    box.current?.select()
  }, [focusFrom, row.key])
  const [text, setText] = useState(row.name)
  // a new name from elsewhere (an undo, the seams moving) replaces what the box shows
  const [shown, setShown] = useState(row.name)
  if (shown !== row.name) {
    setShown(row.name)
    setText(row.name)
  }
  return (
    <input
      className={row.named ? 'marking-name piece-name named' : 'marking-name piece-name'}
      value={text}
      maxLength={PIECE_NAME_MAX}
      aria-label={label}
      placeholder="Name this piece"
      ref={box}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onName(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        else if (e.key === 'Escape') {
          setText(row.name)
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}

/**
 * Seams › Fur seams › Pieces: every fur piece, front to back, with its colour and its name, which can be changed
 * here (it goes on the pattern and in the sewing guide). A row selects its piece on the head.
 */
export function PiecesGroup({ regions }: { regions: HeadRegions | null }) {
  const rows = usePieceRows(regions)
  const selected = useStore((s) => s.seamEditor.selected)
  const setEditor = useStore((s) => s.setSeamEditor)
  const nameOf = useNamePiece()
  const sel = rowAt(rows, selectedPiecePoint(selected))
  if (!rows.length) return null
  return (
    <Group title={`Pieces (${rows.reduce((a, r) => a + (r.pair ? 2 : 1), 0)})`}>
      <p className="muted small">
        Each fur piece and its name on the pattern. Click a name to change it; clear it to go back to the name the seams give it.
      </p>
      <ul className="seam-edit-list piece-list">
        {rows.map((r) => (
          <li key={r.key} className={r === sel ? 'active' : ''}>
            <button
              type="button"
              className="swatch sm piece-swatch"
              style={{ background: r.color }}
              title="Show it on the head"
              aria-label={`Show ${r.name} on the head`}
              onClick={() => setEditor({ selected: pieceSelection(r.at) })}
            />
            <span className="piece-name-cell" onFocus={() => setEditor({ selected: pieceSelection(r.at) })}>
              <NameField row={r} label={`Name of ${r.name}`} onName={(raw) => nameOf(r, raw)} />
            </span>
            <span className="muted small piece-side" title={r.pair ? 'Cut twice: left and right' : undefined}>
              {sideText(r)}
            </span>
          </li>
        ))}
      </ul>
    </Group>
  )
}

/** The card of a fur piece selected on the head or in the Pieces list: its name, and how it is cut. */
export function PieceCard({ regions }: { regions: HeadRegions | null }) {
  const rows = usePieceRows(regions)
  const selected = useStore((s) => s.seamEditor.selected)
  const nameOf = useNamePiece()
  // a patch just closed: the name box takes the typing
  const nameNew = useSeamDraft((s) => s.nameNew)
  const row = rowAt(rows, selectedPiecePoint(selected))
  if (!row) return null
  return (
    <Group title="Selected piece">
      <label className="piece-card-name">
        <span className="muted small">Name on the pattern</span>
        <NameField key={row.key} row={row} focusFrom={nameNew} label="Name of the selected piece" onName={(raw) => nameOf(row, raw)} />
      </label>
      <p className="small part-look">
        <span className="swatch" style={{ background: row.color }} aria-label="Its colour" />
        <span className="muted">
          {row.pair ? 'Cut twice, as mirror images (left and right).' : row.side === 'C' ? 'One piece across the centre.' : `One piece, on the ${row.side === 'L' ? 'left' : 'right'} only.`}
          {row.named ? '' : ' Its name comes from the parts of the head it covers.'} Colour it with Paint.
        </span>
      </p>
    </Group>
  )
}
