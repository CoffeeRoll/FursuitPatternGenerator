import { useMemo } from 'react'
import type { HeadModel } from '../model/headModel'
import { evaluateFurSeams, type HeadRegions } from '../model/regions'
import { PILE_MAX, PILE_MIN } from '../model/design'
import { pileText } from '../model/fur'
import { NARROW_PIECE, STRETCH_LIMIT, STRETCH_SNUG, type PieceCheck } from '../pattern/buildPattern'
import { useStore, type SeamTool } from '../state/store'
import { Choice, Section, Slider, Toggle } from './Controls'
import { removeSeamById } from '../state/seamActions'

const TOOLS: { value: SeamTool; label: string; title: string }[] = [
  { value: 'select', label: 'Move', title: 'Select a seam and drag its handles' },
  { value: 'draw', label: 'Draw seam', title: 'Click points on the head to draw a new seam' },
  { value: 'fill', label: 'Fill colour', title: 'Click a piece to give it a fur colour' },
]

const STATUS: Record<PieceCheck['status'], { label: string; cls: string }> = {
  ok: { label: 'OK', cls: 'ok' },
  snug: { label: 'Snug', cls: 'snug' },
  stretch: { label: 'Too curved', cls: 'bad' },
  narrow: { label: 'Narrow', cls: 'narrow' },
  failed: { label: 'Failed', cls: 'bad' },
}

