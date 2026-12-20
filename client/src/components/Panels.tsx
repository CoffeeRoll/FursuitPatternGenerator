import { memo, useMemo, useState, type ReactNode } from 'react'
import { PRESETS } from '../presets'
import { deleteDesign, getDesign, listDesigns, type DesignSummary } from '../state/savedDesigns'
import { isEarSideKey, type EarSideKey, MARKING_INFO, PILE_MAX, PILE_MIN, SKIRT_LIMITS, defaultSkirt, sanitizeDesign, type DesignColors, type EyeStyle, type MarkingSide, type MarkingType, type NeckSkirt } from '../model/design'
import { PARAM_DEFS, PARAM_DEF_MAP, defaultParams, type HeadParams, type ParamGroup, type ParamKey } from '../model/params'
import { EYE_RIM_LIMIT, TIGHT, type FitReport } from '../model/fit'
import { WEARER_PADDING } from '../model/headModel'
import { findEyeAlignment, findScaleToFit } from '../pattern/runPattern'
import { scaleSizes } from '../model/scaleToFit'
import { wearerOffsetForEyes, type AlignMode, type VisionMap, type VisionReport } from '../model/vision'
import { FUR_LOFT, pileText } from '../model/fur'
import { useStore } from '../state/store'
import { EAR_STYLES, activeEarStyle, applyEarStyle, type EarStyle } from '../model/earStyles'
import { BASE_STYLES, loadBaseStyle, saveBaseStyle, styledPreset, type BaseStyle } from '../model/baseStyle'
import { Choice, ColorField, Group, More, Slider, Toggle, formatValue } from './Controls'
import { EyeShapeEditor } from './EyeShapeEditor'
import { EarShapeEditor, EarSidePicker } from './EarShapeEditor'
import { EAR_HANDLE_KEYS, EarModel } from '../model/earModel'
import { EAR_FLUFF_LIMITS, defaultEarFluff, earWrap, flatFrontLayers, flatPoint, fluffSpan, fluffTop, type EarFluff, type FrontLook } from '../model/earWrap'
import { earTipLook } from '../render/featureGeometry'
import { earFluffNote, earWrapNote } from '../model/earWrapNote'
import { tint } from '../printout/colors'
import { PieceColors } from './PieceColors'
import type { HeadRegions } from '../model/regions'
import { HAIR_LIMITS, HAIR_STYLES, hairComb, hairOutline, hairStyleSettings, sanitizePuff, type HairPuff, type HairStyleDef } from '../model/hair'
import { HAIR_LOCKS_LIMITS, LOCK_PRESET_DEFS, hairLocksPreset, lockPresetDef, scalpLayout, type HairLocks } from '../model/hairLocks'
import type { HeadModel } from '../model/headModel'
import {
  CHEEK_FLUFF_LIMITS,
  CHEEK_FLUFF_STYLES,
  cheekFluffComb,
  cheekFluffOutline,
  cheekFluffStyleSettings,
  type CheekFluff,
  type CheekFluffStyleDef,
} from '../model/cheekFluff'

