/**
 * The handpaw designer's side panel: a rail of four categories (size, toes and pads, colour and fur, grip), each with
 * a few short sub-tabs, laid out like the head's editor.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { isPhoneMode, isStackedMode, useLayoutMode } from '../../hooks/useLayoutMode'
import { useStore } from '../../state/store'
import { ColorField, Choice, Group, Slider, Toggle } from '../Controls'
import { MeasureGuide } from '../MeasureGuide'
import type { MeasureId } from '../measures'
import { Icon, type IconName } from '../Icons'
import { defaultHandpaws, FINGER_NAMES, fingerLabel, isBackPaw, PAW_RANGES, toeName, type FingerName, type HandpawDesign, type PawRange, type PawStyle } from '../../handpaws/design'
import { bodyHalfWidth, palmPadLobes, pawShape, toeReach } from '../../handpaws/shape'
import { fingerFit, TIGHT_ROOM } from '../../handpaws/hand'
import { pawShapeKey } from '../../handpaws/pawObjects'
import { pileText } from '../../model/fur'
import { usePawUi, type PawCategory } from './pawUi'

interface SubTab {
  id: string
  label: string
  render: () => ReactNode
  /** Only for some designs (the pads: not on a paw worn on the back of the hand). */
  when?: (d: HandpawDesign) => boolean
}

interface CategoryDef {
  id: PawCategory
  label: string
  icon: IconName
  tabs: SubTab[]
}

const mmIn = (v: number) => `${Math.round(v)} mm · ${(v / 25.4).toFixed(1)}"`

/** A slider on one number of the paw design: undoable, double-click (or ↺) resets it. */
function PawSlider({
  label,
  range,
  get,
  put,
  display,
  hint,
  measure,
}: {
  label: string
  range: PawRange
  get: (d: HandpawDesign) => number
  put: (d: HandpawDesign, v: number) => HandpawDesign
  display: (v: number) => string
  hint?: string
  /** A body measurement: an ⓘ by the label shows how to take it. */
  measure?: MeasureId
}) {
  const value = useStore((s) => get(s.handpaws))
  const editPaws = useStore((s) => s.editPaws)
  const checkpoint = useStore((s) => s.checkpoint)
  return (
    <Slider
      label={label}
      value={value}
      min={range.min}
      max={range.max}
      step={range.step}
      display={display(value)}
      hint={hint}
      howTo={measure && <MeasureGuide id={measure} />}
      onStart={checkpoint}
      onChange={(v) => editPaws((d) => put(d, v))}
      onReset={() => {
        checkpoint()
        editPaws((d) => put(d, range.default))
      }}
    />
  )
}

/** An undoable change to the paw design (toggles and choices). */
function usePawEdit() {
  const editPaws = useStore((s) => s.editPaws)
  const checkpoint = useStore((s) => s.checkpoint)
  return (fn: (d: HandpawDesign) => HandpawDesign) => {
    checkpoint()
    editPaws(fn)
  }
}

function HandTab() {
  const R = PAW_RANGES
  const back = useStore((s) => isBackPaw(s.handpaws))
  return (
    <>
      <Group title="The wearer’s hand">
        <PawSlider
          label="Hand length"
          range={R.handLength}
          get={(d) => d.hand.length}
          put={(d, v) => ({ ...d, hand: { ...d.hand, length: v } })}
          display={mmIn}
          hint="Wrist crease to the tip of the middle finger"
          measure="handLength"
        />
        <PawSlider
          label="Hand width"
          range={R.handWidth}
          get={(d) => d.hand.width}
          put={(d, v) => ({ ...d, hand: { ...d.hand, width: v } })}
          display={mmIn}
          hint="Across the knuckles, without the thumb"
          measure="handWidth"
        />
      </Group>
      {!back && (
        <Group title="Room for the fingers">
          <FingerRoom detail />
        </Group>
      )}
    </>
  )
}

const FINGER_WORD: Record<FingerName, string> = { thumb: 'Thumb', index: 'Index', middle: 'Middle', ring: 'Ring', little: 'Little' }

/**
 * How much room each finger has inside the paw (before batting), with a warning when one is tight, and the switch that
 * draws the hand inside a see-through paw.
 */
