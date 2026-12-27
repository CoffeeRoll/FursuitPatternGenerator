import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { doubleTapView, panView, pinchView, WHOLE_SHEET, type Pt, type ZoomView } from '../sheetZoom'
import { isDoubleTap, TOUCH_SLOP, type Tap } from '../viewTools'
import { savedFileLabel, useSavedFile } from '../state/savedFile'

/**
 * A pattern sheet full screen, on phones and tablets: pinch to zoom, drag to move it, double-tap to zoom in or back
 * out. Gestures inside it never scroll or zoom the page.
 */
export function SheetViewer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<ZoomView>(WHOLE_SHEET)
  // fingers down: where each is now, and how far the gesture has gone (a tap moves less than the slop)
  const fingers = useRef(new Map<number, Pt>())
  const travel = useRef(0)
  const lastTap = useRef<Tap | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const at = (e: ReactPointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { p: { x: e.clientX - r.left, y: e.clientY - r.top }, w: r.width, h: r.height }
  }
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    if (fingers.current.size === 0) travel.current = 0
    else travel.current = Infinity // a second finger: a pinch, never a tap
    fingers.current.set(e.pointerId, at(e).p)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const prev = fingers.current.get(e.pointerId)
    if (!prev) return
    const { p, w, h } = at(e)
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId)
    if (others.length === 0) {
      travel.current += Math.hypot(p.x - prev.x, p.y - prev.y)
      setView((v) => panView(v, p.x - prev.x, p.y - prev.y, w, h))
    } else {
      const other = others[0][1]
      setView((v) => pinchView(v, prev, other, p, other, w, h))
    }
    fingers.current.set(e.pointerId, p)
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size > 0) return
    if (e.type !== 'pointerup' || travel.current > TOUCH_SLOP) return
    const { p, w, h } = at(e)
    const tap = { t: e.timeStamp, x: p.x, y: p.y }
    if (isDoubleTap(lastTap.current, tap)) {
      setView((v) => doubleTapView(v, p.x, p.y, w, h))
      lastTap.current = null
    } else lastTap.current = tap
  }

  return createPortal(
    <div className="sheet-viewer" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet-viewer-bar">
        <span className="sheet-viewer-title">{title}</span>
        {view.s > 1.01 && (
          <button type="button" className="btn" onClick={() => setView(WHOLE_SHEET)}>
            Whole sheet
          </button>
        )}
        <button type="button" className="btn primary" onClick={onClose}>
          Close
        </button>
      </div>
      <div ref={box} className="sheet-viewer-box" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onLostPointerCapture={onUp}>
        <div className="sheet-viewer-content" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}>
          {children}
        </div>
      </div>
      <p className="sheet-viewer-help">Pinch to zoom, drag to move, double-tap to zoom in or out.</p>
    </div>,
    document.body,
  )
}

/** On a touch screen, the file just made as a link to tap, in case the download did not start by itself. */
export function SavedFileLink({ kinds }: { kinds: string[] }) {
  const file = useSavedFile((s) => s.file)
  if (!file || !kinds.some((k) => file.name.toLowerCase().endsWith(`.${k}`))) return null
  return (
    <p className="saved-file">
      <a className="btn wide saved-file-link" href={file.url} download={file.name}>
        {savedFileLabel(file.name)}
      </a>
      <small className="muted">If the download did not start, tap here. The link lasts a minute.</small>
    </p>
  )
}
