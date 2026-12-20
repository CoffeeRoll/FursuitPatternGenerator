import { useMemo, useSyncExternalStore } from 'react'
import type { HeadRegions } from '../model/regions'
import type { Design } from '../model/design'
import { pileText } from '../model/fur'
import { LOCK_BUILDS } from '../model/hairLocks'
import { applyPick, describePick, LOCK_BUILD_NAMES, type PickChange } from '../model/picking'
import { lockLabel } from '../pattern/partPieces'
import { drawnLengths, subscribeDrawnLengths } from '../render/lockGeometry'
import { useStore } from '../state/store'
import { Choice, Slider, Toggle } from './Controls'

/** The colours already used on the head (or the eyes), to reuse with one click. */
function palette(d: Design, eye: boolean): string[] {
  const out: string[] = eye ? [d.colors.sclera, d.colors.iris, ...(d.features.heterochromia ? [d.colors.irisRight] : []), d.colors.pupil] : []
  out.push(d.colors.base)
  for (const m of d.markings) if (m.enabled) out.push(m.color)
  for (const f of d.furLayout.fills) if (f.color) out.push(f.color)
  out.push(d.colors.earOuter, d.colors.innerEar)
  if (d.earFluff.enabled) out.push(d.earFluff.color)
  if (d.hair.enabled && d.hair.color) out.push(d.hair.color)
  if (d.hair.kind === 'locks' && d.hair.enabled) for (const l of d.hair.locks) if (l.color) out.push(l.color)
  if (d.cheekFluff.enabled && d.cheekFluff.color) out.push(d.cheekFluff.color)
  if (d.skirt.enabled) {
    if (d.skirt.color) out.push(d.skirt.color)
    if (d.skirt.throat) out.push(d.skirt.throat)
  }
  const seen = new Set<string>()
  return out.filter((c) => {
    const k = c.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  }).slice(0, 10)
}

/**
 * Colour and pile of the part of the head that was clicked in the 3D view: a fur piece, an
 * ear, the hair (or one lock of it, with its length and build), the neck, the nose or an eye.
 */
export function PickCard({ regions, below }: { regions: HeadRegions | null; below: boolean }) {
  const pick = useStore((s) => s.pick)
  const design = useStore((s) => s.design)
  const setPick = useStore((s) => s.setPick)
  const checkpoint = useStore((s) => s.checkpoint)
  const editDesign = useStore((s) => s.editDesign)
  const category = useStore((s) => s.category)
  const setCategory = useStore((s) => s.setCategory)
  const drawn = useSyncExternalStore(subscribeDrawnLengths, drawnLengths)
  const info = useMemo(
    () => (pick ? describePick(design, regions, pick.target, pick.scope, (id) => drawn.get(id), (id) => lockLabel(design, id)) : null),
    [pick, design, regions, drawn],
  )
  const eye = pick?.target.kind === 'eye'
  const swatches = useMemo(() => palette(design, eye), [design, eye])
  if (!pick || !info) return null

  const target = pick.target
  const change = (c: PickChange) => editDesign((d) => applyPick(d, regions, pick.target, info.scope, c))
  const once = (c: PickChange) => {
    checkpoint()
    change(c)
  }

  return (
    <div className={`pick-card${below ? ' below' : ''}`} role="dialog" aria-label={info.pile ? `${info.title} colour and pile` : `${info.title} colour`}>
      <div className="pick-head">
        <strong>{info.title}</strong>
        <button type="button" className="icon-btn" title="Close (Esc)" onClick={() => setPick(null)}>
          ✕
        </button>
      </div>
      {info.scopes.length > 1 && info.scope && (
        <Choice
          label="Change"
          value={info.scope}
          options={info.scopes.map((s) => ({ ...s, title: s.label }))}
          onChange={(scope) => setPick({ ...pick, scope })}
        />
      )}
      {info.parts && target.kind === 'eye' && (
        <Choice
          label="Colour of"
          value={info.parts.some((p) => p.value === target.part) ? target.part : info.parts[0].value}
          options={info.parts.map((p) => ({ ...p, title: p.label }))}
          onChange={(part) => setPick({ ...pick, target: { ...target, part } })}
        />
      )}
      <p className="muted small">{info.detail}</p>
      {info.perEye !== undefined && target.kind === 'eye' && (
        <Toggle
          label="Different colour per eye"
          checked={info.perEye}
          onChange={(perEye) => {
            once({ perEye })
            // The iris is what differs: show it, ready to change this eye's.
            if (perEye) setPick({ ...pick, target: { ...target, part: 'iris' } })
          }}
        />
      )}
      {info.mirror !== null && <Toggle label="Both sides (mirrored)" checked={info.mirror} onChange={(mirror) => once({ mirror })} />}
      <div className="pick-color">
        <input type="color" value={info.color} aria-label="Colour" onPointerDown={checkpoint} onChange={(e) => change({ color: e.target.value })} />
        <div className="pick-swatches">
          {swatches.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch${c.toLowerCase() === info.color.toLowerCase() ? ' active' : ''}`}
              style={{ background: c }}
              title={c}
              aria-label={`Use ${c}`}
              onClick={() => once({ color: c })}
            />
          ))}
        </div>
      </div>
      {info.pile && (
        <>
          <Slider
            label="Pile length"
            value={info.pile.value}
            min={info.pile.min}
            max={info.pile.max}
            step={info.pile.step}
            display={info.pile.inherited && info.pile.defaultLabel ? `${info.pile.value} mm · ${info.pile.defaultLabel.toLowerCase()}` : pileText(info.pile.value)}
            onStart={checkpoint}
            onChange={(v) => change({ pile: v })}
          />
          {!info.pile.inherited && info.pile.defaultLabel && (
            <button type="button" className="link-btn" onClick={() => once({ pile: null })}>
              Use the {info.pile.defaultLabel.toLowerCase()}
            </button>
          )}
        </>
      )}
      {info.lock && (
        <>
          <Slider
            label="Lock length"
            value={info.lock.length}
            min={info.lock.min}
            max={info.lock.max}
            step={info.lock.step}
            display={
              info.lock.shown !== info.lock.length
                ? `${info.lock.length} mm (${info.lock.shown} mm as shown${info.lock.shortened ? ': an ear is in the way' : ''})`
                : `${info.lock.length} mm`
            }
            onStart={checkpoint}
            onChange={(v) => change({ length: v })}
          />
          <Choice
            label="Build"
            value={info.lock.build}
            options={LOCK_BUILDS.map((b) => ({ value: b, label: LOCK_BUILD_NAMES[b], title: LOCK_BUILD_NAMES[b] }))}
            onChange={(build) => once({ build })}
          />
        </>
      )}
      {info.reset && (
        <button type="button" className="btn" onClick={() => once({ reset: true })}>
          {info.reset}
        </button>
      )}
      {info.lock && category !== 'hair' && (
        <button type="button" className="btn" onClick={() => setCategory('hair')}>
          Open the Hair tab
        </button>
      )}
    </div>
  )
}