function FingerRoom({ detail = false }: { detail?: boolean }) {
  const d = useStore((s) => s.handpaws)
  const showHand = usePawUi((s) => s.showHand)
  const setShowHand = usePawUi((s) => s.setShowHand)
  const key = pawShapeKey(d)
  const fit = useMemo(
    () => fingerFit(d, pawShape(d)),
    // the fit follows the paw's shape and the hand
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )
  const tight = fit.filter((f) => f.room < TIGHT_ROOM)
  const least = Math.min(...fit.map((f) => f.room))
  const names = (l: typeof fit) => l.map((f) => FINGER_WORD[f.name].toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')
  return (
    <>
      {tight.length ? (
        <p className="warn small">
          Tight for the {names(tight)} finger{tight.length > 1 ? 's' : ''}
          {tight.some((f) => f.room < 0) ? ' (it pokes out)' : ''}. Make the toes bigger or longer, or the paw plumper.
        </p>
      ) : (
        <p className="muted small">Every finger fits, with at least {Math.floor(least)} mm to spare around it for the glove and batting.</p>
      )}
      {detail && (
        <ul className="finger-room">
          {fit.map((f) => (
            <li key={f.name} className={f.room < TIGHT_ROOM ? 'tight' : ''}>
              <span>{FINGER_WORD[f.name]}</span>
              <span>{f.room < 0 ? 'pokes out' : `${Math.round(f.room)} mm`}</span>
            </li>
          ))}
        </ul>
      )}
      <Toggle label="Show the hand inside" checked={showHand} onChange={setShowHand} />
    </>
  )
}

function FitTab() {
  const R = PAW_RANGES
  const d = useStore((s) => s.handpaws)
  const edit = usePawEdit()
  const p = pawShape(d)
  const opening = 2 * (p.wristWidth - p.wristThick) + Math.PI * p.wristThick
  const tight = opening < d.hand.width * 2.75
  const back = isBackPaw(d)
  return (
    <>
      <Group title="Shape">
        <PawSlider
          label="Plumpness"
          range={R.plump}
          get={(d) => d.plump}
          put={(d, v) => ({ ...d, plump: v })}
          display={(v) => `${Math.round(v * 100)}%`}
          hint="How much room there is around the hand: more makes a rounder, toonier paw"
        />
        {!back && (
          <PawSlider
            label="Cuff length"
            range={R.cuffLength}
            get={(d) => d.cuffLength}
            put={(d, v) => ({ ...d, cuffLength: v })}
            display={mmIn}
            hint="How far the paw reaches down the wrist, below the crease"
          />
        )}
      </Group>
      {!back && (
      <Group title="Cuff">
        <Toggle label="Ribbing cuff band" checked={d.cuffBand} onChange={(v) => edit((x) => ({ ...x, cuffBand: v }))} />
        <p className="muted small">
          {d.cuffBand
            ? 'A folded band of ribbing finishes the cuff and hugs the wrist, so the paw stays on.'
            : 'The fur is hemmed at the cuff. Thread a little elastic through the hem if the paws slip.'}
        </p>
        <p className={tight ? 'warn small' : 'muted small'}>
          The cuff opening is about {Math.round(opening)} mm around{tight ? ': tight for this hand. Make the paw plumper.' : '.'}
        </p>
      </Group>
      )}
    </>
  )
}

/** Which fingers go in which toe, as a small picture of the palm side. */
/** The palm side of the right paw at true scale (mm): which fingers go in which toe. */
function FingerMap({ d }: { d: HandpawDesign }) {
  const p = pawShape({ ...defaultHandpaws(), pairing: d.pairing })
  const top = Math.max(...p.toes.map((t) => t.y + toeReach(t)[1])) + 4
  const bottom = p.shoulderY - 70
  const W = Math.max(p.bodyWidth / 2, ...p.toes.map((t) => Math.abs(t.x) + toeReach(t)[0])) + 4
  // the palm side: x is mirrored, y runs down the page
  const X = (x: number) => -x
  const Y = (y: number) => top - y
  const bw = p.bodyWidth / 2
  const lw = bodyHalfWidth(p, bottom)
  // straight sides out to the side toes, then the rounded top
  const body = `M${-lw} ${Y(bottom)} L${-bw} ${Y(p.shoulderY)} Q${-bw} ${Y(p.bodyTop)} 0 ${Y(p.bodyTop)} Q${bw} ${Y(p.bodyTop)} ${bw} ${Y(p.shoulderY)} L${lw} ${Y(bottom)} Z`
  const pad = p.palmPad
  return (
    <svg className="finger-map" viewBox={`${-W} 0 ${2 * W} ${top - bottom}`} role="img" aria-label="Which fingers go in which toe">
      <path d={body} className="fm-body" />
      {palmPadLobes(pad).map((l, i) => (
        <ellipse key={i} cx={X(l.x)} cy={Y(l.y)} rx={l.rx} ry={l.ry} className="fm-pad" />
      ))}
      {p.toes.map((t) => {
        const words = toeName(d.pairing, t.id).split(' & ')
        const shared = words.length > 1
        const size = shared ? 8.5 : 9.5
        return (
          <g key={t.id} className={shared ? 'fm-toe shared' : 'fm-toe'}>
            <ellipse cx={X(t.x)} cy={Y(t.y)} rx={t.r} ry={t.len} transform={`rotate(${(Math.atan2(-t.dir[0], t.dir[1]) * 180) / Math.PI} ${X(t.x)} ${Y(t.y)})`} />
            <text x={X(t.x)} y={Y(t.y) + size * 0.35 - (shared ? size * 0.55 : 0)} textAnchor="middle" fontSize={size}>
              {words.map((w, i) => (
                <tspan key={w} x={X(t.x)} dy={i ? size * 1.1 : 0}>
                  {i ? `& ${w.toLowerCase()}` : w}
                </tspan>
              ))}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function ToesTab() {
  const d = useStore((s) => s.handpaws)
  const edit = usePawEdit()
  const R = PAW_RANGES
  return (
    <>
      <Group title="Fingers">
        <Choice
          label="Two fingers share a toe"
          value={d.pairing}
          options={[
            { value: 'middleRing', label: 'Middle & ring', title: 'The middle and ring fingers share the wide centre toe. They move together anyway, so this feels the most natural.' },
            { value: 'indexMiddle', label: 'Index & middle', title: 'The index and middle fingers share a toe, leaving the ring finger its own.' },
          ]}
          onChange={(v) => edit((x) => ({ ...x, pairing: v }))}
        />
        <FingerMap d={d} />
        <p className="muted small">Palm side of the right paw. The thumb and little finger each have a low toe of their own.</p>
      </Group>
      <Group title="Toes">
        <PawSlider label="Toe size" range={R.toeSize} get={(d) => d.toeSize} put={(d, v) => ({ ...d, toeSize: v })} display={(v) => `${Math.round(v * 100)}%`} />
        <PawSlider
          label="Toe length"
          range={R.toeLength}
          get={(d) => d.toeLength}
          put={(d, v) => ({ ...d, toeLength: v })}
          display={(v) => `${Math.round(v * 100)}%`}
          hint="Longer toes reach further out: more room at the fingertips for long fingers"
        />
        <PawSlider
          label="Side toes"
          range={R.sideToes}
          get={(d) => d.sideToes}
          put={(d, v) => ({ ...d, sideToes: v })}
          display={(v) => `${Math.round(v * 100)}%`}
          hint="The low toes for the thumb and little finger, on the corners of the paw"
        />
        <Toggle label="Plastic claws" checked={d.claws} onChange={(v) => edit((x) => ({ ...x, claws: v }))} />
        {d.claws && <p className="muted small">Bought claws, sewn into the seam at the tip of each toe (8 for a pair).</p>}
      </Group>
      {!isBackPaw(d) && (
        <Group title="Room for the fingers">
          <FingerRoom />
        </Group>
      )}
    </>
  )
}

function PadsTab() {
  const R = PAW_RANGES
  return (
    <Group title="Pads">
      <PawSlider label="Palm pad" range={R.padSize} get={(d) => d.padSize} put={(d, v) => ({ ...d, padSize: v })} display={(v) => `${Math.round(v * 100)}%`} />
      <PawSlider
        label="Toe beans"
        range={R.beanSize}
        get={(d) => d.beanSize}
        put={(d, v) => ({ ...d, beanSize: v })}
        display={(v) => `${Math.round(v * 100)}%`}
        hint="Beans that would crowd each other or the palm pad are kept a little smaller"
      />
      <PawSlider
        label="Puffiness"
        range={R.padPuff}
        get={(d) => d.padPuff}
        put={(d, v) => ({ ...d, padPuff: v })}
        display={(v) => (v === 0 ? 'Flat' : `${v.toFixed(1)} mm`)}
        hint="How far the pads stand off the palm: darts and a little stuffing give them their dome"
      />
    </Group>
  )
}

function ColourTab() {
  const d = useStore((s) => s.handpaws)
  const head = useStore((s) => (s.started.head ? s.design : null))
  const editPaws = useStore((s) => s.editPaws)
  const checkpoint = useStore((s) => s.checkpoint)
  const edit = usePawEdit()
  const setColor = (k: keyof HandpawDesign['colors']) => (v: string) => editPaws((x) => ({ ...x, colors: { ...x.colors, [k]: v } }))
  return (
    <>
      <Group title="Colours">
        <div className="color-grid">
          <ColorField label="Fur" value={d.colors.fur} onStart={checkpoint} onChange={setColor('fur')} />
          {d.toeFur && <ColorField label="Toe fur" value={d.colors.toes} onStart={checkpoint} onChange={setColor('toes')} />}
          {!isBackPaw(d) && <ColorField label="Pads" value={d.colors.pads} onStart={checkpoint} onChange={setColor('pads')} />}
          {d.claws && <ColorField label="Claws" value={d.colors.claws} onStart={checkpoint} onChange={setColor('claws')} />}
          {(d.cuffBand || isBackPaw(d)) && (
            <ColorField label={d.style === 'loops' ? 'Elastic' : d.style === 'glove' ? 'Glove' : 'Cuff band'} value={d.colors.cuff} onStart={checkpoint} onChange={setColor('cuff')} />
          )}
        </div>
        <Toggle label="Toes in a colour of their own" checked={d.toeFur} onChange={(v) => edit((x) => ({ ...x, toeFur: v }))} />
        <p className="muted small">
          {d.toeFur ? 'The toes are cut as separate pieces from the toe fur.' : 'The back and the palm are cut in one piece each.'}
        </p>
        {head && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              const m = defaultHandpaws(head)
              edit((x) => ({ ...x, colors: { ...x.colors, fur: m.colors.fur, toes: m.colors.toes, pads: m.colors.pads }, pile: m.pile }))
            }}
          >
            Match the head’s colours
          </button>
        )}
      </Group>
      <Group title="Fur">
        <PawSlider
          label="Pile"
          range={PAW_RANGES.pile}
          get={(d) => d.pile}
          put={(d, v) => ({ ...d, pile: v })}
          display={(v) => pileText(v).replace(' pile', '')}
          hint="Length of the fur. Shorter pile keeps the toes and pads crisp."
        />
      </Group>
    </>
  )
}

const HOLE_PRESETS: { label: string; fingers: FingerName[] }[] = [
  { label: 'Pinch', fingers: ['thumb', 'index'] },
  { label: 'All', fingers: [...FINGER_NAMES] },
]

/** How far the fingers are shown bent on choosing a paw worn on the back of the hand. */
const DEFAULT_BEND = 0.7

function GripTab() {
  const d = useStore((s) => s.handpaws)
  const edit = usePawEdit()
  const setCamera = usePawUi((s) => s.setCamera)
  const setOpen = usePawUi((s) => s.setOpen)
  const bend = usePawUi((s) => s.bend)
  const setBend = usePawUi((s) => s.setBend)
  const showHand = usePawUi((s) => s.showHand)
  const setShowHand = usePawUi((s) => s.setShowHand)
  const mode = d.escapes.flip ? 'flip' : d.escapes.holes.length ? 'beans' : 'none'
  const setMode = (m: string) => {
    edit((x) => ({
      ...x,
      escapes: {
        ...x.escapes,
        holes: m === 'beans' ? (x.escapes.holes.length ? x.escapes.holes : ['thumb', 'index']) : [],
        flip: m === 'flip',
      },
    }))
    // show it open, from the side it opens on
    if (m !== 'none') {
      setOpen(true)
      setCamera(m === 'beans' ? 'palm' : 'three')
    }
  }
  const setStyle = (v: PawStyle) => {
    edit((x) => ({ ...x, style: v }))
    // a paw on the back of the hand: show the fingers bent, from the side, the toes riding on them
    if (v !== 'mitten') {
      if (!isBackPaw(d) || bend === 0) setBend(DEFAULT_BEND)
      setCamera('side')
    }
  }
  const toggleFinger = (f: FingerName, on: boolean) =>
    edit((x) => {
      const holes = FINGER_NAMES.filter((g) => (g === f ? on : x.escapes.holes.includes(g)))
      return { ...x, escapes: { ...x.escapes, holes } }
    })
  const styleGroup = (
    <Group title="Style">
      <Choice
        label="Paw"
        value={d.style}
        options={[
          { value: 'mitten', label: 'Full paw', title: 'A mitten over the whole hand' },
          { value: 'loops', label: 'Loops', title: 'On the back of the hand, held by elastic loops round the fingers' },
          { value: 'glove', label: 'Half glove', title: 'On the back of the hand, sewn to a fingerless glove, with caps over the fingertips' },
        ]}
        onChange={setStyle}
      />
      {isBackPaw(d) && <Slider label="Preview bend" value={Math.round(bend * 100)} min={0} max={100} step={1} display={`${Math.round(bend * 100)}%`} onChange={(v) => setBend(v / 100)} />}
    </Group>
  )
  if (isBackPaw(d)) return styleGroup
  return (
    <>
      {styleGroup}
      <Group title="Finger escapes">
        <Choice
          label="Escape"
          value={mode}
          options={[
            { value: 'none', label: 'None', title: 'Closed paws' },
            { value: 'beans', label: 'Buttonholes', title: 'Fingertips poke out under the beans' },
            { value: 'flip', label: 'Flip-top', title: 'The toes fold back and the whole hand comes out' },
          ]}
          onChange={setMode}
        />
      </Group>
      {mode === 'flip' && d.toeFur && (
        <Group title="Flip-top">
          <Toggle label="Keep toe border" checked={d.escapes.toeBorder} onChange={(v) => edit((x) => ({ ...x, escapes: { ...x.escapes, toeBorder: v } }))} />
        </Group>
      )}
      {mode === 'beans' && (
        <Group title="Buttonholes">
          {FINGER_NAMES.map((f) => (
            <Toggle key={f} label={fingerLabel(f)} checked={d.escapes.holes.includes(f)} onChange={(v) => toggleFinger(f, v)} />
          ))}
          <div className="btn-row">
            {HOLE_PRESETS.map((p) => (
              <button key={p.label} type="button" className="btn small" onClick={() => edit((x) => ({ ...x, escapes: { ...x.escapes, holes: p.fingers, flip: false } }))}>
                {p.label}
              </button>
            ))}
          </div>
          <Toggle label="Show the hand inside" checked={showHand} onChange={setShowHand} />
        </Group>
      )}
    </>
  )
}

const CATEGORIES: CategoryDef[] = [
  {
    id: 'size',
    label: 'Size',
    icon: 'fit',
    tabs: [
      { id: 'hand', label: 'Hand', render: () => <HandTab /> },
      { id: 'fit', label: 'Fit & cuff', render: () => <FitTab /> },
    ],
  },
  {
    id: 'toes',
    label: 'Toes & pads',
    icon: 'handpaw',
    tabs: [
      { id: 'toes', label: 'Toes', render: () => <ToesTab /> },
      { id: 'pads', label: 'Pads', render: () => <PadsTab />, when: (d) => !isBackPaw(d) },
    ],
  },
  { id: 'color', label: 'Colour & fur', icon: 'color', tabs: [{ id: 'colour', label: 'Colour & fur', render: () => <ColourTab /> }] },
  { id: 'grip', label: 'Grip', icon: 'grip', tabs: [{ id: 'grip', label: 'Grip', render: () => <GripTab /> }] },
]

export function PawEditor() {
  const category = usePawUi((s) => s.category)
  const subTab = usePawUi((s) => s.subTab)
  const setCategory = usePawUi((s) => s.setCategory)
  const setPage = useStore((s) => s.setPage)
  const design = useStore((s) => s.handpaws)
  const found = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]
  const cat = { ...found, tabs: found.tabs.filter((t) => !t.when || t.when(design)) }
  const tab = cat.tabs.find((t) => t.id === subTab[cat.id]) ?? cat.tabs[0]
  const mode = useLayoutMode()
  const railRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (mode === 'desktop') return
    railRef.current?.querySelector('.rail-btn.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [mode, cat.id])
  return (
    <aside className="editor">
      <nav ref={railRef} className="rail" role="tablist" aria-orientation={isStackedMode(mode) ? 'horizontal' : 'vertical'} aria-label="Parts of the paws">
        {CATEGORIES.map((c) => (
          <div key={c.id} className="rail-slot">
            <button
              type="button"
              role="tab"
              aria-selected={c.id === cat.id}
              className={`rail-btn ${c.id === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
              title={c.label}
            >
              <Icon name={c.icon} />
              <span>{c.label}</span>
            </button>
          </div>
        ))}
      </nav>
      <section className="editor-panel" aria-label={cat.label}>
        <header className="editor-head">
          <h2>{cat.label}</h2>
          {cat.tabs.length > 1 && (
            <div className="subtabs" role="tablist" aria-label={`${cat.label} settings`}>
              {cat.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab.id}
                  className={t.id === tab.id ? 'active' : ''}
                  onClick={() => setCategory(cat.id, t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="editor-scroll" key={`${cat.id}/${tab.id}`}>
          {tab.render()}
          {isPhoneMode(mode) && (
            <button type="button" className="btn primary wide panel-next" onClick={() => setPage('pattern')}>
              Make pattern →
            </button>
          )}
        </div>
      </section>
    </aside>
  )
}
