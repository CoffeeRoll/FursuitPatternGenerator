import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BUILD, buildDate, loadLicences, type OpenSourcePackage } from '../about'

/** A web address without its scheme and trailing slash, to show as a link's text. */
const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/**
 * The About box's contents: the app's name and version, and the open-source packages it is built with, each opening
 * to its licence. `packages` is null while the list loads.
 */
export function AboutContent({ packages, onClose }: { packages: OpenSourcePackage[] | null; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus(), [])
  const built = [BUILD.commit, buildDate()].filter(Boolean).join(' · ')
  return (
    <div className="about-box" role="dialog" aria-modal="true" aria-labelledby="about-title">
      <header className="about-head">
        <h2 id="about-title">
          <span className="logo" aria-hidden>
            ◆
          </span>{' '}
          Fursuit Designer
        </h2>
        <button type="button" ref={close} className="btn ghost icon-only" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </header>
      <p className="about-version">
        Version {BUILD.version}
        {built && <span className="muted small"> {built}</span>}
      </p>
      <p className="muted small">
        © <a href="https://coffeeroll.cafe/" target="_blank" rel="noopener noreferrer">CoffeeRoll</a>
      </p>
      <h3>Open source</h3>
      {packages === null ? (
        <p className="muted" aria-busy="true">
          …
        </p>
      ) : (
        <ul className="about-packages">
          {packages.map((p) => (
            <li key={`${p.name}@${p.version}`}>
              <details>
                <summary>
                  <span className="about-name">{p.name}</span>
                  <span className="muted small">{p.version}</span>
                  <span className="about-license">{p.license}</span>
                </summary>
                <a href={p.url} target="_blank" rel="noopener noreferrer">
                  {shortUrl(p.url)}
                </a>
                <pre>{p.text}</pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The About box, over the whole app: Esc, ✕ or a click outside it closes it. */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  const [packages, setPackages] = useState<OpenSourcePackage[] | null>(null)
  // where the box was opened from, to go back to (taken before the box takes the focus)
  const [from] = useState(() => document.activeElement as HTMLElement | null)
  // the latest onClose, so a new one each render does not restart the effect below
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    let live = true
    loadLicences().then((list) => live && setPackages(list))
    // the app behind stays still: no focus, clicks or keys reach it (Esc closes only the box)
    const app = document.getElementById('root')
    app?.setAttribute('inert', '')
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      live = false
      window.removeEventListener('keydown', onKey, true)
      app?.removeAttribute('inert')
      if (from?.isConnected) from.focus()
    }
  }, [from])
  return createPortal(
    <div
      className="about-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <AboutContent packages={packages} onClose={onClose} />
    </div>,
    document.body,
  )
}

/** A button that opens the About box. */
export function AboutButton({ className = 'btn ghost' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        About
      </button>
      {open && <AboutDialog onClose={() => setOpen(false)} />}
    </>
  )
}
