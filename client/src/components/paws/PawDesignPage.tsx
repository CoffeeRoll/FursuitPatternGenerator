import { useState } from 'react'
import { isPhoneMode, useLayoutMode } from '../../hooks/useLayoutMode'
import { useStore } from '../../state/store'
import { PawEditor } from './PawEditor'
import { PawViewport } from './PawViewport'
import { usePawUi, type PawCamera } from './pawUi'
import './paws.css'

const CAMERAS: { id: PawCamera; label: string; title: string }[] = [
  { id: 'three', label: '¾', title: 'Three-quarter view' },
  { id: 'back', label: 'Back', title: 'The back of the paw' },
  { id: 'palm', label: 'Palm', title: 'The palm: pads and beans' },
  { id: 'side', label: 'Side', title: 'From the thumb side' },
]

/** The handpaws' design page: the panel on the left, the 3D paw on the right. */
export function PawDesignPage() {
  const setPage = useStore((s) => s.setPage)
  const camera = usePawUi((s) => s.camera.view)
  const setCamera = usePawUi((s) => s.setCamera)
  const furry = usePawUi((s) => s.furry)
  const setFurry = usePawUi((s) => s.setFurry)
  const pair = usePawUi((s) => s.pair)
  const setPair = usePawUi((s) => s.setPair)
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
          <div className="seg" role="group" aria-label="Show">
            {!phone && <span className="seg-label">Show</span>}
            <button type="button" className={furry ? 'active' : ''} aria-pressed={furry} title="Show the fur" onClick={() => setFurry(!furry)}>
              Fur
            </button>
            <button type="button" className={pair ? 'active' : ''} aria-pressed={pair} title="Show both paws" onClick={() => setPair(!pair)}>
              Pair
            </button>
          </div>
          <div className="seg" role="group" aria-label="Camera">
            {CAMERAS.map((c) => (
              <button key={c.id} type="button" title={c.title} className={camera === c.id ? 'active' : ''} onClick={() => setCamera(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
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