export function SeamsPanel({ model, regions }: { model: HeadModel; regions: HeadRegions | null }) {
  const design = useStore((s) => s.design)
  const editor = useStore((s) => s.seamEditor)
  const setEditor = useStore((s) => s.setSeamEditor)
  const check = useStore((s) => s.furCheck)
  const checkpoint = useStore((s) => s.checkpoint)
  const editBuiltinSeam = useStore((s) => s.editBuiltinSeam)
  const resetBuiltinSeam = useStore((s) => s.resetBuiltinSeam)
  const updateSeam = useStore((s) => s.updateSeam)
  const removeFills = useStore((s) => s.removeFills)
  const resetFurLayout = useStore((s) => s.resetFurLayout)
  const layout = useMemo(() => evaluateFurSeams(model, design), [model, design])
  const selected = editor.selected ? layout.byId.get(editor.selected) : null
  const custom = selected ? design.furLayout.seams.find((s) => s.id === selected.id) : null
  const dangling = regions?.danglingSeams ?? []
  const pieces = check.result?.pieces ?? []
  const problems = pieces.filter((p) => p.status === 'stretch' || p.status === 'narrow' || p.status === 'failed')
  const edited = Object.keys(design.furLayout.edits).length + design.furLayout.seams.length + design.furLayout.fills.length > 0

  return (
    <div className="panel seams-panel">
      <Section title="Fur seams">
        <p className="muted small">
          These are the seams of the <b>fur</b> only; the foam or printed base keeps its own panels. Move or remove seams, or draw new ones
          to split pieces for more colours.
        </p>
        <Choice label="Tool" value={editor.tool} options={TOOLS} onChange={(tool) => setEditor({ tool })} />
        {editor.tool === 'select' && (
          <p className="muted small">
            Click a seam to select it, then drag its handles. White handles slide along the seam they meet. Double-click a drawn seam to add
            a point, or a point to remove it. <kbd>Delete</kbd> removes the selected seam.
          </p>
        )}
        {editor.tool === 'draw' && (
          <>
            <Toggle label="Both sides (mirrored)" checked={editor.mirror} onChange={(mirror) => setEditor({ mirror })} />
            <p className="muted small">
              Click on the head to place points. Start on a seam and finish on a seam (it snaps when close) to split a piece, or click the
              first point again to close a loop into a patch. <kbd>Enter</kbd> or double-click ends the seam, <kbd>Backspace</kbd> removes
              the last point, <kbd>Esc</kbd> cancels.
            </p>
          </>
        )}
        {editor.tool === 'fill' && (
          <>
            <div className="fill-row">
              <input
                type="color"
                value={editor.fillColor}
                onChange={(e) => setEditor({ fillColor: e.target.value, erase: false })}
                aria-label="Fill colour"
              />
              <div className="seg">
                <button type="button" className={!editor.erase ? 'active' : ''} onClick={() => setEditor({ erase: false })}>
                  Fill
                </button>
                <button type="button" className={editor.erase ? 'active' : ''} onClick={() => setEditor({ erase: true })}>
                  Clear fill
                </button>
              </div>
            </div>
            <Toggle label="Both sides (mirrored)" checked={editor.fillMirror} onChange={(fillMirror) => setEditor({ fillMirror })} />
            <p className="muted small">Click a piece on the head to give it this colour. Markings are pieces too and can be refilled.</p>
          </>
        )}
      </Section>

      {selected && (
        <Section title={selected.kind === 'custom' ? 'Selected seam' : `Selected: ${selected.name}`}>
          {selected.kind === 'fixed' && <p className="muted small">The lip line is where a moving jaw opens, so it always stays a seam.</p>}
          {selected.kind === 'builtin' && (
            <>
              <Toggle
                label="Seam in use"
                checked={!selected.hidden}
                onChange={(on) => {
                  checkpoint()
                  editBuiltinSeam(selected.id, (e) => ({ ...e, hidden: !on }))
                }}
              />
              <button type="button" className="btn" disabled={!selected.edited} onClick={() => resetBuiltinSeam(selected.id)}>
                Reset this seam
              </button>
            </>
          )}
          {custom && (
            <>
              <Toggle
                label="Both sides (mirrored)"
                checked={custom.mirror}
                onChange={(mirror) => {
                  checkpoint()
                  updateSeam(custom.id, (s) => ({ ...s, mirror }))
                }}
              />
              <p className="muted small">
                {custom.closed ? 'Closed patch' : 'Seam'} with {custom.points.length} points
                {!custom.closed && (custom.start ? '' : ' · start is loose')}
                {!custom.closed && (custom.end ? '' : ' · end is loose')}
              </p>
              <button type="button" className="btn" onClick={() => removeSeamById(custom.id, layout)}>
                Delete seam
              </button>
            </>
          )}
        </Section>
      )}

      <Section title="Check" right={check.busy ? <span className="muted small">checking…</span> : undefined}>
        <Toggle label="Colour pieces by fit" checked={editor.showCheck} onChange={(showCheck) => setEditor({ showCheck })} />
        <p className="muted small">
          Fur only stretches so far. A piece that has to curve too much (over {Math.round(STRETCH_LIMIT * 100)}% stretch) will pucker or
          pull: add a seam through the red spot. Yellow pieces ({Math.round(STRETCH_SNUG * 100)}–{Math.round(STRETCH_LIMIT * 100)}%) fit if
          the fur's stretch runs the right way. Pieces narrower than {NARROW_PIECE} mm are hard to sew.
        </p>
        {check.result?.layoutFailed && <p className="warn small">The seams could not be worked out, so the standard seams are used.</p>}
        {dangling.length > 0 && (
          <p className="warn small">
            {dangling.map((id) => layout.byId.get(id)?.name ?? id).join(', ')} {dangling.length > 1 ? 'have' : 'has'} an end that does not
            meet another seam, so {dangling.length > 1 ? 'they do' : 'it does'} not divide the fur there.
          </p>
        )}
        {problems.length === 0 && pieces.length > 0 && <p className="small ok-text">Every piece can be cut in one.</p>}
        <table className="check-table">
          <tbody>
            {pieces.map((p) => (
              <tr key={p.key}>
                <td>
                  <span className="swatch sm" style={{ background: p.color }} />
                </td>
                <td>
                  {p.name}
                  {p.side === 'C' ? '' : p.pair ? ' ×2' : p.side === 'L' ? ' (left)' : ' (right)'}
                </td>
                <td className="num">{Math.round(p.stretch * 100)}%</td>
                <td>
                  <span className={`check-badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Seams" defaultOpen={false}>
        <ul className="seam-edit-list">
          {layout.seams
            .filter((s) => s.kind !== 'fixed')
            .map((s) => (
              <li key={s.id} className={s.id === editor.selected ? 'active' : ''}>
                <button type="button" className="link" onClick={() => setEditor({ selected: s.id, tool: 'select' })}>
                  {s.name}
                </button>
                <span className="muted small">
                  {s.hidden ? 'removed' : s.kind === 'custom' ? (s.closed ? 'patch' : 'drawn') : s.edited ? 'moved' : ''}
                  {dangling.includes(s.id) ? ' · loose end' : ''}
                </span>
                {s.kind === 'builtin' && s.edited && (
                  <button type="button" className="icon-btn" title="Reset" onClick={() => resetBuiltinSeam(s.id)}>
                    ↺
                  </button>
                )}
                {(s.kind === 'custom' || !s.hidden) && (
                  <button
                    type="button"
                    className="icon-btn"
                    title={s.kind === 'custom' ? 'Delete' : 'Remove'}
                    onClick={() => removeSeamById(s.id, layout)}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
        </ul>
      </Section>

      {design.furLayout.fills.length > 0 && (
        <Section title="Fills">
          {design.furLayout.fills.map((f, i) => (
            <div key={f.id} className="fill-item">
              <input
                type="color"
                value={f.color}
                onPointerDown={checkpoint}
                onChange={(e) => useStore.getState().updateFill(f.id, { color: e.target.value })}
                aria-label={`Fill ${i + 1} colour`}
              />
              <span className="small">
                Fill {i + 1}
                {f.mirror ? ' (both sides)' : f.u >= 0 ? ' (left)' : ' (right)'}
              </span>
              <Toggle
                label="Own pile"
                checked={f.pile !== null}
                onChange={(v) => {
                  checkpoint()
                  useStore.getState().updateFill(f.id, { pile: v ? design.fur.pile : null })
                }}
              />
              <button type="button" className="icon-btn" title="Remove fill" onClick={() => removeFills([f.id])}>
                ✕
              </button>
              {f.pile !== null && (
                <Slider
                  label="Pile"
                  value={f.pile}
                  min={PILE_MIN}
                  max={PILE_MAX}
                  step={0.5}
                  display={pileText(f.pile)}
                  onStart={checkpoint}
                  onChange={(v) => useStore.getState().updateFill(f.id, { pile: v })}
                />
              )}
            </div>
          ))}
        </Section>
      )}

      <button type="button" className="btn wide" disabled={!edited} onClick={resetFurLayout}>
        Reset all fur seams and fills
      </button>
    </div>
  )
}
