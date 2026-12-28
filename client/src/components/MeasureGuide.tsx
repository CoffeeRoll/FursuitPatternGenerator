import { useId, type ReactNode } from 'react'
import type { MeasureId } from './measures'

interface MeasureGuideDef {
  /** What the drawing shows, for screen readers. */
  alt: string
  figure: (arrow: string) => ReactNode
  steps: ReactNode[]
  note: ReactNode
}

/** A plain head and neck from the side, facing right, with a :3 face. */
function HeadSide() {
  return (
    <>
      <rect className="mg-skin" x="38" y="78" width="30" height="42" rx="10" />
      <ellipse className="mg-skin" cx="56" cy="50" rx="37" ry="35" />
      <ellipse className="mg-skin" cx="70" cy="70" rx="24" ry="22" />
      <circle className="mg-skin" cx="93" cy="63" r="5" />
      <ellipse className="mg-shade" cx="50" cy="61" rx="6" ry="9" />
      <ellipse className="mg-ink" cx="83" cy="53" rx="2.4" ry="3" />
      <path className="mg-line" d="M90 76 q2.5 2.5 4 0.5" />
    </>
  )
}

/** A plain head from the front with a :3 face, its eyes at (44, 56) and (76, 56). */
function HeadFront() {
  return (
    <>
      <rect className="mg-skin" x="44" y="88" width="32" height="32" rx="10" />
      <ellipse className="mg-shade" cx="20" cy="62" rx="6" ry="10" />
      <ellipse className="mg-shade" cx="100" cy="62" rx="6" ry="10" />
      <ellipse className="mg-skin" cx="60" cy="58" rx="40" ry="46" />
      <ellipse className="mg-ink" cx="44" cy="56" rx="3.6" ry="4.4" />
      <ellipse className="mg-ink" cx="76" cy="56" rx="3.6" ry="4.4" />
      <path className="mg-line" d="M52 76 q4 6 8 0 q4 6 8 0" />
    </>
  )
}

/** A right hand, palm towards you and fingers up; the crease at the wrist is at y = 96. */
function Hand() {
  return (
    <>
      <rect className="mg-skin" x="44" y="90" width="32" height="30" rx="6" />
      <path className="mg-skin-stroke" d="M44 86 L25 60" strokeWidth="12" />
      <rect className="mg-skin" x="36" y="54" width="46" height="44" rx="12" />
      <rect className="mg-skin" x="36" y="22" width="11" height="40" rx="5.5" />
      <rect className="mg-skin" x="48" y="14" width="11" height="48" rx="5.5" />
      <rect className="mg-skin" x="60" y="18" width="11" height="44" rx="5.5" />
      <rect className="mg-skin" x="72" y="30" width="10" height="32" rx="5" />
      <path className="mg-crease" d="M46 96 h28" />
    </>
  )
}

/** A dimension line with arrow heads (the marker's id is the figure's own). */
function Dim({ x1, y1, x2, y2, arrow }: { x1: number; y1: number; x2: number; y2: number; arrow: string }) {
  return <line className="mg-dim" x1={x1} y1={y1} x2={x2} y2={y2} markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
}

const GUIDES: Record<MeasureId, MeasureGuideDef> = {
  headCircumference: {
    alt: 'A head from the side with a tape measure around it, just above the eyebrows and ears.',
    figure: () => (
      <>
        <HeadSide />
        {/* The far half of the tape behind the head, then the near half in front. */}
        <path className="mg-tape back" d="M18 46 C 20 36, 92 34, 94 44" />
        <path className="mg-tape" d="M18 46 C 20 55, 92 54, 94 44" />
      </>
    ),
    steps: [
      'Wrap a soft tape measure around your head, just above your eyebrows and the tops of your ears, and over the fullest part at the back.',
      'Keep it level and snug, without pulling it tight.',
      'Wear whatever will go under the head: a balaclava, a wig cap or your hair tied up.',
    ],
    note: 'No soft tape? Use a piece of string, then lay it along a ruler. Most adults measure 520–600 mm (20½–23½").',
  },
  eyeSpacing: {
    alt: 'A face from the front, with the distance between the middles of the two pupils marked.',
    figure: (arrow) => (
      <>
        <HeadFront />
        <path className="mg-guide" d="M44 50 V30 M76 50 V30" />
        <Dim x1={44} y1={34} x2={76} y2={34} arrow={arrow} />
      </>
    ),
    steps: [
      'Stand about 20 cm (8") from a mirror and hold a ruler flat against your brow.',
      'Close your right eye and line up the 0 with the middle of your left pupil.',
      'Close your left eye, open your right, and read the ruler at the middle of your right pupil.',
    ],
    note: 'Keep looking straight ahead. A glasses prescription often lists it as PD. Most adults are 54–74 mm (2⅛–2⅞").',
  },
  handLength: {
    alt: 'A hand with its length marked from the crease at the wrist to the tip of the middle finger.',
    figure: (arrow) => (
      <>
        <Hand />
        <path className="mg-guide" d="M60 14 H104 M78 96 H104" />
        <Dim x1={100} y1={14} x2={100} y2={96} arrow={arrow} />
      </>
    ),
    steps: [
      'Hold your hand out flat, palm up, with the fingers together.',
      'Measure from the crease where your palm meets your wrist to the tip of your middle finger.',
    ],
    note: 'Most adults are 160–205 mm (6¼–8").',
  },
  handWidth: {
    alt: 'A hand with its width marked straight across the knuckles, leaving out the thumb.',
    figure: (arrow) => (
      <>
        <Hand />
        <Dim x1={37} y1={62} x2={81} y2={62} arrow={arrow} />
      </>
    ),
    steps: [
      'Hold your hand out flat with the fingers together.',
      'Measure straight across your palm at the knuckles, where the fingers join the hand. Leave the thumb out.',
    ],
    note: 'Most adults are 70–95 mm (2¾–3¾").',
  },
}

/** How to take a measurement: a small drawing, the steps, and the usual range. */
export function MeasureGuide({ id }: { id: MeasureId }) {
  const g = GUIDES[id]
  const arrow = `mg-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <>
      <svg className="mg-figure" viewBox="0 0 120 120" role="img" aria-label={g.alt}>
        <defs>
          <marker id={arrow} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 1 L9 5 L0 9 z" className="mg-arrow-head" />
          </marker>
        </defs>
        {g.figure(arrow)}
      </svg>
      <div className="mg-text">
        <ol>
          {g.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        <p className="mg-note">{g.note}</p>
      </div>
    </>
  )
}
