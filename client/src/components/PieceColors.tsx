import type { HeadRegions } from '../model/regions'
import { PILE_MAX, PILE_MIN } from '../model/design'
import { pileText } from '../model/fur'
import { useStore } from '../state/store'
import { Section, Slider, Toggle } from './Controls'

/**
 * Pieces given their own colour or pile (by clicking them in the 3D view, or with the seam
 * editor's fill tool). Clicking a name selects the piece in the 3D view.
 */
export function PieceColors({ regions }: { regions: HeadRegions | null }) {
  const fills = useStore((s) => s.design.furLayout.fills)
  const base = useStore((s) => s.design.colors.base)
  const basePile = useStore((s) => s.design.fur.pile)
  const checkpoint = useStore((s) => s.checkpoint)
  const updateFill = useStore((s) => s.updateFill)
  const removeFills = useStore((s) => s.removeFills)
  const setPick = useStore((s) => s.setPick)
  if (!fills.length) return null
  return (
    <Section title="Pieces with their own colour or pile">
      {fills.map((f) => {
        const region = regions?.fur.find((r) => r.fill?.id === f.id)
        const side = f.mirror ? 'both sides' : f.u >= 0 ? 'left' : 'right'
        const name = region ? `${region.name} (${side})` : `Unused (${side})`
        return (
          <div key={f.id} className="fill-item">
            <input
              type="color"
              value={f.color ?? region?.color ?? base}
              onPointerDown={checkpoint}
              onChange={(e) => updateFill(f.id, { color: e.target.value })}
              aria-label={`${name} colour`}
            />
            <button type="button" className="link-btn fill-name" title="Select in the 3D view" onClick={() => setPick({ target: { kind: 'piece', u: f.u, v: f.v }, scope: 'piece' })}>
              {name}
            </button>
            <Toggle
              label="Own pile"
              checked={f.pile !== null}
              onChange={(v) => {
                checkpoint()
                if (!v && f.color === null) removeFills([f.id])
                else updateFill(f.id, { pile: v ? basePile : null })
              }}
            />
            <button type="button" className="icon-btn" title="Back to the base or marking colour and pile" onClick={() => removeFills([f.id])}>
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
                onChange={(v) => updateFill(f.id, { pile: v })}
              />
            )}
          </div>
        )
      })}
    </Section>
  )
}