export function ParamSlider({ k }: { k: ParamKey }) {
  const def = PARAM_DEF_MAP[k]
  // An ear's shape and angles edit the ear chosen in the ear controls while the ears differ.
  const ear = isEarSideKey(k)
  const side = useStore((s) => (ear && s.design.earRight ? s.earEdit : 'left'))
  const value = useStore((s) => (ear && side === 'right' && s.design.earRight ? s.design.earRight[k as EarSideKey] : s.design.params[k]))
  const setParamRaw = useStore((s) => s.setParam)
  const setEarParams = useStore((s) => s.setEarParams)
  const setParam = (key: ParamKey, v: number) => (ear ? setEarParams(side, { [key]: v }) : setParamRaw(key, v))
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

/** Eye-shape values set by dragging in the eye shape editor (listed under "Exact values" there). */
const EYE_HANDLE_KEYS: ParamKey[] = ['eyeInnerCorner', 'eyeOuterCorner', 'eyeUpperLid', 'eyeLowerLid', 'eyeUpperPeak', 'eyeLowerPeak']
/** Values the editors' handles set, shown under "Exact values" instead of with the other sliders. */
const HANDLE_KEYS: ParamKey[] = [...EYE_HANDLE_KEYS, ...EAR_HANDLE_KEYS]

/** A group's sliders (handle values and `skip` left out; `only` lists the ones to show). */
export function GroupSliders({ group, only, skip = [] }: { group: ParamGroup; only?: ParamKey[]; skip?: ParamKey[] }) {
  return (
    <>
      {PARAM_DEFS.filter(
        (d) => d.group === group && d.key !== 'followMeDepth' && !HANDLE_KEYS.includes(d.key) && !skip.includes(d.key) && (!only || only.includes(d.key)),
      ).map((d) => (
        <ParamSlider key={d.key} k={d.key} />
      ))}
    </>
  )
}

/** Eyes › Shape: the shape editor and the eyes' size and place; fine shape values folded away. */
export function EyeShapeTab() {
  return (
    <>
      <EyeShapeEditor />
      <Group>
        <GroupSliders group="eyes" only={['eyeSize', 'eyeAspect', 'eyeSpacing', 'eyeHeight', 'eyeTilt']} />
      </Group>
      <More label="More: corners, lids, socket depth, brow">
        <GroupSliders group="eyes" only={['eyeAlmond', 'eyeTeardrop', 'eyeDepth', 'browRidge']} />
        {EYE_HANDLE_KEYS.map((k) => (
          <ParamSlider key={k} k={k} />
        ))}
      </More>
    </>
  )
}

const EAR_SIZE_KEYS: ParamKey[] = ['earHeight', 'earWidth', 'earPointiness', 'earCup']
/** The back fur's wrap onto the front of the ears (Ears › Colour & fur). */
const EAR_WRAP_KEYS: ParamKey[] = ['earWrap', 'earWrapTip']

/** Ears › Shape: matching or different ears, styles, the shape editor and the size sliders. */
export function EarShapeTab() {
  return (
    <>
      <EarSidePicker />
      <EarStylePicker />
      <EarShapeEditor />
      <Group>
        <GroupSliders group="ears" only={EAR_SIZE_KEYS} />
      </Group>
      <More label="Exact values: lean, edge curves, notch">
        {EAR_HANDLE_KEYS.map((k) => (
          <ParamSlider key={k} k={k} />
        ))}
      </More>
    </>
  )
}

/** Ears › Placement: where they sit (shared) and how they tilt (per ear when they differ). */
export function EarPlacementTab() {
  return (
    <>
      <EarSidePicker />
      <Group>
        <GroupSliders group="ears" skip={[...EAR_SIZE_KEYS, ...EAR_WRAP_KEYS]} />
      </Group>
    </>
  )
}

/** Says when the wrap band is narrower than asked on an ear (so it keeps an inner ear). */
function EarWrapNote() {
  const params = useStore((s) => s.design.params)
  const earRight = useStore((s) => s.design.earRight)
  const note = useMemo(() => earWrapNote({ params, earRight }), [params, earRight])
  return note ? <p className="muted small">{note}</p> : null
}

/** Ears › Colour & fur. */
export function EarColourTab() {
  return (
    <>
      <Group title="Colours">
        <ColorFields keys={['earOuter', 'innerEar']} />
      </Group>
      <Group title="Back fur on the front">
        {EAR_WRAP_KEYS.map((k) => (
          <ParamSlider key={k} k={k} />
        ))}
        <EarWrapNote />
      </Group>
      <Group title="Fur">
        <EarFurSliders />
      </Group>
      <EarFluffGroup />
      <ClickTip>Click an ear in the 3D view to change its colour and pile there, or paint it with the Paint tool.</ClickTip>
    </>
  )
}

/** Ears › Colour & fur › Ear fluff: an optional tuft of long fur in each ear. */
function EarFluffGroup() {
  const fluff = useStore((s) => s.design.earFluff)
  const innerEar = useStore((s) => s.design.colors.innerEar)
  const setEarFluff = useStore((s) => s.setEarFluff)
  const checkpoint = useStore((s) => s.checkpoint)
  const def = defaultEarFluff()
  const change = (k: Partial<EarFluff>) => {
    checkpoint()
    setEarFluff(k)
  }
  const slider = (key: 'pile' | 'size', label: string, display: string, hint: string) => (
    <Slider
      label={label}
      value={fluff[key]}
      min={EAR_FLUFF_LIMITS[key].min}
      max={EAR_FLUFF_LIMITS[key].max}
      step={EAR_FLUFF_LIMITS[key].step}
      display={display}
      hint={hint}
      onStart={checkpoint}
      onChange={(v) => setEarFluff({ [key]: v })}
      onReset={() => change({ [key]: def[key] })}
    />
  )
  return (
    <Group title="Ear fluff">
      <Toggle label="Ear fluff" checked={fluff.enabled} onChange={(v) => change({ enabled: v })} />
      <p className="muted small">
        A tuft of long fur in each ear, in its own colour, growing from the base of the inner ear and spilling forward over it. It
        gets its own pattern pieces, and its line is marked on the inner ear.
      </p>
      {fluff.enabled && (
        <>
          <ColorField label="Fluff colour" value={fluff.color} onStart={checkpoint} onChange={(v) => setEarFluff({ color: v })} />
          {earFluffNote(fluff, innerEar) && <p className="muted small">{earFluffNote(fluff, innerEar)}</p>}
          {slider('pile', 'Pile', pileText(fluff.pile), 'Length of the fluff; it can be longer than the ear fur')}
          {slider('size', 'Size', `${Math.round(fluff.size * 100)}%`, 'How far up the inner ear the tuft reaches')}
        </>
      )}
    </Group>
  )
}

/** A grid of design colours. */
export function ColorFields({ keys }: { keys: (keyof DesignColors)[] }) {
  const colors = useStore((s) => s.design.colors)
  const features = useStore((s) => s.design.features)
  const setColor = useStore((s) => s.setColor)
  const checkpoint = useStore((s) => s.checkpoint)
  return (
    <div className="color-grid">
      {COLOR_FIELDS.filter((f) => keys.includes(f.key) && (!f.when || f.when(features))).map((f) => (
        <ColorField key={f.key} label={f.label} value={colors[f.key]} onStart={checkpoint} onChange={(v) => setColor(f.key, v)} />
      ))}
    </div>
  )
}

/** A short hint about clicking in the 3D view. */
export function ClickTip({ children }: { children: ReactNode }) {
  return <p className="pick-tip">{children}</p>
}

/**
 * Ear previews: bigger ears draw bigger, on a softened scale (so nubs are still
 * readable next to rabbit ears). The front is drawn as the 3D ear shows it: the
 * border of back fur round the inner ear, the tip marking and the ear fluff tuft.
 * Long fur draws as a fringe of hairs around the edge, a long inner ear pile as
 * hairs rising out of the inner ear, and the tuft's long fur as hairs spilling up.
 */
function EarPreviewDrawing({ style, look, wrap }: EarPreviewProps) {
  const params = { ...defaultParams(), ...style.shape, ...wrap }
  const ear = new EarModel(params)
  const zones = earWrap(params)
  const outline = ear.outline(32)
  const H = style.shape.earHeight
  const size = 50 * Math.pow(H / 240, 0.6)
  const k = size / H
  const X = (x: number) => 40 + x * k
  const Y = (y: number) => 62 - y * k
  const pts = (ring: [number, number][]) => ring.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')
  const screen = (w: number, s: number): [number, number] => {
    const [x, y] = flatPoint(ear, w, s)
    return [X(x), Y(y)]
  }
  const back = look.back
  const fluff = (style.fur.back ?? 0) * k
  const floof = (style.fur.inner ?? 0) * k
  const tuft = look.fluff?.enabled ? look.fluff : null
  // Roots spread over the lower inner ear (or the tuft), between `from` and `to` of its height.
  const roots = (span: (s: number) => [number, number], from: number, to: number, n: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const s = from + (to - from) * ((i * 0.618) % 1)
      const [l, r] = span(s)
      return screen(l + (r - l) * (0.12 + (0.76 * i) / n), s)
    })
  const tuftTop = tuft ? fluffTop(zones, tuft) : 0
  return (
    <svg viewBox="0 0 80 66" className="ear-preview" aria-hidden="true">
      {fluff > 0 && <path d={fringe(outline, X, Y, fluff)} stroke={back} strokeWidth="1.1" strokeLinecap="round" />}
      <polygon points={pts(outline)} fill={back} stroke={fluff > 0 ? back : 'rgba(0,0,0,0.25)'} strokeWidth="0.8" strokeLinejoin="round" />
      {flatFrontLayers(ear, zones, look)
        .filter((l) => l.zone !== 'back')
        .map((l, i) => (
          <polygon key={i} points={pts(l.ring)} fill={l.color} stroke={l.zone === 'fluff' ? 'rgba(0,0,0,0.2)' : 'none'} strokeWidth="0.5" />
        ))}
      {floof > 0 && (
        <path d={rising(roots((s) => zones.span(s), 0.05, 0.35 * zones.top, 10), floof)} stroke={lighter(look.inner, 0.35)} strokeWidth="1" strokeLinecap="round" opacity="0.95" />
      )}
      {tuft && tuftTop > 0.02 && (
        <path d={rising(roots((s) => fluffSpan(zones, tuft, s), 0.1 * tuftTop, 0.7 * tuftTop, 12), tuft.pile * k * 0.6)} stroke={tuft.color} strokeWidth="1.1" strokeLinecap="round" />
      )}
    </svg>
  )
}

