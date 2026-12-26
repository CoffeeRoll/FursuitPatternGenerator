import { useState } from 'react'
import { useStore, type RealisticQuality } from '../state/store'
import { QUALITY } from './RealisticFur'

/**
 * Controls and progress for the realistic fur render, shown over the viewport. `compact` (phones): one line with the
 * progress in the view's bottom dock, opened with a tap to show the quality and Save image.
 */
export function RenderPanel({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const render = useStore((s) => s.render)
  const name = useStore((s) => s.design.name)
  const pct = render.target ? Math.round((render.samples / render.target) * 100) : 0
  const status =
    render.phase === 'building'
      ? 'Growing strands…'
      : render.phase === 'moving'
        ? 'Preview — hold still to refine'
        : render.phase === 'editing'
          ? 'Preview — refines when you stop editing'
          : render.phase === 'refining'
            ? `Refining ${render.samples} / ${render.target}`
            : render.phase === 'done'
              ? 'Done'
              : ''
  const save = () => {
    const canvas = document.querySelector<HTMLCanvasElement>('.viewport canvas')
    if (!canvas) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `${(name || 'head').replace(/[^a-z0-9]+/gi, '-')}-fur.png`
    a.click()
  }
  const shown = render.phase === 'done' ? 100 : pct
  if (compact && !open)
    return (
      <button type="button" className="render-line" aria-expanded={false} onClick={() => setOpen(true)}>
        <strong>Realistic</strong>
        <span className="render-line-text">{status || 'Ready'}</span>
        <span className="render-line-bar">
          <span style={{ width: `${shown}%` }} />
        </span>
      </button>
    )
  return (
    <div className={compact ? 'render-panel compact' : 'render-panel'}>
      <div className="render-head">
        <strong>Realistic fur</strong>
        {compact && (
          <button type="button" className="sheet-close" aria-label="Fold the render panel" aria-expanded={true} onClick={() => setOpen(false)}>
            ✕
          </button>
        )}
        <select
          value={view.realisticQuality}
          onChange={(e) => setView({ realisticQuality: e.target.value as RealisticQuality })}
          title="More strands and more refining passes look better but take longer"
        >
          {(Object.keys(QUALITY) as RealisticQuality[]).map((q) => (
            <option key={q} value={q}>
              {QUALITY[q].label} ({Math.round(QUALITY[q].strands / 1000)}k)
            </option>
          ))}
        </select>
      </div>
      <div className="render-bar">
        <div style={{ width: `${shown}%` }} />
      </div>
      <div className="render-status">
        <span>{status}</span>
        {render.strands > 0 && <span className="muted">{render.strands.toLocaleString()} strands</span>}
      </div>
      <button type="button" className="btn wide" disabled={render.phase !== 'done' && render.samples < 4} onClick={save}>
        Save image
      </button>
    </div>
  )
}
