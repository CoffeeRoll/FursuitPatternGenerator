import { useArrange, startArrange, stopArrange } from '../state/arrange'
import { storedCheck, useStore } from '../state/store'
import { checkLimits } from '../pattern/buildPattern'
import { Group } from './Controls'

const pct = (x: number) => `${Math.round(x * 100)}%`

/**
 * Seams › Foam seams (and Check, on the foam): Arrange seams for less curve, which moves the foam seams so the
 * curve is shared out between the pieces, while it runs (how flat so far, Stop and keep, Cancel) and before.
 */
export function ArrangeFoam({ compact = false }: { compact?: boolean }) {
  const { running, progress } = useArrange()
  const check = useStore((s) => storedCheck(s, 'foam'))
  const lim = checkLimits('foam')
  const worst = check.result?.layer === 'foam' ? Math.max(0, ...check.result.pieces.map((p) => p.stretch)) : null
  const curved = worst !== null && worst > lim.snug
  if (compact && !curved && !running) return null
  return (
    <Group title="Less curve">
      {running ? (
        <>
          <p className="muted small" role="status">
            {progress
              ? `Moving the seams… the most curved piece: ${pct(progress.startWorst)} → ${pct(progress.worst)} (${progress.tries} layouts tried).`
              : 'Moving the seams… measuring the pieces.'}
          </p>
          <div className="arrange-bar" aria-hidden="true">
            <i style={{ width: `${Math.min(100, ((progress?.tries ?? 0) / 320) * 100)}%` }} />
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
            Moves the foam seams so the curve is shared out between the pieces and each lies flatter, keeping the same pieces.
            {worst !== null && ` The most curved piece now needs ${pct(worst)}${curved ? ` (over ${pct(lim.snug)} is snug)` : ''}.`} It takes
            up to a minute; Undo puts the seams back.
          </p>
          <button type="button" className="btn wide" onClick={startArrange}>
            Arrange seams for less curve
          </button>
        </>
      )}
    </Group>
  )
}
