import { useState } from 'react'
import { TIGHT, type FitReport } from '../model/fit'
import type { AlignMode } from '../model/vision'
import { useStore } from '../state/store'
import { Choice, Group, Toggle } from './Controls'
import { ALIGN_MODES, SCALE_ROOM, mmText, scaleLabel, useLineUpEyes, useScaleToFit, visionHeadline } from './fitActions'

function roomHeadline(fit: FitReport): string {
  if (fit.status === 'ok') return `Fits, with ${mmText(fit.minClearance)} of room.`
  if (fit.status === 'tight') return `Tight: less than ${TIGHT} mm of room somewhere.`
  return 'Too small: the foam would press into the wearer’s head.'
}

/**
 * Start › Presets: how the chosen preset fits the wearer (room inside and the view out), with Scale to fit and Line up
 * the eyes right there, so a head can be tried on before designing on it.
 */
export function FitTheWearer({ fit }: { fit: FitReport | null }) {
  const scale = useScaleToFit()
  const lineUp = useLineUpEyes()
  const [mode, setMode] = useState<AlignMode | 'wearer'>('headroom')
  const showWearer = useStore((s) => s.view.showWearer)
  const setView = useStore((s) => s.setView)
  const setCategory = useStore((s) => s.setCategory)
  const head = useStore((s) => s.design.params.wearerCircumference)
  const eyes = useStore((s) => s.design.params.wearerEyeSpacing)
  const v = fit?.vision
  const { settled, label } = scaleLabel(fit?.minClearance, v?.offset.y, SCALE_ROOM)
  return (
    <Group title="Fit the wearer">
      {!fit ? (
        <p className="muted">Calculating…</p>
      ) : (
        <div className="fit fit-wearer">
          <dl>
            <dt>Your head</dt>
            <dd>
              {mmText(head)} around · eyes {mmText(eyes)} apart{' '}
              <button type="button" className="link" onClick={() => setCategory('fit', 'wearer')}>
                change
              </button>
            </dd>
          </dl>
          <div className={`fit-status ${fit.status}`}>{roomHeadline(fit)}</div>
          <button
            type="button"
            className={`btn scale-fit${fit.status !== 'ok' ? ' primary' : ''}`}
            disabled={scale.busy || settled}
            onClick={() => scale.run(SCALE_ROOM)}
          >
            {scale.busy ? 'Sizing…' : label}
          </button>
          {v && (
            <>
              <div className={`fit-status ${v.status === 'clear' ? 'ok' : v.status === 'one' ? 'tight' : 'collision'}`}>{visionHeadline(v)}</div>
              <Choice label="Line up by moving" value={mode} options={ALIGN_MODES} onChange={setMode} />
              <button
                type="button"
                className={`btn scale-fit${v.status !== 'clear' ? ' primary' : ''}`}
                disabled={lineUp.busy}
                onClick={() => lineUp.run(mode, v)}
              >
                {lineUp.busy ? 'Lining up…' : 'Line up the eyes'}
              </button>
            </>
          )}
          <Toggle label="Show the wearer and sight lines" checked={showWearer} onChange={(on) => setView({ showWearer: on })} />
        </div>
      )}
    </Group>
  )
}
