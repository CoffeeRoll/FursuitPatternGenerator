import { useState } from 'react'
import { useArrange, startArrange, stopArrange } from '../state/arrange'
import { storedCheck, useStore } from '../state/store'
import { checkLimits } from '../pattern/buildPattern'
import { foamLayoutEdited } from '../model/design'
import { Group, Toggle } from './Controls'

const pct = (x: number) => `${Math.round(x * 100)}%`

/**
 * Seams › Foam seams (and Check, on the foam pieces, when one is curved): Auto seams, which lays out the foam seams
 * for the least curve and adds darts where pieces are still too curved, while it runs (how flat so far, Stop and
 * keep, Cancel) and before (its two options).
 */
export function ArrangeFoam({ compact = false }: { compact?: boolean }) {
  const { running, progress } = useArrange()
  const check = useStore((s) => storedCheck(s, 'foam'))
  const edited = useStore((s) => foamLayoutEdited(s.design.foamLayout))
  const [darts, setDarts] = useState(true)
  const [keepMine, setKeepMine] = useState(false)
  const lim = checkLimits('foam')
  const worst = check.result?.layer === 'foam' ? Math.max(0, ...check.result.pieces.map((p) => p.stretch)) : null
  const curved = worst !== null && worst > lim.snug
  if (compact && !curved && !running) return null
  const from = edited && keepMine ? 'mine' : 'standard'
  const run = () => {
    if (from === 'standard' && edited && !window.confirm('Auto seams replaces your foam seams and darts with its own. Undo brings them back.')) return
    startArrange({ from, darts })
  }
  const status = !progress
    ? 'Measuring the foam pieces…'
    : progress.phase === 'darts'
      ? `Adding darts… the most curved piece: ${pct(progress.startWorst)} → ${pct(progress.worst)}${progress.darts ? ` (${progress.darts} dart${progress.darts === 1 ? '' : 's'} so far)` : ''}.`
      : `Placing the seams… the most curved piece: ${pct(progress.startWorst)} → ${pct(progress.worst)} (${progress.tries} layouts tried).`
  const bar = !progress ? 2 : progress.phase === 'seams' ? Math.min(75, (progress.tries / 260) * 75) : 90
  return (
    <Group title="Auto seams">
      {running ? (
        <>
          <p className="muted small" role="status">
            {status}
          </p>
          <div className="arrange-bar" aria-hidden="true">
            <i style={{ width: `${bar}%` }} />
          </div>
          <div className="btn-row">
            <button type="button" className="btn primary" disabled={!progress?.improved} onClick={() => stopArrange(true)}>
              Stop and keep
            </button>
            <button type="button" className="btn" onClick={() => stopArrange(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted small">
            Lays out the foam seams for you: it moves them so the curve is shared out between the pieces
            {darts ? ', then adds darts where a piece is still too curved to lie flat' : ''}.
            {worst !== null && ` The most curved piece now needs ${pct(worst)}${curved ? ` (over ${pct(lim.snug)} is snug)` : ''}.`} It takes
            up to a minute and a half; Undo puts the seams back.
          </p>
          {!compact && (
            <>
              <Toggle label="Add darts where needed" checked={darts} onChange={setDarts} />
              {edited && <Toggle label="Keep my seams, only move them" checked={keepMine} onChange={setKeepMine} />}
            </>
          )}
          <button type="button" className="btn wide" onClick={run}>
            Auto seams
          </button>
        </>
      )}
    </Group>
  )
}
