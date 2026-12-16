import { useMemo, useState } from 'react'
import { PRESETS } from '../presets'
import { deleteDesign, getDesign, listDesigns, type DesignSummary } from '../state/savedDesigns'
import { MARKING_INFO, PILE_MAX, PILE_MIN, SKIRT_LIMITS, defaultSkirt, sanitizeDesign, type DesignColors, type MarkingSide, type MarkingType, type NeckSkirt } from '../model/design'
import { PARAM_DEFS, PARAM_GROUPS, PARAM_DEF_MAP, type ParamGroup, type ParamKey } from '../model/params'
import { EYE_RIM_LIMIT, TIGHT, type FitReport } from '../model/fit'
import { WEARER_PADDING } from '../model/headModel'
import { findScaleToFit } from '../pattern/runPattern'
import { FUR_LOFT, pileText } from '../model/fur'
import { useStore } from '../state/store'
import { EAR_STYLES, activeEarStyle, earOutline, type EarStyle } from '../model/earStyles'
import { BASE_STYLES, loadBaseStyle, saveBaseStyle, styledPreset, type BaseStyle } from '../model/baseStyle'
import { Choice, ColorField, Section, Slider, Toggle, formatValue } from './Controls'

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
      {PARAM_DEFS.filter((d) => d.group === group && d.key !== 'followMeDepth').map((d) => (
        <ParamSlider key={d.key} k={d.key} />
      ))}
    </>
  )
}

export function ShapePanel() {
  return (
    <div className="panel">
      {PARAM_GROUPS.filter((g) => g.id !== 'fit' && g.id !== 'mouth').map((g, i) => (
        <Section key={g.id} title={g.label} defaultOpen={i < 2}>
          {g.id === 'ears' && <EarStylePicker />}
          <GroupSliders group={g.id} />
          {g.id === 'ears' && <EarFurSliders />}
        </Section>
      ))}
    </div>
  )
}

/**
 * Ear previews: bigger ears draw bigger, on a softened scale (so nubs are still
 * readable next to rabbit ears). Long fur draws as a fringe of hairs around the
 * edge, inner fluff as a tuft of pale hairs.
 */
function EarPreview({ style, back, inner }: { style: EarStyle; back: string; inner: string }) {
  const outline = earOutline(style.shape)
  const H = style.shape.earHeight
  const size = 50 * Math.pow(H / 240, 0.6)
  const k = size / H
  const X = (x: number, scale = 1) => 40 + x * k * scale
  const Y = (y: number, scale = 1, lift = 0) => 62 - lift - y * k * scale
  const pts = (scale: number, lift = 0) => outline.map(([x, y]) => `${X(x, scale).toFixed(1)},${Y(y, scale, lift).toFixed(1)}`).join(' ')
  const fluff = (style.fur.back ?? 0) * k
  const floof = (style.fur.inner ?? 0) * k
  return (
    <svg viewBox="0 0 80 66" className="ear-preview" aria-hidden="true">
      {fluff > 0 && <path d={fringe(outline, X, Y, fluff)} stroke={back} strokeWidth="1.1" strokeLinecap="round" />}
      <polygon points={pts(1)} fill={back} stroke={fluff > 0 ? back : 'rgba(0,0,0,0.25)'} strokeWidth="0.8" strokeLinejoin="round" />
      <polygon points={pts(0.68, 2)} fill={inner} />
      {floof > 0 && <path d={tuft(outline, X, Y, floof)} stroke="#fbf8f2" strokeWidth="1" strokeLinecap="round" opacity="0.95" />}
    </svg>
  )
}

/** Hairs standing out from the ear's edge (not along its base), as one path. */
function fringe(outline: [number, number][], X: (x: number) => number, Y: (y: number) => number, len: number): string {
  let d = ''
  const n = outline.length
  for (let i = 1; i < n - 1; i++) {
    const [x, y] = outline[i]
    if (y < 1) continue
    const [ax, ay] = outline[i - 1]
    const [bx, by] = outline[i + 1]
    const px = X(x)
    const py = Y(y)
    // outward normal on screen, with a little upward sweep
    let nx = -(Y(by) - Y(ay))
    let ny = X(bx) - X(ax)
    const l = Math.hypot(nx, ny) || 1
    nx /= l
    ny /= l
    if (nx * (px - 40) < 0) {
      nx = -nx
      ny = -ny
    }
    const L = len * (0.75 + 0.35 * Math.abs(Math.sin(i * 2.3)))
    d += `M${px.toFixed(1)},${py.toFixed(1)}l${(nx * L).toFixed(1)},${(ny * L - 0.3 * L).toFixed(1)}`
  }
  return d
}