type EarPreviewProps = { style: EarStyle; look: FrontLook; wrap: Pick<HeadParams, 'earWrap' | 'earWrapTip'> }

/** The picture only changes with the style, the band widths and the colours, not while other sliders move. */
const EarPreview = memo(
  EarPreviewDrawing,
  (a: EarPreviewProps, b: EarPreviewProps) =>
    a.style === b.style &&
    a.wrap.earWrap === b.wrap.earWrap &&
    a.wrap.earWrapTip === b.wrap.earWrapTip &&
    JSON.stringify(a.look) === JSON.stringify(b.look),
)

/** A hex colour blended toward white, as a CSS colour. */
function lighter(hex: string, amount: number): string {
  const [r, g, b] = tint(hex, amount)
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`
}

/** Hairs rising from their roots (screen points), fanning out from the ear's middle. */
function rising(roots: [number, number][], len: number): string {
  return roots
    .map(([x, y], i) => {
      const L = len * (0.7 + 0.3 * Math.abs(Math.cos(i * 1.7)))
      const lean = Math.max(-0.45, Math.min(0.45, (x - 40) / 12))
      return `M${x.toFixed(1)},${y.toFixed(1)}l${(lean * L).toFixed(1)},${(-L).toFixed(1)}`
    })
    .join('')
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

function EarStylePicker() {
  const design = useStore((s) => s.design)
  const checkpoint = useStore((s) => s.checkpoint)
  const editDesign = useStore((s) => s.editDesign)
  const earEdit = useStore((s) => s.earEdit)
  const side = design.earRight ? earEdit : 'left'
  const active = activeEarStyle(design, side)
  const look: FrontLook = { back: design.colors.earOuter, inner: design.colors.innerEar, tip: earTipLook(design, side), fluff: design.earFluff }
  const wrap = { earWrap: design.params.earWrap, earWrapTip: design.params.earWrapTip }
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
              editDesign((d) => applyEarStyle(d, st, side))
            }}
          >
            <EarPreview style={st} look={look} wrap={wrap} />
            <span>{st.name}</span>
          </button>
        ))}
      </div>
      <p className="muted small">
        Sets the {design.earRight ? `${side} ear's` : "ears'"} shape and the ear fur; where they sit and any notch stay the same.
        Fine-tune below.
      </p>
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
      {slider('back', 'Ear fur', 'Pile on the back of the ears and the border of back fur on the front (reset: same as the head)')}
      {slider('inner', 'Inner ear pile', 'Pile of the inner ear (reset: same as the head)')}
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

/** Start › Presets: the base style and the species presets, and a random variation. */
export function PresetsTab() {
  const loadDesign = useStore((s) => s.loadDesign)
  const currentPreset = useStore((s) => s.design.presetId)
  const currentStyle = useStore((s) => s.design.baseStyle)
  const showToast = useStore((s) => s.showToast)
  const randomize = useStore((s) => s.randomize)
  const [style, setStyleState] = useState<BaseStyle>(loadBaseStyle)
  const setStyle = (s: BaseStyle) => {
    setStyleState(s)
    saveBaseStyle(s)
  }

  return (
    <>
      <Group>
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
      </Group>
      <Group title="Random variation">
        <button type="button" className="btn wide" onClick={randomize}>
          🎲 Randomise the shape
        </button>
        <p className="muted small">Nudges every shape setting a little around the current design.</p>
      </Group>
    </>
  )
}

/** Start › Saved: designs saved in this browser. */
export function SavedTab() {
  const loadDesign = useStore((s) => s.loadDesign)
  const savedId = useStore((s) => s.savedId)
  const showToast = useStore((s) => s.showToast)
  // Saved designs live in local storage: re-read them after a save (savedId) or a delete.
  const [deletes, setDeletes] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const saved = useMemo(() => readSaved(), [savedId, deletes])
  return (
    <>
      <Group>
        {saved.length === 0 && <p className="muted small">Nothing saved yet. Use “Save” in the top bar.</p>}
        <p className="muted small">Designs are saved in this browser. Use File › Export to keep a copy or move a design to another computer.</p>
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
      </Group>
    </>
  )
}

const EYE_STYLE_HINT: Record<EyeStyle, string> = {
  flat: 'Printed on rigid flat sheet. The head is shaped flat around each eye so it sits flush.',
  domed: 'A clear dome that follows the curve of the head.',
  followMe: 'A flat eye set back in a printed socket: the pupil seems to follow the viewer.',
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

/** Head › Base: foam or a 3D printed shell. */
export function BaseTab() {
  const f = useStore((s) => s.design.features)
  const setFeatures = useStore((s) => s.setFeatures)
  return (
    <Group>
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
          : 'The 3D print page offers the base as STL files split to fit your printer. Fur is sewn over the printed shell.'}
      </p>
      {f.baseType === 'foam' && <ParamSlider k="foamThickness" />}
    </Group>
  )
}

/** Muzzle › Mouth: moving jaw, teeth and tongue, with only the settings that apply. */
export function MouthTab() {
  const f = useStore((s) => s.design.features)
  const setFeatures = useStore((s) => s.setFeatures)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const show: ParamKey[] = ['mouthCornerOffset', 'philtrumLength', 'lipCurve', 'lipWidth', 'lipPuff']
  if (f.movingJaw) show.push('mouthDepth', 'jawHingeBack')
  if (f.teeth === 'full') show.push('toothSize')
  if (f.teeth !== 'none') show.push('fangSize')
  if (f.tongue) show.push('tongueLength', 'tongueWidth')
  return (
    <>
      <Group>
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
      </Group>
      <Group>
        <GroupSliders group="mouth" only={show} />
      </Group>
      {(f.movingJaw || f.teeth !== 'none') && (
        <Group title="Colours">
          <ColorFields keys={['mouth', 'tongue', 'teeth']} />
        </Group>
      )}
    </>
  )
}

/** Muzzle › Nose. */
export function NoseTab() {
  return (
    <>
      <Group>
        <GroupSliders group="nose" />
      </Group>
      <Group title="Colour">
        <ColorFields keys={['nose']} />
      </Group>
    </>
  )
}

/** Eyes › Look: the kind of eye, the iris and the colours. */
export function EyeLookTab() {
  const f = useStore((s) => s.design.features)
  const setFeatures = useStore((s) => s.setFeatures)
  return (
    <>
      <Group>
        <Choice
          label="Eye style"
          value={f.eyeStyle}
          options={[
            { value: 'flat', label: 'Flat', title: EYE_STYLE_HINT.flat },
            { value: 'domed', label: 'Domed', title: EYE_STYLE_HINT.domed },
            { value: 'followMe', label: 'Follow-me', title: EYE_STYLE_HINT.followMe },
          ]}
          onChange={(v) => setFeatures({ eyeStyle: v })}
        />
        <p className="muted small">{EYE_STYLE_HINT[f.eyeStyle]}</p>
        {f.eyeStyle === 'followMe' && <ParamSlider k="followMeDepth" />}
        <ParamSlider k="irisSize" />
      </Group>
      <Group title="Colours">
        <Toggle label="Different colour per eye" checked={f.heterochromia} onChange={(v) => setFeatures({ heterochromia: v })} />
        <ColorFields keys={['iris', 'irisRight', 'sclera', 'pupil', 'eyeSocket']} />
      </Group>
      <ClickTip>Click an eye in the 3D view to colour its iris, pupil or white there.</ClickTip>
    </>
  )
}

/** Hair & neck › Fur neck. */
export function NeckTab() {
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
    <Group>
      <Toggle label="Fur neck" checked={skirt.enabled} onChange={(v) => change({ enabled: v })} />
      <p className="muted small">
        Fur sewn to the neck opening that covers your neck and runs down onto the shoulders, chest and back. It is shaped
        to the wearer (set in the Fit tab), and the pattern adds its pieces.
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
    </Group>
  )
}

