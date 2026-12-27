import { useStore, type RealisticQuality, type RenderStatus } from '../state/store'
import { QUALITY } from './RealisticFur'

/** What the realistic render is doing, in a few words. */
function renderStatusText(render: RenderStatus): string {
  return render.phase === 'building'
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
}

/** How far the render has got, 0–100. */
function renderPercent(render: RenderStatus): number {
  if (render.phase === 'done') return 100
  return render.target ? Math.round((render.samples / render.target) * 100) : 0
}

/** Download the 3D view as a PNG. */
function saveRenderImage(name: string) {
  const canvas = document.querySelector<HTMLCanvasElement>('.viewport canvas')
  if (!canvas) return
  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = `${(name || 'head').replace(/[^a-z0-9]+/gi, '-')}-fur.png`
  a.click()
}

function QualitySelect({ id }: { id?: string }) {
  const quality = useStore((s) => s.view.realisticQuality)
  const setView = useStore((s) => s.setView)
  return (
    <select
      id={id}
      value={quality}
      onChange={(e) => setView({ realisticQuality: e.target.value as RealisticQuality })}
      title="More strands and more refining passes look better but take longer"
    >
      {(Object.keys(QUALITY) as RealisticQuality[]).map((q) => (
        <option key={q} value={q}>
          {QUALITY[q].label} ({Math.round(QUALITY[q].strands / 1000)}k)
        </option>
      ))}
    </select>
  )
}

function SaveImageButton() {
  const render = useStore((s) => s.render)
  const name = useStore((s) => s.design.name)
  return (
    <button type="button" className="btn wide" disabled={render.phase !== 'done' && render.samples < 4} onClick={() => saveRenderImage(name)}>
      Save image
    </button>
  )
}

/** Controls and progress for the realistic fur render, shown over the viewport (desktops and tablets). */
export function RenderPanel() {
  const render = useStore((s) => s.render)
  const shown = renderPercent(render)
  return (
    <div className="render-panel">
      <div className="render-head">
        <strong>Realistic fur</strong>
        <QualitySelect />
      </div>
      <div className="render-bar">
        <div style={{ width: `${shown}%` }} />
      </div>
      <div className="render-status">
        <span>{renderStatusText(render)}</span>
        {render.strands > 0 && <span className="muted">{render.strands.toLocaleString()} strands</span>}
      </div>
      <SaveImageButton />
    </div>
  )
}

/** Phones: the realistic render's quality, status and Save image, in the View sheet under the looks. */
export function RenderSheetControls() {
  const render = useStore((s) => s.render)
  return (
    <div className="sheet-render">
      <label className="sheet-render-row" htmlFor="sheet-render-quality">
        <span>Quality</span>
        <QualitySelect id="sheet-render-quality" />
      </label>
      <p className="sheet-note">{renderStatusText(render) || 'Ready'}</p>
      <SaveImageButton />
    </div>
  )
}

/**
 * Phones: a thin line along the bottom edge of the 3D view while the realistic render grows its strands or refines,
 * so the view stays clear (the quality and Save image are in the View sheet). Gone once the render is done.
 */
export function RenderHairline() {
  const render = useStore((s) => s.render)
  if (render.phase !== 'building' && render.phase !== 'refining') return null
  return (
    <div className={render.phase === 'building' ? 'render-hairline building' : 'render-hairline'} aria-hidden="true">
      <span style={render.phase === 'refining' ? { width: `${renderPercent(render)}%` } : undefined} />
    </div>
  )
}