/** Pale hairs rising out of the inner ear. */
function tuft(outline: [number, number][], X: (x: number, s?: number) => number, Y: (y: number, s?: number, l?: number) => number, len: number): string {
  let d = ''
  const half = Math.floor(outline.length / 2)
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    // roots across the lower inner ear, fanning out and up
    const [ox, oy] = outline[Math.round(t * half * 0.35)]
    const side = i % 2 ? 1 : -1
    const rx = X(side * ox * 0.45, 0.68)
    const ry = Y(oy + 0.15 * (1 - t) * 40, 0.68, 2)
    const L = len * (0.7 + 0.3 * Math.abs(Math.cos(i * 1.7)))
    d += `M${rx.toFixed(1)},${ry.toFixed(1)}l${(side * 0.35 * L).toFixed(1)},${(-L).toFixed(1)}`
  }
  return d
}

function EarStylePicker() {
  const design = useStore((s) => s.design)
  const checkpoint = useStore((s) => s.checkpoint)
  const setParams = useStore((s) => s.setParams)
  const setEarFur = useStore((s) => s.setEarFur)
  const active = activeEarStyle(design)
  return (
    <div className="ear-styles">
      <span className="choice-label">Ear style</span>
      <div className="ear-grid">
        {EAR_STYLES.map((st) => (
          <button
            key={st.id}
            type="button"
            className={`ear-card ${active?.id === st.id ? 'active' : ''}`}
            title={st.hint}
            onClick={() => {
              checkpoint()
              setParams(st.shape)
              setEarFur(st.fur)
            }}
          >
            <EarPreview style={st} back={design.colors.earOuter} inner={design.colors.innerEar} />
            <span>{st.name}</span>
          </button>
        ))}
      </div>
      <p className="muted small">Sets the ears' shape and fur; where they sit stays the same. Fine-tune with the sliders below.</p>
    </div>
  )
}

function EarFurSliders() {
  const earFur = useStore((s) => s.design.earFur)
  const pile = useStore((s) => s.design.fur.pile)
  const setEarFur = useStore((s) => s.setEarFur)
  const checkpoint = useStore((s) => s.checkpoint)
  const slider = (key: 'back' | 'inner', label: string, hint: string) => {
    const v = earFur[key]
    return (
      <Slider
        label={label}
        value={v ?? pile}
        min={PILE_MIN}
        max={PILE_MAX}
        step={0.5}
        display={v === null ? `${pileText(pile)} · head` : pileText(v)}
        hint={hint}
        onStart={checkpoint}
        onChange={(x) => setEarFur({ [key]: x })}
        onReset={() => {
          checkpoint()
          setEarFur({ [key]: null })
        }}
      />
    )
  }
  return (
    <>
      {slider('back', 'Ear fur', 'Pile on the back of the ears (reset: same as the head)')}
      {slider('inner', 'Inner ear fluff', 'Pile inside the ears (reset: same as the head)')}
    </>
  )
}

function readSaved(): DesignSummary[] {
  try {
    return listDesigns()
  } catch {
    return []
  }
}

