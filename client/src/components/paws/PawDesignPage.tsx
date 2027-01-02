import { useState } from 'react'
import { isPhoneMode, useLayoutMode } from '../../hooks/useLayoutMode'
import { useStore } from '../../state/store'
import { RenderHairline, RenderPanel } from '../RenderPanel'
import { PawEditor } from './PawEditor'
import { PawViewport } from './PawViewport'
import { usePawUi, type PawCamera, type PawLook } from './pawUi'
import { hasEscapes } from '../../handpaws/escapes'
import { isBackPaw } from '../../handpaws/design'
import { Icon } from '../Icons'
import './paws.css'

const CAMERAS: { id: PawCamera; label: string; title: string }[] = [
  { id: 'three', label: '¾', title: 'Three-quarter view' },
  { id: 'back', label: 'Back', title: 'The back of the paw' },
  { id: 'palm', label: 'Palm', title: 'The palm: pads and beans' },
  { id: 'side', label: 'Side', title: 'From the thumb side' },
]

const LOOKS: { id: PawLook; label: string; title: string }[] = [
  { id: 'colours', label: 'Colours', title: 'Flat colours: the fastest view' },
  { id: 'fluffy', label: 'Fluffy', title: 'A quick fur pile preview' },
  { id: 'realistic', label: 'Realistic', title: 'Individual hair strands, refined while the view is still (slow)' },
]

/** The handpaws' design page: the panel on the left, the 3D paw on the right. */
export function PawDesignPage() {
  const setPage = useStore((s) => s.setPage)
  const camera = usePawUi((s) => s.camera.view)
  const setCamera = usePawUi((s) => s.setCamera)
  const look = usePawUi((s) => s.look)
  const showHand = usePawUi((s) => s.showHand)
  const setLook = usePawUi((s) => s.setLook)
  const pair = usePawUi((s) => s.pair)
  const setPair = usePawUi((s) => s.setPair)
  const ruler = useStore((s) => s.view.ruler)
  const setView = useStore((s) => s.setView)
  const open = usePawUi((s) => s.open)
  const setOpen = usePawUi((s) => s.setOpen)
  const bend = usePawUi((s) => s.bend)
  const setBend = usePawUi((s) => s.setBend)
  const back = useStore((s) => isBackPaw(s.handpaws))
  // the switch opens the finger escapes; a paw on the back of the hand has a bend slider instead
  const switchLabel = 'Finger escapes open'
  const hasSwitch = useStore((s) => hasEscapes(s.handpaws)) && !back
  const mode = useLayoutMode()
  const phone = isPhoneMode(mode)
  const [full, setFull] = useState(false)
  const viewFull = full && mode !== 'desktop'
  return (
    <div className={viewFull ? 'design-page paw-page view-full' : 'design-page paw-page'}>
      <PawEditor />
      <main className="viewport">
        <PawViewport />
        <div className="view-toolbar paw-toolbar">
          {phone ? (
            // phones: a dropdown keeps the tool bar to one row
            <div className="seg seg-select">
              <select aria-label="Fur" value={look} onChange={(e) => setLook(e.target.value as PawLook)}>
                {LOOKS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="seg" role="group" aria-label="Fur">
              <span className="seg-label">Fur</span>
              {LOOKS.map((l) => (
                <button key={l.id} type="button" className={look === l.id ? 'active' : ''} aria-pressed={look === l.id} title={l.title} onClick={() => setLook(l.id)}>
                  {l.label}
                </button>
              ))}
            </div>
          )}
          <div className="seg" role="group" aria-label="Show">
            <button type="button" className={pair ? 'active' : ''} aria-pressed={pair} title="Show both paws" onClick={() => setPair(!pair)}>
              Pair
            </button>
            <button type="button" className={ruler ? 'active' : ''} aria-pressed={ruler} title="Show the size in mm" onClick={() => setView({ ruler: !ruler })}>
              Ruler
            </button>
            {hasSwitch && !phone && (
              <button type="button" className={open ? 'seg-icon active' : 'seg-icon'} aria-pressed={open} aria-label={switchLabel} title={switchLabel} onClick={() => setOpen(!open)}>
                <Icon name="grip" size={16} />
              </button>
            )}
          </div>
          <div className="seg" role="group" aria-label="Camera">
            {CAMERAS.map((c) => (
              <button key={c.id} type="button" title={c.title} className={camera === c.id ? 'active' : ''} onClick={() => setCamera(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        {hasSwitch && phone && (
          // phones: out of the tool bar, which then stays on one row
          <button type="button" className="cvb-btn paw-open-fab" aria-pressed={open} aria-label={switchLabel} onClick={() => setOpen(!open)}>
            <Icon name="grip" size={20} />
          </button>
        )}
        {back && !phone && (
          // phones: the Grip panel's slider, under the view
          <label className="jaw-control paw-bend" title="Preview only: how far the fingers bend">
            <span>Bend</span>
            <input type="range" min={0} max={100} step={1} value={Math.round(bend * 100)} onChange={(e) => setBend(Number(e.target.value) / 100)} />
            <span className="jaw-value">{Math.round(bend * 100)}%</span>
          </label>
        )}
        {!phone && look === 'realistic' && (!showHand || back) && <RenderPanel />}
        {phone && look === 'realistic' && (!showHand || back) && <RenderHairline />}
        {mode === 'tablet' && (
          <button type="button" className="cvb-btn cvb-full" aria-pressed={viewFull} aria-label={viewFull ? 'Back to the panel' : 'Full screen view'} onClick={() => setFull(!full)}>
            {viewFull ? '⤡' : '⤢'}
          </button>
        )}
        {!phone && (
          <button type="button" className="btn primary next-btn" onClick={() => setPage('pattern')}>
            Make pattern →
          </button>
        )}
      </main>
    </div>
  )
}
