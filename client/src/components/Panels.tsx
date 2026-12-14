import { useEffect, useState } from 'react'
import { api, type DesignSummary, type PresetDto } from '../api/client'
import { MARKING_INFO, type MarkingType } from '../model/design'
import { PARAM_DEFS, PARAM_GROUPS, PARAM_DEF_MAP, type ParamGroup, type ParamKey } from '../model/params'
import type { FitReport } from '../model/fit'
import { useStore } from '../state/store'
import { ColorField, Section, Slider, Toggle, formatValue } from './Controls'

function ParamSlider({ k }: { k: ParamKey }) {
  const def = PARAM_DEF_MAP[k]
  const value = useStore((s) => s.design.params[k])
  const setParam = useStore((s) => s.setParam)
  const checkpoint = useStore((s) => s.checkpoint)
  return (
    <Slider
      label={def.label}
      value={value}
      min={def.min}
      max={def.max}
      step={def.step}
      hint={def.hint}
      display={formatValue(def, value)}
      onStart={checkpoint}
      onChange={(v) => setParam(k, v)}
      onReset={() => {
        checkpoint()
        setParam(k, def.default)
      }}
    />
  )
}

function GroupSliders({ group }: { group: ParamGroup }) {
  return (
    <>
      {PARAM_DEFS.filter((d) => d.group === group).map((d) => (
        <ParamSlider key={d.key} k={d.key} />
      ))}
    </>
  )
}

export function ShapePanel() {
  return (
    <div className="panel">
      {PARAM_GROUPS.filter((g) => g.id !== 'fit').map((g, i) => (
        <Section key={g.id} title={g.label} defaultOpen={i < 2}>
          <GroupSliders group={g.id} />
        </Section>
      ))}
    </div>
  )
}