export function PresetsPanel() {
  const loadDesign = useStore((s) => s.loadDesign)
  const currentPreset = useStore((s) => s.design.presetId)
  const currentStyle = useStore((s) => s.design.baseStyle)
  const savedId = useStore((s) => s.savedId)
  const showToast = useStore((s) => s.showToast)
  const [style, setStyleState] = useState<BaseStyle>(loadBaseStyle)
  const setStyle = (s: BaseStyle) => {
    setStyleState(s)
    saveBaseStyle(s)
  }

  // Saved designs live in local storage: re-read them after a save (savedId) or a delete.
  const [deletes, setDeletes] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const saved = useMemo(() => readSaved(), [savedId, deletes])

  return (
    <div className="panel">
      <Section title="Species presets">
        <div className="base-style">
          <span className="choice-label">Base style</span>
          <div className="seg">
            {BASE_STYLES.map((b) => (
              <button key={b.id} type="button" className={style === b.id ? 'active' : ''} title={b.hint} onClick={() => setStyle(b.id)}>
                {b.label}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">{BASE_STYLES.find((b) => b.id === style)?.hint}.</p>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-card ${currentPreset === p.id && (currentStyle ?? 'realistic') === style ? 'active' : ''}`}
              onClick={() => {
                loadDesign(styledPreset(sanitizeDesign(p.design), style, p.variants))
                showToast(`Loaded preset: ${p.name} (${style})`)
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
        <p className="muted small">Designs are saved in this browser. Use Export to keep a copy or move a design to another computer.</p>
        <ul className="saved-list">
          {saved.map((d) => (
            <li key={d.id} className={d.id === savedId ? 'active' : ''}>
              <button
                type="button"
                className="link"
                onClick={() => {
                  try {
                    const rec = getDesign(d.id)
                    if (!rec) throw new Error('it is no longer saved in this browser')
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
                onClick={() => {
                  if (!confirm(`Delete “${d.name}”?`)) return
                  deleteDesign(d.id)
                  setDeletes((n) => n + 1)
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

const COLOR_FIELDS: { key: keyof DesignColors; label: string; when?: (f: import('../model/design').DesignFeatures) => boolean }[] = [
  { key: 'base', label: 'Main fur' },
  { key: 'earOuter', label: 'Ear backs' },
  { key: 'innerEar', label: 'Inner ears' },
  { key: 'nose', label: 'Nose' },
  { key: 'iris', label: 'Iris' },
  { key: 'irisRight', label: 'Right iris', when: (f) => f.heterochromia },
  { key: 'sclera', label: 'Eye white' },
  { key: 'pupil', label: 'Pupil' },
  { key: 'eyeSocket', label: 'Eye socket wall', when: (f) => f.eyeStyle === 'followMe' },
  { key: 'mouth', label: 'Mouth lining', when: (f) => f.movingJaw },
  { key: 'tongue', label: 'Tongue', when: (f) => f.movingJaw && f.tongue },
  { key: 'teeth', label: 'Teeth', when: (f) => f.teeth !== 'none' },
]

const SIDE_OPTIONS: { value: MarkingSide; label: string }[] = [
  { value: 'both', label: 'Both sides' },
  { value: 'left', label: 'Left only' },
  { value: 'right', label: 'Right only' },
]

export function FeaturesPanel() {
  const f = useStore((s) => s.design.features)
  const setFeatures = useStore((s) => s.setFeatures)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  return (
    <div className="panel">
      <Section title="Base construction">
        <Choice
          label="Head base"
          value={f.baseType}
          options={[
            { value: 'foam', label: 'Foam', title: 'Patterned upholstery foam, butt-glued' },
            { value: 'printed', label: '3D printed', title: 'A printed shell; download STL parts on the 3D print page' },
          ]}
          onChange={(v) => setFeatures({ baseType: v })}
        />
        <p className="muted small">
          {f.baseType === 'foam'
            ? 'The pattern includes foam base pieces. Fur is sewn over the foam.'
            : 'The pattern page offers the base as STL files split to fit your printer. Fur is sewn over the printed shell.'}
        </p>
      </Section>
      <Section title="Jaw & mouth">
        <Toggle label="Moving jaw" checked={f.movingJaw} onChange={(v) => setFeatures({ movingJaw: v, ...(v ? {} : { tongue: false, teeth: f.teeth === 'full' ? 'fangs' : f.teeth }) })} />
        <p className="muted small">The lower jaw is a separate part hinged at the cheeks. The pattern adds mouth lining pieces.</p>
        {f.movingJaw && (
          <Slider label="Preview opening" value={view.jawOpen} min={0} max={35} step={0.5} display={`${Math.round(view.jawOpen)}°`} onChange={(v) => setView({ jawOpen: v })} />
        )}
        <Choice
          label="Teeth"
          value={f.teeth}
          options={[
            { value: 'none', label: 'None' },
            { value: 'fangs', label: 'Fangs' },
            { value: 'full', label: 'Full set', title: 'Needs the moving jaw' },
          ]}
          onChange={(v) => setFeatures({ teeth: v, ...(v === 'full' ? { movingJaw: true } : {}) })}
        />
        <Toggle label="Tongue" checked={f.tongue} onChange={(v) => setFeatures({ tongue: v, ...(v ? { movingJaw: true } : {}) })} />
        <GroupSliders group="mouth" />
      </Section>
      <Section title="Eyes">
        <Choice
          label="Eye style"
          value={f.eyeStyle}
          options={[
            { value: 'domed', label: 'Domed' },
            { value: 'flat', label: 'Flat' },
            { value: 'followMe', label: 'Follow-me', title: 'Flat eye set back in a printed socket: the pupil seems to follow the viewer' },
          ]}
          onChange={(v) => setFeatures({ eyeStyle: v })}
        />
        {f.eyeStyle === 'followMe' && <ParamSlider k="followMeDepth" />}
        <Toggle label="Different colour per eye" checked={f.heterochromia} onChange={(v) => setFeatures({ heterochromia: v })} />
      </Section>
      <NeckSkirtSection />
    </div>
  )
}

function NeckSkirtSection() {
  const skirt = useStore((s) => s.design.skirt)
  const base = useStore((s) => s.design.colors.base)
  // A throat panel usually matches the muzzle or chest marking.
  const cream = useStore((s) => s.design.markings.find((m) => m.enabled && (m.type === 'lowerFace' || m.type === 'muzzle'))?.color)
  const setSkirt = useStore((s) => s.setSkirt)
  const checkpoint = useStore((s) => s.checkpoint)
  const change = (k: Partial<NeckSkirt>) => {
    checkpoint()
    setSkirt(k)
  }
  const slider = (key: 'front' | 'back' | 'shoulder' | 'upper' | 'ease', label: string, hint: string) => (
    <Slider
      label={label}
      value={skirt[key]}
      min={SKIRT_LIMITS[key].min}
      max={SKIRT_LIMITS[key].max}
      step={SKIRT_LIMITS[key].step}
      display={`${Math.round(skirt[key])} mm`}
      hint={hint}
      onStart={checkpoint}
      onChange={(v) => setSkirt({ [key]: v })}
      onReset={() => change({ [key]: defaultSkirt()[key] })}
    />
  )
  return (
    <Section title="Fur neck">
      <Toggle label="Fur neck" checked={skirt.enabled} onChange={(v) => change({ enabled: v })} />
      <p className="muted small">
        Fur sewn to the neck opening that covers your neck and runs down onto the shoulders, chest and back. It is shaped
        to the wearer from the Fit tab, and the pattern adds its pieces.
      </p>
      {skirt.enabled && (
        <>
          {slider('front', 'Front length', 'Down the chest at the centre front, measured along the fur from the neck opening')}
          {slider('back', 'Back length', 'Down the back at the centre back')}
          {slider('shoulder', 'Shoulder length', 'Over the shoulders at the sides')}
          {slider('ease', 'Ease', 'Room between the fur and your neck and shoulders')}
          <Choice
            label="Pieces"
            value={skirt.layout}
            options={[
              { value: 'tiered', label: 'Upper & lower', title: 'An upper neck band sewn to the head and a flared lower neck: the usual fursuit neck' },
              { value: 'simple', label: 'Front & back', title: 'One front and one back piece, seams at the sides' },
            ]}
            onChange={(v) => change({ layout: v })}
          />
          {skirt.layout === 'tiered' && slider('upper', 'Upper neck', 'Depth of the band sewn to the head, above the seam to the lower neck')}
          <Toggle label="Same colour as the head" checked={skirt.color === null} onChange={(v) => change({ color: v ? null : base })} />
          {skirt.color !== null && (
            <ColorField label="Neck colour" value={skirt.color} onStart={checkpoint} onChange={(v) => setSkirt({ color: v })} />
          )}
          <Toggle
            label="Throat & chest colour"
            checked={skirt.throat !== null}
            onChange={(v) => change({ throat: v ? (cream ?? '#f2e6d0') : null })}
          />
          {skirt.throat !== null && (
            <ColorField label="Throat colour" value={skirt.throat} onStart={checkpoint} onChange={(v) => setSkirt({ throat: v })} />
          )}
        </>
      )}
    </Section>
  )
}

export function ColorsPanel() {
  const colors = useStore((s) => s.design.colors)
  const features = useStore((s) => s.design.features)
  const markings = useStore((s) => s.design.markings)
  const setColor = useStore((s) => s.setColor)
  const checkpoint = useStore((s) => s.checkpoint)
  const updateMarking = useStore((s) => s.updateMarking)
  const removeMarking = useStore((s) => s.removeMarking)
  const moveMarking = useStore((s) => s.moveMarking)
  const addMarking = useStore((s) => s.addMarking)
  const fur = useStore((s) => s.design.fur)
  const setFur = useStore((s) => s.setFur)
  const [newType, setNewType] = useState<MarkingType>('mask')

  return (
    <div className="panel">
      <Section title="Colours">
        <div className="color-grid">
          {COLOR_FIELDS.filter((f) => !f.when || f.when(features)).map((f) => (
            <ColorField key={f.key} label={f.label} value={colors[f.key]} onStart={checkpoint} onChange={(v) => setColor(f.key, v)} />
          ))}
        </div>
      </Section>
      <Section title="Fur">
        <Slider
          label="Pile length"
          value={fur.pile}
          min={PILE_MIN}
          max={PILE_MAX}
          step={0.5}
          display={pileText(fur.pile)}
          hint="Length of the fur fibres. Markings can have their own pile."
          onStart={checkpoint}
          onChange={(v) => setFur({ pile: v })}
        />
        <Toggle
          label="Trim muzzle & eyes"
          checked={fur.trim}
          onChange={(v) => {
            checkpoint()
            setFur({ trim: v })
          }}
        />
        <p className="muted small">
          Trimming shortens the fur on the muzzle, around the eyes and along the lips, as most makers do after sewing.
        </p>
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
              <select
                className="marking-side"
                value={m.side}
                aria-label="Side"
                onChange={(e) => {
                  checkpoint()
                  updateMarking(m.id, { side: e.target.value as MarkingSide })
                }}
              >
                {SIDE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Slider label={info.sizeLabel} value={m.size} min={0} max={1} step={0.01} display={m.size.toFixed(2)} onStart={checkpoint} onChange={(v) => updateMarking(m.id, { size: v })} />
              <Slider label={info.extentLabel} value={m.extent} min={0} max={1} step={0.01} display={m.extent.toFixed(2)} onStart={checkpoint} onChange={(v) => updateMarking(m.id, { extent: v })} />
              <div className="marking-pile">
                <Toggle
                  label="Own pile length"
                  checked={m.pile !== null}
                  onChange={(v) => {
                    checkpoint()
                    updateMarking(m.id, { pile: v ? fur.pile : null })
                  }}
                />
                {m.pile !== null && (
                  <Slider
                    label="Pile"
                    value={m.pile}
                    min={PILE_MIN}
                    max={PILE_MAX}
                    step={0.5}
                    display={pileText(m.pile)}
                    onStart={checkpoint}
                    onChange={(v) => updateMarking(m.id, { pile: v })}
                  />
                )}
              </div>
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
const mmText = (mm: number) => `${Math.round(mm)} mm`

function ScaleToFitSection({ fit }: { fit: FitReport | null }) {
  const [target, setTarget] = useState(10)
  const [busy, setBusy] = useState(false)
  const checkpoint = useStore((s) => s.checkpoint)
  const setParams = useStore((s) => s.setParams)
  const showToast = useStore((s) => s.showToast)
  const run = async () => {
    const before = useStore.getState().design
    setBusy(true)
    try {
      const r = await findScaleToFit(before, target)
      if (useStore.getState().design.params !== before.params) {
        showToast('The head changed while sizing it. Try again.')
        return
      }
      const pct = Math.round((r.scale - 1) * 1000) / 10
      if (Math.abs(pct) < 0.5) {
        showToast(`Already the right size: ${mmText(r.clearance)} of room.`)
        return
      }
      checkpoint()
      setParams(r.params)
      const parts = [`${pct > 0 ? 'Enlarged' : 'Shrunk'} the head by ${Math.abs(pct)}%: ${mmText(r.clearance)} of room now.`]
      if (!r.reached) parts.push(`${mmText(target)} is not reachable by scaling.`)
      if (r.limited.length) parts.push(`At their slider limit: ${r.limited.map((k) => PARAM_DEF_MAP[k].label.toLowerCase()).join(', ')}.`)
      showToast(parts.join(' '))
    } catch (e) {
      showToast(`Could not size the head: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const room = fit?.minClearance
  const grow = room !== undefined && room < target
  // Already within a couple of millimetres over the target: nothing to do.
  const settled = room !== undefined && room >= target && room < target + 2
  return (
    <Section title="Scale to fit">
      <p className="muted small">
        Grows or shrinks the whole head evenly (every size, the eyes, muzzle and ears included) until the wearer has this much
        room inside the foam at the tightest spot.
      </p>
      <Slider
        label="Room to leave"
        value={target}
        min={4}
        max={WEARER_PADDING}
        step={1}
        display={mmText(target)}
        hint={`The wearer rests ${WEARER_PADDING} mm under the top and in front of the back, so more room than that needs the wearer offsets instead`}
        onChange={setTarget}
      />
      <button type="button" className="btn primary scale-fit" disabled={busy || !fit || settled} onClick={run}>
        {busy ? 'Sizing…' : settled ? 'Fits with that room' : grow ? 'Enlarge to fit' : 'Shrink to fit'}
      </button>
      <p className="muted small">Undo (Ctrl+Z) puts the old size back.</p>
    </Section>
  )
}

export function FitPanel({ fit }: { fit: FitReport | null }) {
  return (
    <div className="panel">
      <Section title="Wearer & foam">
        <GroupSliders group="fit" />
      </Section>
      <ScaleToFitSection fit={fit} />
      <Section title="Fit check">
        {!fit && <p className="muted">Calculating…</p>}
        {fit && (
          <div className="fit">
            <div className={`fit-status ${fit.status}`}>
              {fit.status === 'ok' && 'Fits: the wearer’s head clears the foam.'}
              {fit.status === 'tight' && `Tight: less than ${TIGHT} mm of room somewhere.`}
              {fit.status === 'collision' && 'Too small: the foam would press into the wearer’s head.'}
            </div>
            <dl>
              <dt>Smallest gap</dt>
              <dd>
                {mmIn(fit.minClearance)} <span className="muted">({fit.tightest})</span>
              </dd>
              <dt>Base size</dt>
              <dd>
                {mmIn(fit.head.width)} wide · {mmIn(fit.head.height)} tall · {mmIn(fit.head.length)} long
              </dd>
              {fit.fur && (
                <>
                  <dt>With fur</dt>
                  <dd>
                    {mmIn(fit.fur.finished.width)} wide · {mmIn(fit.fur.finished.height)} tall ·{' '}
                    {mmIn(fit.fur.finished.length)} long
                  </dd>
                  <dt>Fur at the eyes</dt>
                  <dd>
                    {mmIn(fit.fur.eyeRim)} {fit.fur.visionBlocked ? '— may block your view' : '✓'}
                  </dd>
                </>
              )}
              <dt>Wearer head (est.)</dt>
              <dd>
                {mmIn(fit.wearer.width)} × {mmIn(fit.wearer.length)}
              </dd>
              <dt>Neck opening</dt>
              <dd>
                {mmIn(fit.opening.width)} × {mmIn(fit.opening.length)} {fit.openingOk ? '✓' : '— may be too small to pull on'}
              </dd>
            </dl>
            {fit.fur?.visionBlocked && (
              <p className="fit-warn small">
                The fur around the eye openings is over {EYE_RIM_LIMIT} mm. Turn on “Trim muzzle &amp; eyes” in the
                Colours tab or use a shorter pile there, or it will hang into your view.
              </p>
            )}
            <p className="muted small">
              Fur goes on the outside, so it does not change the inside fit. The size with fur assumes the fur lies at
              about {Math.round(FUR_LOFT * 100)}% of its pile length once combed.
            </p>
            <p className="muted small">
              Turn on “Wearer” in the view toolbar to see a mannequin of your size inside the shell: its head turns amber
              where the foam is closer than {TIGHT} mm and red where it would press in. Adjust the head size (or use Scale to
              fit) or the wearer offsets until the check passes.
            </p>
          </div>
        )}
      </Section>
    </div>
  )
}
