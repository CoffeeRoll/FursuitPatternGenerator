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
import { defaultHandpaws, PAW_RANGES, TOE_IDS, toeName, type HandpawDesign, type PawRange, type ToeId } from '../../handpaws/design'
import { bodyHalfWidth, palmPadLobes, pawShape, toeReach } from '../../handpaws/shape'
import { fingerFit, TIGHT_ROOM, type FingerName } from '../../handpaws/hand'
import { pawShapeKey } from '../../handpaws/pawObjects'
import { pileText } from '../../model/fur'
import { usePawUi, type PawCategory } from './pawUi'

interface SubTab {
  id: string
  label: string
  render: () => ReactNode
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
  return (
    <>
      <Group title="The wearer’s hand">
        <p className="muted small">
          The paw is sized around the hand that goes inside. The <span className="howto-inline">i</span> next to each measurement shows how to
          take it.
        </p>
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
      <Group title="Room for the fingers">
        <FingerRoom detail />
      </Group>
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
        <PawSlider
          label="Cuff length"
          range={R.cuffLength}
          get={(d) => d.cuffLength}
          put={(d, v) => ({ ...d, cuffLength: v })}
          display={mmIn}
          hint="How far the paw reaches down the wrist, below the crease"
        />
      </Group>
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
      <Group title="Room for the fingers">
        <FingerRoom />
      </Group>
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
          <ColorField label="Pads" value={d.colors.pads} onStart={checkpoint} onChange={setColor('pads')} />
          {d.claws && <ColorField label="Claws" value={d.colors.claws} onStart={checkpoint} onChange={setColor('claws')} />}
          {d.cuffBand && <ColorField label="Cuff band" value={d.colors.cuff} onStart={checkpoint} onChange={setColor('cuff')} />}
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

const BEAN_PRESETS: { label: string; toes: ToeId[] }[] = [
  { label: 'Pinch (thumb + index)', toes: ['thumb', 'second'] },
  { label: 'All toes', toes: [...TOE_IDS] },
]

function GripTab() {
  const d = useStore((s) => s.handpaws)
  const edit = usePawEdit()
  const mode = d.escapes.flip ? 'flip' : d.escapes.beans.length ? 'beans' : 'none'
  const setMode = (m: string) =>
    edit((x) => ({
      ...x,
      escapes: m === 'flip' ? { beans: [], flip: true } : m === 'beans' ? { beans: x.escapes.beans.length ? x.escapes.beans : ['thumb', 'second'], flip: false } : { beans: [], flip: false },
    }))
  const toggleToe = (id: ToeId, on: boolean) =>
    edit((x) => {
      const beans = TOE_IDS.filter((t) => (t === id ? on : x.escapes.beans.includes(t)))
      return { ...x, escapes: { ...x.escapes, beans } }
    })
  return (
    <>
      <Group title="Finger escapes">
        <p className="muted small">Ways to get fingers out of the paws to pick things up, use a phone or open a door, without taking them off.</p>
        <Choice
          label="Escape"
          value={mode}
          options={[
            { value: 'none', label: 'None', title: 'Closed paws' },
            { value: 'beans', label: 'Bean flaps', title: 'Fingertips push out under the toe beans' },
            { value: 'flip', label: 'Flip-top', title: 'The toes fold back and the whole hand comes out' },
          ]}
          onChange={setMode}
        />
      </Group>
      {mode === 'beans' && (
        <Group title="Bean flaps">
          <p className="muted small">
            A slit across the palm side of the toe, under its bean. The bean is sewn down along its outer edge only, so it lifts like a flap and the
            fingertip pushes out through the slit. A small magnet or a dot of hook-and-loop under the bean keeps it shut. Cut the glove’s fingertips
            off on those fingers.
          </p>
          {TOE_IDS.map((id) => (
            <Toggle key={id} label={toeName(d.pairing, id)} checked={d.escapes.beans.includes(id)} onChange={(v) => toggleToe(id, v)} />
          ))}
          <div className="btn-row">
            {BEAN_PRESETS.map((p) => (
              <button key={p.label} type="button" className="btn small" onClick={() => edit((x) => ({ ...x, escapes: { beans: p.toes, flip: false } }))}>
                {p.label}
              </button>
            ))}
          </div>
        </Group>
      )}
      {mode === 'flip' && (
        <Group title="Flip-top">
          <p className="muted small">
            The seam between the palm and the toes is left open. The toe flap gets a lining facing and the palm edge a hem with a little elastic. The
            toes fold back over the back of the paw and all the fingers come out, like flip-top mittens. Use a fingerless glove inside.
          </p>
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
      { id: 'pads', label: 'Pads', render: () => <PadsTab /> },
    ],
  },
  { id: 'color', label: 'Colour & fur', icon: 'color', tabs: [{ id: 'colour', label: 'Colour & fur', render: () => <ColourTab /> }] },
  { id: 'grip', label: 'Grip', icon: 'grip', tabs: [{ id: 'grip', label: 'Finger escapes', render: () => <GripTab /> }] },
]

export function PawEditor() {
  const category = usePawUi((s) => s.category)
  const subTab = usePawUi((s) => s.subTab)
  const setCategory = usePawUi((s) => s.setCategory)
  const setPage = useStore((s) => s.setPage)
  const cat = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0]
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