/** Top view of the head (front to the left) with a hair style's outline and comb. */
function HairPreview({ style, hair, head, color }: { style: HairStyleDef; hair: HairPuff; head: string; color: string }) {
  const h: HairPuff = { ...hair, ...hairStyleSettings(style.id), size: 1, width: 1, offset: 0 }
  const pts = hairOutline(h)
  const outline = pts.map(([s, w], i) => `${i ? 'L' : 'M'}${s.toFixed(1)},${w.toFixed(1)}`).join('') + 'Z'
  // comb strokes on a few rings inside the outline
  let strokes = ''
  const [cs] = pts.reduce(([a], [s]) => [a + s / pts.length], [0])
  for (const k of [0.35, 0.75])
    for (let i = 0; i < pts.length; i += 8) {
      const s = cs + (pts[i][0] - cs) * k
      const w = pts[i][1] * k
      const [ds, dw] = hairComb(h, s, w)
      const L = 7 + 14 * (1 - style.lift)
      strokes += `M${s.toFixed(1)},${w.toFixed(1)}l${(ds * L).toFixed(1)},${(dw * L).toFixed(1)}`
    }
  return (
    <svg className="ear-preview" viewBox="-85 -95 330 190" aria-hidden="true">
      <ellipse cx="80" cy="0" rx="155" ry="82" fill={head} stroke="#0003" />
      <path d={outline} fill={color} stroke="#0006" strokeWidth={2} />
      <path d={strokes} stroke="#0008" strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Hair & neck › Hair. */
/** The Hair tab: hair built from locks (a preset, how messy, length, lift, pile, colour, base patch) or a hair puff. */
export function HairTab({ model }: { model: HeadModel }) {
  const hair = useStore((s) => s.design.hair)
  const switchHairKind = useStore((s) => s.switchHairKind)
  const kind = hair.kind === 'locks' ? 'locks' : 'puff'
  const toKind = (k: 'locks' | 'puff') =>
    switchHairKind(k, () =>
      k === 'locks'
        ? { ...hairLocksPreset('messy', 1, scalpLayout(model)), color: hair.color }
        : { ...sanitizePuff({}), enabled: true, color: hair.color },
    )
  return (
    <>
      <Choice
        label="Hair built as"
        value={kind}
        options={[
          { value: 'locks', label: 'Locks', title: 'Separate locks of long fur, each sewn on by its root: messy, spiky, bangs' },
          { value: 'puff', label: 'Puff', title: 'One patch of long fur sewn on top of the head' },
        ]}
        onChange={toKind}
      />
      {hair.kind === 'locks' ? <HairLocksPanel hair={hair} model={model} /> : <HairPuffPanel hair={hair} />}
    </>
  )
}

/** Hair built from locks: the preset, how messy, the length, lift and pile of every lock, colour and the base patch. */
function HairLocksPanel({ hair, model }: { hair: HairLocks; model: HeadModel }) {
  const base = useStore((s) => s.design.colors.base)
  const setHairLocks = useStore((s) => s.setHairLocks)
  const replaceHair = useStore((s) => s.replaceHair)
  const checkpoint = useStore((s) => s.checkpoint)
  const change = (k: Partial<Omit<HairLocks, 'kind'>>) => {
    checkpoint()
    setHairLocks(k)
  }
  const L = HAIR_LOCKS_LIMITS
  // a reset goes back to the style's own setting (your own locks: Messy's)
  const def = lockPresetDef(hair.preset === 'custom' ? 'messy' : hair.preset)
  const layers = new Set(hair.locks.map((l) => l.layer)).size
  const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`
  return (
    <>
      <Group>
        <Toggle label="Hair locks" checked={hair.enabled} onChange={(v) => change({ enabled: v })} />
        <p className="muted small">
          Separate locks of long fur, each sewn into the head fur by its root, in layers from the back of the head to the
          front. Click a lock in the 3D view to change it on its own.
        </p>
      </Group>
      {hair.enabled && (
        <>
          <Group title="Style">
            <div className="ear-grid">
              {LOCK_PRESET_DEFS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ear-card ${hair.preset === p.id ? 'active' : ''}`}
                  title={p.description}
                  onClick={() =>
                    replaceHair({
                      ...hairLocksPreset(p.id, hair.seed, scalpLayout(model)),
                      color: hair.color,
                      length: hair.length,
                      lift: hair.lift,
                      base: hair.base,
                    })
                  }
                >
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <p className="muted small">
              {hair.preset === 'custom' ? 'Your own locks' : LOCK_PRESET_DEFS.find((p) => p.id === hair.preset)?.description}:{' '}
              {hair.locks.length} {hair.locks.length === 1 ? 'lock' : 'locks'} in {layers} {layers === 1 ? 'layer' : 'layers'}
              {hair.locks.some((l) => l.mirror) ? ' (mirrored locks count once)' : ''}. A style also sets the pile and how messy.
            </p>
          </Group>
          <Group title="Messy">
            <Slider
              label="Messiness"
              value={hair.messiness}
              min={L.messiness.min}
              max={L.messiness.max}
              step={L.messiness.step}
              display={`${Math.round(hair.messiness * 100)}%`}
              hint="How far each lock strays from its set direction, length, lift and curl"
              onStart={checkpoint}
              onChange={(v) => setHairLocks({ messiness: v })}
              onReset={() => change({ messiness: def.messiness })}
            />
            <div className="fill-row">
              <label className="muted small seed-field" title="Type a number to get that mess again">
                Mess no.
                <SeedInput value={hair.seed} max={L.seed.max} onChange={(v) => change({ seed: v })} />
              </label>
              <button
                type="button"
                className="btn"
                title="Mess the locks up another way (the same settings, a new seed)"
                onClick={() => change({ seed: 1 + Math.floor(Math.random() * L.seed.max) })}
              >
                Shuffle
              </button>
            </div>
          </Group>
          <Group title="All locks">
            <Slider
              label="Length"
              value={hair.length}
              min={L.length.min}
              max={L.length.max}
              step={L.length.step}
              display={`${Math.round(hair.length * 100)}%`}
              hint="Makes every lock longer or shorter"
              onStart={checkpoint}
              onChange={(v) => setHairLocks({ length: v })}
              onReset={() => change({ length: 1 })}
            />
            <Slider
              label="Lift"
              value={hair.lift}
              min={L.lift.min}
              max={L.lift.max}
              step={L.lift.step}
              display={pct(hair.lift)}
              hint="Stands every lock up from the head (+) or lays it down (−)"
              onStart={checkpoint}
              onChange={(v) => setHairLocks({ lift: v })}
              onReset={() => change({ lift: 0 })}
            />
            <Slider
              label="Pile"
              value={hair.pile}
              min={L.pile.min}
              max={L.pile.max}
              step={L.pile.step}
              display={pileText(hair.pile)}
              hint="Length of the long fur the locks are cut from"
              onStart={checkpoint}
              onChange={(v) => setHairLocks({ pile: v })}
              onReset={() => change({ pile: def.pile })}
            />
            <Toggle label="Same colour as the head" checked={hair.color === null} onChange={(v) => change({ color: v ? null : base })} />
            {hair.color !== null && <ColorField label="Hair colour" value={hair.color} onStart={checkpoint} onChange={(v) => setHairLocks({ color: v })} />}
          </Group>
          <Group title="Base patch">
            <Toggle label="Fur patch under the roots" checked={hair.base.enabled} onChange={(v) => change({ base: { ...hair.base, enabled: v } })} />
            <p className="muted small">A patch of the hair fur sewn under the locks, so no head fur shows between their roots.</p>
          </Group>
        </>
      )}
    </>
  )
}

