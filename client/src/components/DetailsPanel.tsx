import { newShapeSpot } from '../model/detailSpots'
import { SHAPE_LIMITS, SHAPE_PRESETS, type DetailLayer, type DetailShape } from '../model/details'
import type { HeadBase } from '../model/headBase'
import type { HeadRegions } from '../model/regions'
import type { BrushTool } from '../model/sculpt'
import { useStore } from '../state/store'
import { Choice, Group, Slider } from './Controls'
import { DETAIL_COLORS } from '../viewTools'

// Details: shapes placed on the head and sculpting with brushes, each either part of the base
// itself or material added on top of it.

const LAYERS: { value: DetailLayer; label: string; title: string }[] = [
  { value: 'base', label: 'In the base', title: 'Part of the base itself: printed with it, or cut into its foam pieces' },
  { value: 'added', label: 'Added on top', title: 'Glued onto the finished base: the base stays plain, and the pattern adds a template to cut it from' },
]

const BRUSHES: { value: BrushTool; label: string; title: string }[] = [
  { value: 'raise', label: 'Raise', title: 'Builds the surface up' },
  { value: 'carve', label: 'Carve', title: 'Cuts into the surface' },
  { value: 'smooth', label: 'Smooth', title: 'Evens out what is sculpted' },
  { value: 'erase', label: 'Erase', title: 'Takes the sculpting away, back to the plain head' },
]

const deg = (r: number) => Math.round((r * 180) / Math.PI)

/** The layer new shapes and brush strokes go on. */
function LayerChoice() {
  const layer = useStore((s) => s.detailEditor.layer)
  const setEditor = useStore((s) => s.setDetailEditor)
  return <Choice label="Build" value={layer} options={LAYERS} onChange={(v) => setEditor({ layer: v })} />
}

/** Details › Shapes. */
export function DetailShapesTab({ model, regions }: { model: HeadBase; regions: HeadRegions | null }) {
  const shapes = useStore((s) => s.design.details?.shapes) ?? []
  const selectedId = useStore((s) => s.detailEditor.selected)
  const setEditor = useStore((s) => s.setDetailEditor)
  const addDetail = useStore((s) => s.addDetail)
  const setDetail = useStore((s) => s.setDetail)
  const removeDetail = useStore((s) => s.removeDetail)
  const checkpoint = useStore((s) => s.checkpoint)
  const sel = shapes.find((s) => s.id === selectedId) ?? null
  const change = (patch: Partial<DetailShape>) => {
    if (!sel) return
    checkpoint()
    setDetail(sel.id, patch)
  }
  const slider = (key: 'height' | 'length' | 'width' | 'sharp', label: string, min: number, max: number, step: number, display: string, hint: string) =>
    sel && (
      <Slider
        label={label}
        value={sel[key]}
        min={min}
        max={max}
        step={step}
        display={display}
        hint={hint}
        onStart={checkpoint}
        onChange={(v) => setDetail(sel.id, { [key]: v })}
      />
    )
  return (
    <>
      <Group>
        <LayerChoice />
        <span className="choice-label">Add a shape</span>
        <div className="btn-row">
          {SHAPE_PRESETS.map((p) => (
            <button key={p.id} type="button" className="btn" onClick={() => addDetail(p.id, regions && newShapeSpot(model, regions.eyes.L, p.shape, shapes))}>
              {p.label}
            </button>
          ))}
        </div>
        <p className="muted small">Drag a shape by its dot on the head. Both sides of the head get it.</p>
      </Group>
      {shapes.length > 0 && (
        <Group title="Shapes">
          <div className="detail-list">
            {shapes.map((s) => (
              <div key={s.id} className={`detail-row ${s.id === selectedId ? 'active' : ''}`}>
                <button type="button" className="detail-pick" onClick={() => setEditor({ selected: s.id })}>
                  <span className="detail-dot" style={{ background: DETAIL_COLORS[s.layer] }} />
                  <span>{s.name}</span>
                </button>
                <button type="button" className="icon-btn" title="Remove" aria-label={`Remove ${s.name}`} onClick={() => removeDetail(s.id)}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </Group>
      )}
      {sel && (
        <Group title={sel.name}>
          <input
            type="text"
            className="marking-name detail-name"
            aria-label="Name"
            value={sel.name}
            maxLength={40}
            onFocus={checkpoint}
            onChange={(e) => setDetail(sel.id, { name: e.target.value })}
          />
          <Choice label="Build" value={sel.layer} options={LAYERS} onChange={(v) => change({ layer: v })} />
          {slider(
            'height',
            'Height',
            sel.layer === 'added' ? 0 : SHAPE_LIMITS.height[0],
            SHAPE_LIMITS.height[1],
            0.5,
            `${sel.height > 0 ? '+' : ''}${sel.height} mm`,
            sel.layer === 'added' ? 'How far it stands off the base' : 'How far it stands off the head (+) or cuts into it (−)',
          )}
          {slider('length', 'Length', SHAPE_LIMITS.length[0], SHAPE_LIMITS.length[1], 1, `${Math.round(sel.length * 2)} mm`, 'From end to end')}
          {slider('width', 'Width', SHAPE_LIMITS.width[0], SHAPE_LIMITS.width[1], 1, `${Math.round(sel.width * 2)} mm`, 'From side to side')}
          <Slider
            label="Turn"
            value={deg(sel.angle)}
            min={-90}
            max={90}
            step={1}
            display={`${deg(sel.angle)}°`}
            hint="Turns its length on the head"
            onStart={checkpoint}
            onChange={(v) => setDetail(sel.id, { angle: (v * Math.PI) / 180 })}
          />
          {slider('sharp', 'Edge', 0, 1, 0.05, sel.sharp < 0.25 ? 'Soft' : sel.sharp < 0.6 ? 'Rounded' : 'Flat top', 'A soft mound, or a flat top with steeper sides')}
        </Group>
      )}
    </>
  )
}

/** Details › Sculpt. */
export function DetailSculptTab() {
  const editor = useStore((s) => s.detailEditor)
  const setEditor = useStore((s) => s.setDetailEditor)
  const sculpted = useStore((s) => !!s.design.details?.sculpt[s.detailEditor.layer])
  const clearSculpt = useStore((s) => s.clearSculpt)
  return (
    <Group>
      <LayerChoice />
      <Choice label="Brush" value={editor.brush} options={BRUSHES} onChange={(v) => setEditor({ brush: v })} />
      <Slider
        label="Size"
        value={editor.size}
        min={6}
        max={70}
        step={1}
        display={`${Math.round(editor.size * 2)} mm`}
        hint="How wide the brush is"
        onChange={(v) => setEditor({ size: v })}
      />
      <Slider
        label="Strength"
        value={editor.strength}
        min={0.2}
        max={5}
        step={0.1}
        display={`${editor.strength.toFixed(1)} mm`}
        hint="How much each pass of the brush adds or takes"
        onChange={(v) => setEditor({ strength: v })}
      />
      <p className="muted small">Drag on the head to sculpt; drag beside it to turn the view. Both sides of the head change together.</p>
      <button type="button" className="btn wide" disabled={!sculpted} onClick={() => clearSculpt(editor.layer)}>
        Clear sculpting
      </button>
    </Group>
  )
}