export function PresetsPanel() {
  const [presets, setPresets] = useState<PresetDto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<DesignSummary[]>([])
  const loadDesign = useStore((s) => s.loadDesign)
  const currentPreset = useStore((s) => s.design.presetId)
  const savedId = useStore((s) => s.savedId)
  const showToast = useStore((s) => s.showToast)

  const refreshSaved = () => api.listDesigns().then(setSaved).catch(() => setSaved([]))
  useEffect(() => {
    api.presets().then(setPresets).catch((e: Error) => setError(e.message))
    refreshSaved()
  }, [savedId])

  return (
    <div className="panel">
      <Section title="Species presets">
        {error && <p className="error">Could not load presets: {error}</p>}
        {!presets && !error && <p className="muted">Loading…</p>}
        <div className="preset-grid">
          {presets?.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-card ${currentPreset === p.id ? 'active' : ''}`}
              onClick={() => {
                loadDesign(p.design)
                showToast(`Loaded preset: ${p.name}`)
              }}
              title={p.description}
            >
              <span className="swatch" style={{ background: p.baseColor }} />
              <span className="preset-name">{p.name}</span>
              <span className="preset-species">{p.species}</span>
            </button>
          ))}
        </div>
        <p className="muted small">Presets replace the current design. Use Undo (Ctrl+Z) to go back.</p>
      </Section>
      <Section title="Saved designs">
        {saved.length === 0 && <p className="muted small">Nothing saved yet. Use “Save” in the top bar.</p>}
        <ul className="saved-list">
          {saved.map((d) => (
            <li key={d.id} className={d.id === savedId ? 'active' : ''}>
              <button
                type="button"
                className="link"
                onClick={async () => {
                  try {
                    const rec = await api.getDesign(d.id)
                    loadDesign(rec.design, rec.id)
                    showToast(`Opened “${rec.name}”`)
                  } catch (e) {
                    showToast(`Could not open: ${(e as Error).message}`)
                  }
                }}
              >
                {d.name}
              </button>
              <span className="muted small">{new Date(d.updatedAt).toLocaleString()}</span>
              <button
                type="button"
                className="icon-btn"
                title="Delete"
                onClick={async () => {
                  if (!confirm(`Delete “${d.name}”?`)) return
                  await api.deleteDesign(d.id)
                  refreshSaved()
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

const COLOR_FIELDS: { key: 'base' | 'earOuter' | 'innerEar' | 'nose' | 'iris' | 'sclera' | 'pupil'; label: string }[] = [
  { key: 'base', label: 'Main fur' },
  { key: 'earOuter', label: 'Ear backs' },
  { key: 'innerEar', label: 'Inner ears' },
  { key: 'nose', label: 'Nose' },
  { key: 'iris', label: 'Iris' },
  { key: 'sclera', label: 'Eye white' },
  { key: 'pupil', label: 'Pupil' },
]

export function ColorsPanel() {
  const colors = useStore((s) => s.design.colors)
  const markings = useStore((s) => s.design.markings)
  const setColor = useStore((s) => s.setColor)
  const checkpoint = useStore((s) => s.checkpoint)
  const updateMarking = useStore((s) => s.updateMarking)
  const removeMarking = useStore((s) => s.removeMarking)
  const moveMarking = useStore((s) => s.moveMarking)
  const addMarking = useStore((s) => s.addMarking)
  const [newType, setNewType] = useState<MarkingType>('mask')

  return (
    <div className="panel">
      <Section title="Colours">
        <div className="color-grid">
          {COLOR_FIELDS.map((f) => (
            <ColorField key={f.key} label={f.label} value={colors[f.key]} onStart={checkpoint} onChange={(v) => setColor(f.key, v)} />
          ))}
        </div>
      </Section>
      <Section title="Markings">
        <p className="muted small">
          Every marking becomes its own fur piece in the pattern. Later markings sit on top of earlier ones.
        </p>
        {markings.map((m, i) => {
          const info = MARKING_INFO[m.type]
          return (
            <div key={m.id} className={`marking ${m.enabled ? '' : 'disabled'}`}>
              <div className="marking-head">
                <Toggle
                  label=""
                  checked={m.enabled}
                  onChange={(v) => {
                    checkpoint()
                    updateMarking(m.id, { enabled: v })
                  }}
                />
                <input
                  className="marking-name"
                  value={m.name}
                  onFocus={checkpoint}
                  onChange={(e) => updateMarking(m.id, { name: e.target.value })}
                />
                <input type="color" value={m.color} onPointerDown={checkpoint} onChange={(e) => updateMarking(m.id, { color: e.target.value })} />
                <button type="button" className="icon-btn" disabled={i === 0} onClick={() => moveMarking(m.id, -1)} title="Move down (under)">
                  ↑
                </button>
                <button type="button" className="icon-btn" disabled={i === markings.length - 1} onClick={() => moveMarking(m.id, 1)} title="Move up (on top)">
                  ↓
                </button>
                <button type="button" className="icon-btn" onClick={() => removeMarking(m.id)} title="Remove">
                  ✕
                </button>
              </div>
              <div className="muted small">{info.label}: {info.description}</div>
              <Slider label={info.sizeLabel} value={m.size} min={0} max={1} step={0.01} display={m.size.toFixed(2)} onStart={checkpoint} onChange={(v) => updateMarking(m.id, { size: v })} />
              <Slider label={info.extentLabel} value={m.extent} min={0} max={1} step={0.01} display={m.extent.toFixed(2)} onStart={checkpoint} onChange={(v) => updateMarking(m.id, { extent: v })} />
            </div>
          )
        })}
        <div className="add-marking">
          <select value={newType} onChange={(e) => setNewType(e.target.value as MarkingType)}>
            {(Object.keys(MARKING_INFO) as MarkingType[]).map((t) => (
              <option key={t} value={t}>
                {MARKING_INFO[t].label}
              </option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => addMarking(newType)}>
            Add marking
          </button>
        </div>
      </Section>
    </div>
  )
}

const mmIn = (mm: number) => `${Math.round(mm)} mm (${(mm / 25.4).toFixed(1)}")`

export function FitPanel({ fit }: { fit: FitReport | null }) {
  return (
    <div className="panel">
      <Section title="Wearer & foam">
        <GroupSliders group="fit" />
      </Section>
      <Section title="Fit check">
        {!fit && <p className="muted">Calculating…</p>}
        {fit && (
          <div className="fit">
            <div className={`fit-status ${fit.status}`}>
              {fit.status === 'ok' && 'Fits: the wearer’s head clears the foam.'}
              {fit.status === 'tight' && 'Tight: less than 8 mm of room somewhere.'}
              {fit.status === 'collision' && 'Too small: the foam would press into the wearer’s head.'}
            </div>
            <dl>
              <dt>Smallest gap</dt>
              <dd>
                {mmIn(fit.minClearance)} <span className="muted">({fit.tightest})</span>
              </dd>
              <dt>Finished head</dt>
              <dd>
                {mmIn(fit.head.width)} wide · {mmIn(fit.head.height)} tall · {mmIn(fit.head.length)} long
              </dd>
              <dt>Wearer head (est.)</dt>
              <dd>
                {mmIn(fit.wearer.width)} × {mmIn(fit.wearer.length)}
              </dd>
              <dt>Neck opening</dt>
              <dd>
                {mmIn(fit.opening.width)} × {mmIn(fit.opening.length)} {fit.openingOk ? '✓' : '— may be too small to pull on'}
              </dd>
            </dl>
            <p className="muted small">
              Turn on “Wearer” in the view toolbar to see the estimated head inside the shell. Adjust head size or the
              wearer offsets until the check passes.
            </p>
          </div>
        )}
      </Section>
    </div>
  )
}