/** A whole number typed in, taken on Enter or when the field is left (a cleared or junk entry goes back). */
function SeedInput({ value, max, onChange }: { value: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  const take = () => {
    const v = text === null || text === '' ? NaN : parseInt(text, 10)
    if (Number.isFinite(v) && v !== value) onChange(Math.min(max, Math.max(0, v)))
    setText(null)
  }
  return (
    <input
      className="marking-name seed-input"
      inputMode="numeric"
      aria-label="Mess number"
      value={text ?? String(value)}
      onChange={(e) => setText(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
      onBlur={take}
      onKeyDown={(e) => {
        if (e.key === 'Enter') take()
        if (e.key === 'Escape') setText(null)
      }}
    />
  )
}

/** The hair puff's settings. */
function HairPuffPanel({ hair }: { hair: HairPuff }) {
  const base = useStore((s) => s.design.colors.base)
  const setHair = useStore((s) => s.setHair)
  const checkpoint = useStore((s) => s.checkpoint)
  const change = (k: Partial<HairPuff>) => {
    checkpoint()
    setHair(k)
  }
  const color = hair.color ?? base
  const slider = (key: 'size' | 'width' | 'offset' | 'pile' | 'puff' | 'lift', label: string, display: string, hint: string, reset: number) => (
    <Slider
      label={label}
      value={hair[key]}
      min={HAIR_LIMITS[key].min}
      max={HAIR_LIMITS[key].max}
      step={HAIR_LIMITS[key].step}
      display={display}
      hint={hint}
      onStart={checkpoint}
      onChange={(v) => setHair({ [key]: v })}
      onReset={() => change({ [key]: reset })}
    />
  )
  const preset = hairStyleSettings(hair.style)
  return (
    <Group>
      <Toggle label="Hair puff" checked={hair.enabled} onChange={(v) => change({ enabled: v })} />
      <p className="muted small">
        A patch of long fur sewn on top of the head fur, like a tuft, fringe or mohawk. It gets its own pattern piece, and
        the hair line is marked on the head pieces under it.
      </p>
      {hair.enabled && (
        <>
          <span className="choice-label">Style</span>
          <div className="ear-grid">
            {HAIR_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`ear-card ${hair.style === st.id ? 'active' : ''}`}
                title={st.description}
                onClick={() => change(hairStyleSettings(st.id))}
              >
                <HairPreview style={st} hair={hair} head={base} color={color} />
                <span>{st.name}</span>
              </button>
            ))}
          </div>
          <p className="muted small">A style also sets the pile, puff and lift below.</p>
          {hair.style === 'swept' && (
            <Choice
              label="Swept to the"
              value={hair.side}
              options={[
                { value: 'left', label: 'Left', title: "The character's left" },
                { value: 'right', label: 'Right', title: "The character's right" },
              ]}
              onChange={(v) => change({ side: v })}
            />
          )}
          {slider('size', 'Size', `${Math.round(hair.size * 100)}%`, 'Scales the whole patch', 1)}
          {slider('width', 'Width', `${Math.round(hair.width * 100)}%`, 'Makes the patch wider or narrower across the head', 1)}
          {slider('offset', 'Forward / back', `${hair.offset > 0 ? '+' : ''}${Math.round(hair.offset)} mm`, 'Moves it toward the forehead (−) or the back of the head (+)', 0)}
          {slider('pile', 'Pile', pileText(hair.pile), 'Length of the hair fur; it can be longer than the head fur', preset.pile)}
          {slider('puff', 'Puff', hair.puff < 1 ? 'Flat' : `${Math.round(hair.puff)} mm`, 'Height of the stuffing under the hair; a puffy patch is cut bigger and may be cut in gores', preset.puff)}
          {slider('lift', 'Stand up', `${Math.round(hair.lift * 100)}%`, 'How much the fur stands up instead of lying along its comb (brush it up when sewn)', preset.lift)}
          <Toggle label="Same colour as the head" checked={hair.color === null} onChange={(v) => change({ color: v ? null : base })} />
          {hair.color !== null && <ColorField label="Hair colour" value={hair.color} onStart={checkpoint} onChange={(v) => setHair({ color: v })} />}
        </>
      )}
    </Group>
  )
}

