import { useId, useRef, useState, type ReactNode } from 'react'
import type { ParamDef } from '../model/params'
import { useCoarsePointer } from '../hooks/useLayoutMode'
import { selectedTitle, sliderTouchInput, sliderTouchMove, sliderTouchStart, type SliderTouch } from '../viewTools'

export function formatValue(def: Pick<ParamDef, 'unit' | 'step'>, value: number): string {
  if (def.unit === 'mm') return `${Math.round(value)} mm`
  if (def.unit === 'deg') return `${value.toFixed(def.step < 1 ? 1 : 0)}°`
  return value.toFixed(2)
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  hint,
  howTo,
  onStart,
  onChange,
  onReset,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  hint?: string
  /** How to measure it (a body measurement): shown under the slider from an ⓘ next to the label. */
  howTo?: ReactNode
  onStart?: () => void
  onChange: (v: number) => void
  onReset?: () => void
}) {
  const pct = ((value - min) / (max - min)) * 100
  // With a finger: a reset button and a hint toggle stand in for the double-click and the hover tooltip.
  const coarse = useCoarsePointer()
  const [hintOpen, setHintOpen] = useState(false)
  const [howToOpen, setHowToOpen] = useState(false)
  const howToId = useId()
  // A finger that lands on the slider may only be scrolling the panel: the value follows it (and the undo checkpoint
  // is taken) once it moves sideways, so a vertical swipe scrolls without the thumb jumping to where it landed.
  const touch = useRef<SliderTouch | null>(null)
  const valueEl = (
    <span className="slider-value" onDoubleClick={onReset} title={onReset ? 'Double-click to reset' : undefined}>
      {display}
    </span>
  )
  const slider = (
    <label className="slider" title={hint}>
      <span className="slider-head">
        {howTo ? (
          <span className="slider-label has-howto">
            {label}
            <button
              type="button"
              className="howto-toggle"
              aria-label={`How to measure your ${label.toLowerCase()}`}
              aria-expanded={howToOpen}
              aria-controls={howToId}
              title="How to measure"
              onClick={(e) => {
                e.preventDefault()
                setHowToOpen((o) => !o)
              }}
            >
              <span aria-hidden="true">i</span>
            </button>
          </span>
        ) : coarse && hint ? (
          <span className="slider-label">
            {label}
            <button
              type="button"
              className="hint-toggle"
              aria-label={`About ${label}`}
              aria-expanded={hintOpen}
              onClick={(e) => {
                e.preventDefault()
                setHintOpen((o) => !o)
              }}
            >
              ⓘ
            </button>
          </span>
        ) : (
          <span className="slider-label">{label}</span>
        )}
        {coarse && onReset ? (
          <span className="slider-end">
            {valueEl}
            <button
              type="button"
              className="slider-reset"
              aria-label={`Reset ${label} to default`}
              onClick={(e) => {
                e.preventDefault()
                onReset()
              }}
            >
              ↺
            </button>
          </span>
        ) : (
          valueEl
        )}
      </span>
      {coarse && hint && hintOpen && !howTo ? <span className="slider-hint">{hint}</span> : null}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--pct' as string]: `${pct}%` }}
        aria-label={coarse ? label : undefined}
        onPointerDown={(e) => {
          touch.current = e.pointerType === 'touch' ? sliderTouchStart(e.clientX, e.clientY) : null
          if (!touch.current) onStart?.()
        }}
        onPointerMove={(e) => {
          if (touch.current && sliderTouchMove(touch.current, e.clientX, e.clientY)) onStart?.()
        }}
        onPointerUp={() => (touch.current = null)}
        onPointerCancel={() => (touch.current = null)}
        onKeyDown={onStart}
        onChange={(e) => {
          if (touch.current) {
            const what = sliderTouchInput(touch.current)
            if (what === 'reject') return
            if (what === 'start') onStart?.()
          }
          onChange(parseFloat(e.target.value))
        }}
      />
    </label>
  )
  if (!howTo) return slider
  // The card sits outside the label, so a click on it does not reach the slider.
  return (
    <>
      {slider}
      {howToOpen && (
        <div id={howToId} className="howto-card" role="region" aria-label={`How to measure your ${label.toLowerCase()}`}>
          {howTo}
        </div>
      )}
    </>
  )
}

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={`section ${open ? 'open' : ''}`}>
      <header className="section-head">
        <button type="button" className="section-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="chev">{open ? '▾' : '▸'}</span>
          {title}
        </button>
        {right}
      </header>
      {open && <div className="section-body">{children}</div>}
    </section>
  )
}

export function ColorField({ label, value, onStart, onChange }: { label: string; value: string; onStart?: () => void; onChange: (v: string) => void }) {
  return (
    <label className="color-field">
      <input type="color" value={value} onPointerDown={onStart} onChange={(e) => onChange(e.target.value)} />
      <span>{label}</span>
      <code>{value}</code>
    </label>
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden />
      <span>{label}</span>
    </label>
  )
}

/** Segmented choice between a few labelled options. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (v: T) => void
}) {
  // A finger cannot hover: on touch screens the selected option's title is a line under the choice.
  const help = useCoarsePointer() ? selectedTitle(options, value) : null
  return (
    <div className="choice">
      <span className="choice-label">{label}</span>
      <div className="seg choice-seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className={value === o.value ? 'active' : ''}
            title={o.title}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      {help && <small className="choice-help">{help}</small>}
    </div>
  )
}

/** A titled group of controls inside a sub-tab (always open). */
export function Group({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="group">
      {(title || right) && (
        <div className="group-head">
          {title && <h3>{title}</h3>}
          {right}
        </div>
      )}
      {children}
    </div>
  )
}

/** Less-used controls, folded away under a "More" line. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="more">
      <summary>{label}</summary>
      <div className="more-body">{children}</div>
    </details>
  )
}