/** Side view of the head (face to the left) with a cheek fluff style's outline and comb. */
function CheekFluffPreview({ style, fluff, head, color }: { style: CheekFluffStyleDef; fluff: CheekFluff; head: string; color: string }) {
  const f: CheekFluff = { ...fluff, ...cheekFluffStyleSettings(style.id), size: 1, length: 1, height: 0, offset: 0 }
  const pts = cheekFluffOutline(f)
  const outline = pts.map(([s, w], i) => `${i ? 'L' : 'M'}${s.toFixed(1)},${w.toFixed(1)}`).join('') + 'Z'
  let strokes = ''
  const cs = style.center[0]
  const cw = style.center[1]
  for (const k of [0.35, 0.75])
    for (let i = 0; i < pts.length; i += 10) {
      const s = cs + (pts[i][0] - cs) * k
      const w = cw + (pts[i][1] - cw) * k
      const [ds, dw] = cheekFluffComb(f, s, w)
      const L = 7 + 14 * (1 - style.lift)
      strokes += `M${s.toFixed(1)},${w.toFixed(1)}l${(ds * L).toFixed(1)},${(dw * L).toFixed(1)}`
    }
  return (
    <svg className="ear-preview" viewBox="-105 -100 245 190" aria-hidden="true">
      <ellipse cx="60" cy="-40" rx="150" ry="125" fill={head} stroke="#0003" />
      <path d="M-86,-30 Q-140,-10 -120,40 L-60,62 Q20,90 60,85 L60,120 L-140,120 L-140,-30 Z" fill="#0000" />
      <path d="M-86,-40 Q-150,-25 -132,20 Q-110,48 -70,52" fill={head} stroke="#0003" />
      <circle cx="-45" cy="-58" r="17" fill="#fff" stroke="#0005" strokeWidth={2} />
      <path d={outline} fill={color} stroke="#0006" strokeWidth={2} />
      <path d={strokes} stroke="#0008" strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Head › Cheeks: long-fur patches sewn over the cheeks. */
export function CheekFluffGroup() {
  const fluff = useStore((s) => s.design.cheekFluff)
  const base = useStore((s) => s.design.colors.base)
  const setCheekFluff = useStore((s) => s.setCheekFluff)
  const checkpoint = useStore((s) => s.checkpoint)
  const change = (k: Partial<CheekFluff>) => {
    checkpoint()
    setCheekFluff(k)
  }
  const color = fluff.color ?? base
  type Key = 'size' | 'length' | 'height' | 'offset' | 'pile' | 'puff' | 'lift'
  const slider = (key: Key, label: string, display: string, hint: string, reset: number) => (
    <Slider
      label={label}
      value={fluff[key]}
      min={CHEEK_FLUFF_LIMITS[key].min}
      max={CHEEK_FLUFF_LIMITS[key].max}
      step={CHEEK_FLUFF_LIMITS[key].step}
      display={display}
      hint={hint}
      onStart={checkpoint}
      onChange={(v) => setCheekFluff({ [key]: v })}
      onReset={() => change({ [key]: reset })}
    />
  )
  const preset = cheekFluffStyleSettings(fluff.style)
  const mm = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)} mm`
  return (
    <Group title="Cheek fluff">
      <Toggle label="Cheek fluff" checked={fluff.enabled} onChange={(v) => change({ enabled: v })} />
      <p className="muted small">
        Long fur sewn over both cheeks, on top of the head fur. It gets its own pattern pieces (a mirror pair), and the fluff
        line is marked on the head pieces under it.
      </p>
      {fluff.enabled && (
        <>
          <span className="choice-label">Style</span>
          <div className="ear-grid">
            {CHEEK_FLUFF_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`ear-card ${fluff.style === st.id ? 'active' : ''}`}
                title={st.description}
                onClick={() => change(cheekFluffStyleSettings(st.id))}
              >
                <CheekFluffPreview style={st} fluff={fluff} head={base} color={color} />
                <span>{st.name}</span>
              </button>
            ))}
          </div>
          <p className="muted small">A style also sets the pile, puff and stand-out below.</p>
          {slider('pile', 'Pile', pileText(fluff.pile), 'Length of the fluff; it can be longer than the head fur', preset.pile)}
          {slider('size', 'Size', `${Math.round(fluff.size * 100)}%`, 'Scales both patches', 1)}
          {slider('length', 'Length', `${Math.round(fluff.length * 100)}%`, 'Stretches the patches toward the back of the head', 1)}
          {slider('lift', 'Stand out', `${Math.round(fluff.lift * 100)}%`, 'How much the fur stands out from the head instead of lying back (brush it out when sewn)', preset.lift)}
          <More label="More: position, puff">
            {slider('height', 'Up / down', mm(fluff.height), 'Moves the patches up toward the eyes (+) or down toward the jaw (−)', 0)}
            {slider('offset', 'Forward / back', mm(fluff.offset), 'Moves the patches toward the muzzle (−) or the ears (+)', 0)}
            {slider('puff', 'Puff', fluff.puff < 1 ? 'Flat' : `${Math.round(fluff.puff)} mm`, 'Height of the stuffing under the fluff; a puffy patch is cut bigger and may be cut in two', preset.puff)}
          </More>
          <Toggle label="Same colour as the head" checked={fluff.color === null} onChange={(v) => change({ color: v ? null : '#f4efe6' })} />
          {fluff.color !== null && <ColorField label="Fluff colour" value={fluff.color} onStart={checkpoint} onChange={(v) => setCheekFluff({ color: v })} />}
        </>
      )}
    </Group>
  )
}

/** Colour & fur › Base fur: the head's main colour, pile and trim. */
export function BaseFurTab() {
  const checkpoint = useStore((s) => s.checkpoint)
  const fur = useStore((s) => s.design.fur)
  const setFur = useStore((s) => s.setFur)
  const setTool = useStore((s) => s.setTool)
  return (
    <>
      <Group title="Main fur">
        <ColorFields keys={['base']} />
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
      </Group>
      <Group title="Colour one piece">
        <p className="muted small">
          Click any piece of the head in the 3D view to set its colour and pile, or pick the Paint tool and click the pieces to fill.
          Draw a seam first to split a piece for more colours.
        </p>
        <button type="button" className="btn wide" onClick={() => setTool('paint')}>
          🪣 Paint pieces
        </button>
      </Group>
    </>
  )
}

/** Colour & fur › Markings. */
export function MarkingsTab() {
  const markings = useStore((s) => s.design.markings)
  const checkpoint = useStore((s) => s.checkpoint)
  const updateMarking = useStore((s) => s.updateMarking)
  const removeMarking = useStore((s) => s.removeMarking)
  const moveMarking = useStore((s) => s.moveMarking)
  const addMarking = useStore((s) => s.addMarking)
  const fur = useStore((s) => s.design.fur)
  const [newType, setNewType] = useState<MarkingType>('mask')
  return (
    <>
      <Group>
        <p className="muted small">
          Every marking becomes its own fur piece in the pattern. Later markings sit on top of earlier ones.
        </p>
        {markings.map((m, i) => {
          const info = MARKING_INFO[m.type]
          return (
            <div key={m.id} data-marking={m.id} className={`marking ${m.enabled ? '' : 'disabled'}`}>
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
      </Group>
    </>
  )
}

/** Colour & fur › Pieces: pieces with their own colour or pile. */
export function PiecesTab({ regions }: { regions: HeadRegions | null }) {
  const fills = useStore((s) => s.design.furLayout.fills.length)
  const setTool = useStore((s) => s.setTool)
  return (
    <>
      {fills === 0 && (
        <Group>
          <p className="muted small">No piece has its own colour or pile yet.</p>
        </Group>
      )}
      <PieceColors regions={regions} />
      <Group>
        <button type="button" className="btn wide" onClick={() => setTool('paint')}>
          🪣 Paint pieces
        </button>
        <p className="muted small">Or click a piece in the 3D view to set its colour and pile.</p>
      </Group>
    </>
  )
}

/** Colour & fur › All colours: every colour of the design in one place. */
export function AllColoursTab() {
  return (
    <Group>
      <ColorFields keys={COLOR_FIELDS.map((f) => f.key)} />
    </Group>
  )
}



const mmIn = (mm: number) => `${Math.round(mm)} mm (${(mm / 25.4).toFixed(1)}")`
const mmText = (mm: number) => `${Math.round(mm)} mm`

/** Fit › Scale to fit. */
export function ScaleTab({ fit }: { fit: FitReport | null }) {
  const [target, setTarget] = useState(10)
  const [busy, setBusy] = useState(false)
  const checkpoint = useStore((s) => s.checkpoint)
  const editDesign = useStore((s) => s.editDesign)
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
      // The right ear's own sizes (when it has them) scale with the head.
      editDesign((d) => ({ ...d, params: r.params, earRight: d.earRight && scaleSizes(d.earRight, r.scale) }))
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
    <Group>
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
    </Group>
  )
}

const SIGHT_COLORS = ['#d9dce3', '#2e9e5b', '#e2a93b']

/**
 * The wearer's field of view, seen from behind their head: where they see out through
 * the eye openings with both eyes or one, where the head is in the way further out, and
 * where the foam blocks the view. The cross marks straight ahead.
 */
function VisionChart({ map }: { map: VisionMap }) {
  const W = map.yaws.length
  const step = map.yaws.length > 1 ? map.yaws[1] - map.yaws[0] : 1
  const x0 = map.yaws[0] - step / 2
  const y0 = -map.pitches[0] - step / 2
  const width = W * step
  const height = map.pitches.length * step
  const cells: { x: number; y: number; color: string; opacity: number }[] = []
  for (let j = 0; j < map.pitches.length; j++)
    for (let i = 0; i < W; i++) {
      const l = map.L[j * W + i]
      const r = map.R[j * W + i]
      if (l === 0 && r === 0) continue
      const clear = (l === 1 ? 1 : 0) + (r === 1 ? 1 : 0)
      // The wearer's left is on the left, as they see it.
      const x = -map.yaws[i] - step / 2
      const y = -map.pitches[j] - step / 2
      cells.push(clear ? { x, y, color: SIGHT_COLORS[1], opacity: clear === 2 ? 1 : 0.45 } : { x, y, color: SIGHT_COLORS[2], opacity: 0.8 })
    }
  return (
    <figure className="vision-chart">
      <svg viewBox={`${x0} ${y0} ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="The wearer's view through the eye openings">
        <rect x={x0} y={y0} width={width} height={height} fill={SIGHT_COLORS[0]} />
        {cells.map((c, i) => (
          <rect key={i} x={c.x} y={c.y} width={step + 0.05} height={step + 0.05} fill={c.color} fillOpacity={c.opacity} />
        ))}
        <line x1={x0} x2={x0 + width} y1={0} y2={0} stroke="#2b2b33" strokeOpacity={0.35} strokeWidth={0.6} />
        <line y1={y0} y2={y0 + height} x1={0} x2={0} stroke="#2b2b33" strokeOpacity={0.35} strokeWidth={0.6} />
      </svg>
      <figcaption className="muted small">
        <span className="swatch" style={{ background: SIGHT_COLORS[1] }} /> both eyes
        <span className="swatch" style={{ background: SIGHT_COLORS[1], opacity: 0.45 }} /> one eye
        <span className="swatch" style={{ background: SIGHT_COLORS[2] }} /> your own head in view
        <span className="swatch" style={{ background: SIGHT_COLORS[0] }} /> blocked · {map.yaws[map.yaws.length - 1] * 2}° × {map.pitches[0] * 2}°
      </figcaption>
    </figure>
  )
}

function visionHeadline(v: VisionReport): string {
  if (v.status === 'clear') return 'The wearer sees straight ahead through both eye openings.'
  if (v.status === 'one') return `Only the wearer’s ${v.lines.L.clear ? 'left' : 'right'} eye sees straight ahead.`
  return 'The wearer can’t see straight ahead through the eye openings.'
}

const ALIGN_MODES: { value: AlignMode | 'wearer'; label: string; title: string }[] = [
  {
    value: 'headroom',
    label: 'Head room',
    title: 'Make the head taller above the face so the wearer sits higher; the face keeps its shape and proportions',
  },
  { value: 'face', label: 'Face', title: 'Move the eyes, muzzle and cheeks together, so the face keeps its look' },
  { value: 'eyes', label: 'Eyes only', title: 'Move only the eye openings' },
  { value: 'wearer', label: 'Wearer', title: 'Move the wearer up or down inside the head instead (with padding)' },
]

/** Eyes › Vision: can the wearer see out, and lining the eyes up. */
export function VisionTab({ fit }: { fit: FitReport | null }) {
  const [mode, setMode] = useState<AlignMode | 'wearer'>('headroom')
  const [busy, setBusy] = useState(false)
  const checkpoint = useStore((s) => s.checkpoint)
  const setParams = useStore((s) => s.setParams)
  const updateMarking = useStore((s) => s.updateMarking)
  const showToast = useStore((s) => s.showToast)
  const v = fit?.vision
  const run = async () => {
    if (!v) return
    const before = useStore.getState().design
    if (mode === 'wearer') {
      const r = wearerOffsetForEyes(before.params, v)
      const dy = r.wearerOffsetY - before.params.wearerOffsetY
      if (Math.abs(dy) < 1) {
        showToast('The wearer’s eyes are already level with the eye openings.')
        return
      }
      checkpoint()
      setParams({ wearerOffsetY: r.wearerOffsetY })
      const parts = [`Moved the wearer ${dy > 0 ? 'up' : 'down'} ${mmText(Math.abs(dy))}.`]
      if (r.limited) parts.push('That is as far as the wearer offset goes.')
      parts.push(dy > 0 ? 'Check the fit: there may not be room above their head.' : 'Pad the top of the head to hold them there.')
      showToast(parts.join(' '))
      return
    }
    setBusy(true)
    try {
      const r = await findEyeAlignment(before, mode)
      if (useStore.getState().design.params !== before.params) {
        showToast('The head changed while lining up the eyes. Try again.')
        return
      }
      if (r.moved === 0 && r.spacing === 0 && r.taller === 0) {
        showToast(
          r.reached
            ? 'The eye openings are already lined up.'
            : r.mode === 'headroom' && v.offset.y < 0
              ? 'The eye openings are below your eyes, so more head room would not help. Line up by moving the face or the wearer instead.'
              : r.crowded
              ? 'The eyes can’t be lined up without pulling the openings onto the muzzle or into each other. Try smaller eyes, or move the wearer instead.'
              : 'Could not find a better place for the eye openings.',
        )
        return
      }
      checkpoint()
      const p = r.params
      setParams({
        eyeHeight: p.eyeHeight,
        eyeSpacing: p.eyeSpacing,
        muzzleVertical: p.muzzleVertical,
        cheekHeight: p.cheekHeight,
        headHeight: p.headHeight,
      })
      for (const b of r.blaze) updateMarking(b.id, { size: b.size })
      const what = r.mode === 'face' ? 'face' : 'eyes'
      const parts: string[] = []
      if (r.mode === 'headroom') {
        if (r.taller) parts.push(`Made the head ${mmText(r.taller)} taller above the face, so the wearer sits ${mmText(r.taller)} higher`)
      } else if (r.moved) parts.push(`Moved the ${what} ${r.moved < 0 ? 'down' : 'up'} ${mmText(Math.abs(r.moved))}`)
      if (r.spacing) parts.push(`${parts.length ? 'and set' : 'Set'} the eyes ${mmText(Math.abs(r.spacing))} ${r.spacing < 0 ? 'closer together' : 'further apart'}`)
      let msg = `${parts.join(' ')}.`
      if (r.blaze.length) {
        const was = before.markings.find((m) => m.id === r.blaze[0].id)?.size ?? r.blaze[0].size
        msg += ` The blaze ${r.blaze[0].size < was ? 'narrowed' : 'widened'} to keep its place between the eyes.`
      }
      if (mode === 'face' && r.mode === 'eyes') msg += ' Moving the whole face would have crowded the eyes onto the muzzle, so only the eyes moved.'
      msg += r.reached ? ' The wearer sees straight ahead now.' : ' The wearer still can’t see straight ahead; try larger eyes or moving the wearer.'
      if (r.limited) msg += ' A slider limit held it back.'
      showToast(msg)
    } catch (e) {
      showToast(`Could not line up the eyes: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Group>
      {!v && <p className="muted">Calculating…</p>}
      {v && (
        <div className="fit">
          <div className={`fit-status ${v.status === 'clear' ? 'ok' : v.status === 'one' ? 'tight' : 'collision'}`}>{visionHeadline(v)}</div>
          <dl>
            <dt>Eye openings</dt>
            <dd>
              {Math.abs(v.offset.y) < 3 ? 'level with your eyes' : `${mmText(Math.abs(v.offset.y))} ${v.offset.y > 0 ? 'above' : 'below'} your eyes (middle)`}
            </dd>
            <dt>Inner edges</dt>
            <dd>
              {!v.edges
                ? 'the openings don’t reach your eye height'
                : v.edges.inner > v.lines.L.from[0]
                  ? `${mmText(v.edges.inner - v.lines.L.from[0])} outside your eyes`
                  : `your eyes are ${mmText(v.lines.L.from[0] - v.edges.inner)} inside`}
            </dd>
            <dt>Clear view</dt>
            <dd>{v.field.horizontal ? `${v.field.horizontal}° wide · ${v.field.vertical}° tall` : 'none straight ahead'}</dd>
          </dl>
          <VisionChart map={v.map} />
          <Choice label="Line up by moving" value={mode} options={ALIGN_MODES} onChange={setMode} />
          <button type="button" className="btn primary scale-fit" disabled={busy} onClick={run}>
            {busy ? 'Lining up…' : 'Line up the eyes'}
          </button>
          <p className="muted small">
            Most heads let the wearer look out through the character’s eyes (mesh pupils or the inner corners), so the
            openings need to be in front of the wearer’s eyes. Realistic heads sometimes hide the vision elsewhere, such as
            in the mouth; this check only looks through the eye openings. “Head room” makes the head taller above the face
            so you sit higher in it, keeping the face in proportion; “Face” moves the face down to your eyes instead.
            Turn on “Wearer” to see the sight lines, or pick
            the “Eyes” camera to look out as the wearer. Undo (Ctrl+Z) puts the old shape back.
          </p>
        </div>
      )}
    </Group>
  )
}

/** Fit › Wearer: the wearer's measurements and where they sit. */
export function WearerTab() {
  const setView = useStore((s) => s.setView)
  const showWearer = useStore((s) => s.view.showWearer)
  return (
    <Group>
      <GroupSliders group="fit" />
      <Toggle label="Show the wearer in the 3D view" checked={showWearer} onChange={(v) => setView({ showWearer: v })} />
    </Group>
  )
}

/** Fit › Fit check. */
/** The size can fit while the wearer still can't see out: say so next to the fit result. */
function VisionNote({ status }: { status: 'one' | 'blocked' }) {
  const setCategory = useStore((s) => s.setCategory)
  return (
    <p className="fit-status tight">
      {status === 'one' ? 'But only one of the wearer’s eyes sees straight ahead.' : 'But the wearer can’t see straight ahead through the eyes.'}{' '}
      <button type="button" className="link" onClick={() => setCategory('eyes', 'vision')}>
        Eyes › Vision
      </button>
    </p>
  )
}

export function FitCheckTab({ fit }: { fit: FitReport | null }) {
  return (
    <>
      <Group>
        {!fit && <p className="muted">Calculating…</p>}
        {fit && (
          <div className="fit">
            <div className={`fit-status ${fit.status}`}>
              {fit.status === 'ok' && 'Fits: the wearer’s head clears the foam.'}
              {fit.status === 'tight' && `Tight: less than ${TIGHT} mm of room somewhere.`}
              {fit.status === 'collision' && 'Too small: the foam would press into the wearer’s head.'}
            </div>
            {fit.vision && fit.vision.status !== 'clear' && <VisionNote status={fit.vision.status} />}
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
                The fur around the eye openings is over {EYE_RIM_LIMIT} mm. Turn on “Trim muzzle &amp; eyes” (Colour &amp;
                fur › Base fur) or use a shorter pile there, or it will hang into your view.
              </p>
            )}
            <p className="muted small">
              Fur goes on the outside, so it does not change the inside fit. The size with fur assumes the fur lies at
              about {Math.round(FUR_LOFT * 100)}% of its pile length once combed.
            </p>
            <p className="muted small">
              Turn on “Wearer” under Show in the view toolbar to see a mannequin of your size inside the shell: its head turns amber
              where the foam is closer than {TIGHT} mm and red where it would press in. Adjust the head size (or use Scale to
              fit) or the wearer offsets until the check passes.
            </p>
          </div>
        )}
      </Group>
    </>
  )
}
