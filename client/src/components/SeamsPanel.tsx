import { useMemo } from 'react'
import type { HeadBase } from '../model/headBase'
import { evaluateFoamDarts, evaluateFurSeams, evaluateLayerSeams, openingPolys, type HeadRegions, type SeamLayer } from '../model/regions'
import { defaultFoamLayout, foamLayoutEdited, newSeamId } from '../model/design'
import { seamsFromCut } from '../model/furSeams'
import { dartToSpot } from '../model/darts'
import { checkLimits, stretchPct, FOAM_STEEP_BEVEL, NARROW_PIECE, STRETCH_LIMIT, STRETCH_SNUG, type AutoSplitCut, type PieceCheck } from '../pattern/buildPattern'
import { useStore } from '../state/store'
import { isPhoneMode, useCoarsePointer, useLayoutMode } from '../hooks/useLayoutMode'
import { Group, Toggle } from './Controls'
import { activeSeamLayer, dartStarts, HOT_PREFIX, layerLayout, NOSE_EDGE_PREFIX, removeSeamById, selectedPart } from '../state/seamActions'
import { colourSeamsOf, describeColourSeam, type ColourSeam } from '../model/colourSeams'
import { furCheckKey, furCheckShowsCuts } from '../hooks/useFurCheck'
import { describePick, type PickTarget } from '../model/picking'
import { partLook, partPieces } from '../pattern/partPieces'
import { pileText } from '../model/fur'
import { PICK_CATEGORY, storedCheck } from '../state/store'
import { PieceCard, PiecesGroup } from './PieceNames'
import { ArrangeFoam } from './ArrangeFoam'
import { pieceName, PIECE_NAME_MAX } from '../model/design'

const STATUS: Record<PieceCheck['status'], { label: string; cls: string }> = {
  ok: { label: 'OK', cls: 'ok' },
  snug: { label: 'Snug', cls: 'snug' },
  stretch: { label: 'Too curved', cls: 'bad' },
  narrow: { label: 'Narrow', cls: 'narrow' },
  failed: { label: 'Failed', cls: 'bad' },
}

/** The seam tools' help on touch screens, phones and tablets. */
const TOUCH_HELP = {
  select:
    'Tap a seam to select it, then drag its handles. White handles slide along the seam they meet. Double-tap a drawn seam to add a point, or a point to remove it. Delete seam (below) removes it. Two fingers turn and zoom the view.',
  /** The same with Orbit, where one finger turns the view (two fingers zoom and pan). */
  orbit:
    'Tap a seam to select it, then drag its handles. White handles slide along the seam they meet. Double-tap a drawn seam to add a point, or a point to remove it. Delete seam (below) removes it. One finger turns the view.',
  draw: 'Tap the head to place points (press, slide to aim, lift). Start on a seam and end on a seam (it snaps when close) to split a piece, or tap the first point again to close a loop into a patch. Finish, Undo point and Cancel are at the bottom of the 3D view. Two fingers turn and zoom the view.',
  fill: 'Paint: choose the colour and pile at the top of the 3D view, then tap pieces to fill them. Two fingers turn and zoom the view.',
  dart: 'A dart is a V cut into a foam piece and glued closed, so the flat foam can curve two ways. Tap a foam seam or an eye or neck opening where it starts, then inside the piece where its tip goes. Cancel is at the bottom of the 3D view.',
}

/** Seams › Fur seams (`part` 'layout'), Seams › Foam seams ('foam') or Seams › Check ('check'). */
export function SeamsPanel({ model, regions, part }: { model: HeadBase; regions: HeadRegions | null; part: 'layout' | 'foam' | 'check' }) {
  // Phones fold the tool palette into the Tool button at the top of the 3D view.
  const layoutMode = useLayoutMode()
  // Fingers: tap and double-tap instead of clicks, buttons instead of keys (the desktop text is unchanged).
  const coarse = useCoarsePointer()
  const touchUi = layoutMode !== 'desktop' || coarse
  const pickTool = isPhoneMode(layoutMode) ? 'Pick a tool with the Tool button at the top of the 3D view.' : 'Pick a tool on the left of the 3D view.'
  const design = useStore((s) => s.design)
  const editor = useStore((s) => s.seamEditor)
  // Orbit and Move seam share the select tool; by touch they differ in what one finger does to the view.
  const viewTool = useStore((s) => s.tool)
  const setEditor = useStore((s) => s.setSeamEditor)
  const checkpoint = useStore((s) => s.checkpoint)
  const editBuiltinSeam = useStore((s) => s.editBuiltinSeam)
  const resetBuiltinSeam = useStore((s) => s.resetBuiltinSeam)
  const updateSeam = useStore((s) => s.updateSeam)
  const resetFurLayout = useStore((s) => s.resetFurLayout)
  const resetFoamLayout = useStore((s) => s.resetFoamLayout)
  const copyFurSeamsToFoam = useStore((s) => s.copyFurSeamsToFoam)
  const renameSeam = useStore((s) => s.renameSeam)
  const clearSeamLayout = useStore((s) => s.clearSeamLayout)
  const layer = useStore(activeSeamLayer)
  const foam = layer === 'foam'
  const layout = useMemo(() => evaluateLayerSeams(model, design, layer), [model, design, layer])
  // The foam's darts as they lie now: a dart whose seam goes keeps its place.
  const darts = useMemo(() => (foam ? evaluateFoamDarts(model, design, layout) : []), [foam, model, design, layout])
  // Already from scratch: no built-in seam in use and nothing drawn.
  const blank = layout.seams.every((s) => s.kind === 'fixed' || (s.kind === 'builtin' && s.hidden)) && (foam || design.furLayout.fills.length === 0)
  const detachDarts = useStore((s) => s.detachDarts)
  const updateDart = useStore((s) => s.updateDart)
  const removeDart = useStore((s) => s.removeDart)
  const selDart = darts.find((d) => d.id === editor.selected) ?? null
  /** What became of a dart in the foam: cut from a piece, or why not (each copy of a mirrored dart on its own). */
  const dartNote = (id: string, long: boolean): string => {
    const cuts = (regions?.dartCuts ?? []).filter((c) => c.id === id)
    const bad = cuts.find((c) => c.problem)?.problem
    const why =
      bad === 'edge'
        ? 'a dart must start on a foam seam or an opening. Drag its start onto one.'
        : bad === 'short'
          ? 'a dart must be at least 6 mm long.'
          : bad === 'outside'
            ? 'from its start it runs outside the foam pieces (into an opening, say). Drag its tip into the piece.'
            : 'it would cut its piece in two. Move its tip back inside the piece.'
    const cut = cuts.find((c) => c.regionId)
    if (!cut) return bad ? (long ? `Not cut: ${why}` : 'not cut') : ''
    const piece = regions?.foam.find((r) => r.id === cut.regionId)?.name ?? 'its piece'
    if (bad) return long ? `Cut from the ${piece} on one side only. The other side is not cut: ${why}` : `${Math.round(cut.length)} mm, one side only`
    return long ? `Cut from the ${piece}, ${Math.round(cut.length)} mm long, and glued closed.` : `${Math.round(cut.length)} mm`
  }
  const selected = editor.selected ? layout.byId.get(editor.selected) : null
  const custom = selected ? layerLayout(design, layer).seams.find((s) => s.id === selected.id) : null
  const dangling = (foam ? regions?.foamDangling : regions?.danglingSeams) ?? []
  const edited = foam
    ? foamLayoutEdited(design.foamLayout)
    : Object.keys(design.furLayout.edits).length + design.furLayout.seams.length + design.furLayout.fills.length > 0
  // Copy fur seams to foam would change nothing: the foam already has the fur's seams.
  const foamMatchesFur =
    foam &&
    JSON.stringify([design.furLayout.edits, design.furLayout.seams]) ===
      JSON.stringify([(design.foamLayout ?? defaultFoamLayout()).edits, (design.foamLayout ?? defaultFoamLayout()).seams])
  const tool = useStore((s) => s.tool)
  const setTool = useStore((s) => s.setTool)
  // Start from scratch: every built-in seam removed (the drawn ones, and the fur's paint and names or the foam's darts,
  // go too). Undo brings them back.
  const scratch = () => {
    const what = foam ? 'foam seam and dart' : 'fur seam, paint fill and piece name'
    if (!window.confirm(`Start from scratch? This removes every ${what}, so you can draw your own. Undo brings them back.`)) return
    clearSeamLayout()
    setTool('draw')
  }
  const colourSel = useMemo(
    () =>
      editor.selected && regions && !foam && !layout.byId.has(editor.selected)
        ? (colourSeamsOf(regions).find((c) => c.id === editor.selected) ?? null)
        : null,
    [editor.selected, regions, layout, foam],
  )

  // The pattern's own cuts count only while the check is of the design as it is (as the 3D view draws them).
  const settings = useStore((s) => s.pattern.settings)
  const check = useStore((s) => storedCheck(s, layer))
  const liveKey = useMemo(() => furCheckKey(design, settings, layer), [design, settings, layer])
  const cuts = check.key === liveKey ? check.result?.cuts : undefined
  const cutSel = editor.selected?.startsWith('cut:') ? (cuts?.find((c) => `cut:${c.key}` === editor.selected) ?? null) : null
  // Keep as a seam: the cut becomes a drawn seam of the layer shown, its ends on the seams it meets (one undo step).
  const keepCut = (c: AutoSplitCut) => {
    const seams = seamsFromCut(model, layout, c.lines, () => newSeamId(), regions ? openingPolys(regions) : [])
    if (!seams.length) return useStore.getState().showToast('This cut cannot be kept as a seam: draw a seam instead.')
    useStore.getState().addSeams(seams)
    setEditor({ selected: seams[0].id })
  }
  // A selected worst-spot marker of a piece that is too curved, and (foam) the dart that would relieve it there.
  const hotSel =
    editor.selected?.startsWith(HOT_PREFIX) && check.result?.layer === layer
      ? (check.result.pieces.find((p) => `${HOT_PREFIX}${p.key}` === editor.selected && p.status === 'stretch') ?? null)
      : null
  const dartHere = useMemo(() => {
    if (!hotSel || !foam || !regions) return null
    const at = hotSel.key.lastIndexOf('#')
    const poly = regions.foam.find((r) => r.id === hotSel.key.slice(0, at))?.geom[Number(hotSel.key.slice(at + 1))]
    return poly ? dartToSpot(model, layout, poly, hotSel.hotspot, hotSel.pair, newSeamId('dart'), regions.dartCuts) : null
  }, [hotSel, foam, regions, model, layout])
  // the selected dart's card (Foam seams, and Check after Add a dart here)
  const dartCard = selDart && (
    <Group title={`Selected: ${selDart.name}`}>
      <Toggle
        label="Both sides (mirrored)"
        checked={selDart.mirror}
        onChange={(mirror) => {
          checkpoint()
          updateDart(selDart.id, (t) => ({ ...t, mirror }))
        }}
      />
      <p className="muted small">
        {dartNote(selDart.id, true)} Drag its start along the edges and its tip anywhere in the piece.
      </p>
      <button type="button" className="btn" onClick={() => removeDart(selDart.id)}>
        Delete dart
      </button>
    </Group>
  )
  const addDart = useStore((s) => s.addDart)
  const hotCard = hotSel && (
    <HotspotCard
      piece={hotSel}
      layer={layer}
      onDart={
        dartHere
          ? () => {
              addDart(dartHere)
              setEditor({ selected: dartHere.id })
            }
          : null
      }
    />
  )
  const partSel = selectedPart(editor.selected)
  const noseSel = !!editor.selected?.startsWith(NOSE_EDGE_PREFIX)

  if (part === 'foam' && design.features.baseType !== 'foam')
    return (
      <Group>
        <p className="muted small">
          This design has a <b>printed base</b>: the shell has no seams, and it is split into parts that fit your printer on the 3D print
          page. Foam seams are for a foam base (Head › Base).
        </p>
      </Group>
    )

  if (part === 'check')
    return (
      <>
        {colourSel && <ColourSeamCard seam={colourSel} />}
        {cutSel && <AutoCutCard cut={cutSel} layer={layer} onKeep={() => keepCut(cutSel)} />}
        {hotCard}
        {dartCard}
        {noseSel && <NoseEdgeCard />}
        {partSel && <PartCard target={partSel} regions={regions} />}
        <CheckPart layout={layout} dangling={dangling} layer={layer} />
      </>
    )

  return (
    <div className="seams-panel">
      <Group>
        {foam ? (
          <>
            <p className="muted small">
              <b>Foam base</b>: each shaded area is one piece of foam, and every brown line is a seam where two pieces are glued edge to
              edge. The fur seams are separate (Fur seams): changing one layer never changes the other.
            </p>
            <p className="muted small">{`Move or remove seams, or draw new ones to split a piece that has to curve too much. ${pickTool}`}</p>
          </>
        ) : (
          <>
            <p className="muted small">
              Each outlined area is one piece of <b>fur</b> in one colour, and every line is a seam where two pieces are sewn together. The
              foam base has seams of its own (Foam seams).
            </p>
            <p className="muted small">{`Move or remove seams, or draw new ones to split pieces for more colours. ${pickTool}`}</p>
          </>
        )}
        <div className="seg tool-seg">
          <button type="button" className={tool === 'move' ? 'active' : ''} onClick={() => setTool('move')}>
            Move seams
          </button>
          <button type="button" className={tool === 'draw' ? 'active' : ''} onClick={() => setTool('draw')}>
            Draw seam
          </button>
          {foam && (
            <button type="button" className={tool === 'dart' ? 'active' : ''} onClick={() => setTool('dart')}>
              Add dart
            </button>
          )}
          {!foam && (
            <button type="button" className={tool === 'paint' ? 'active' : ''} onClick={() => setTool('paint')}>
              Paint
            </button>
          )}
        </div>
        {!foam && <Toggle label="Show stretch" checked={editor.showCheck} onChange={(showCheck) => setEditor({ showCheck })} />}
        {design.features.baseType === 'foam' && (
          <Toggle
            label={foam ? 'Show fur seams faintly' : 'Show foam seams faintly'}
            checked={editor.showOther}
            onChange={(showOther) => setEditor({ showOther })}
          />
        )}
        {editor.tool === 'select' &&
          (touchUi ? (
            <p className="muted small">{viewTool === 'orbit' ? TOUCH_HELP.orbit : TOUCH_HELP.select}</p>
          ) : (
            <p className="muted small">
              Click a seam to select it, then drag its handles. White handles slide along the seam they meet. Double-click a drawn seam to add
              a point, or a point to remove it. <kbd>Delete</kbd> removes the selected seam.
            </p>
          ))}
        {editor.tool === 'draw' && (
          <>
            <Toggle label="Both sides (mirrored)" checked={editor.mirror} onChange={(mirror) => setEditor({ mirror })} />
            {touchUi ? (
              <p className="muted small">{TOUCH_HELP.draw}</p>
            ) : (
              <p className="muted small">
                Click on the head to place points. Start on a seam and finish on a seam (it snaps when close) to split a piece, or click the
                first point again to close a loop into a patch. <kbd>Enter</kbd> or double-click ends the seam, <kbd>Backspace</kbd> removes
                the last point, <kbd>Esc</kbd> cancels.
              </p>
            )}
          </>
        )}
        {editor.tool === 'fill' && <p className="muted small">{touchUi ? TOUCH_HELP.fill : 'Paint: choose the colour and pile above the 3D view, then click pieces to fill them.'}</p>}
        {editor.tool === 'dart' && (
          <>
            <Toggle label="New darts on both sides" checked={editor.mirror} onChange={(mirror) => setEditor({ mirror })} />
            {touchUi ? (
              <p className="muted small">{TOUCH_HELP.dart}</p>
            ) : (
              <p className="muted small">
                A dart is a V cut into a foam piece and glued closed, so the flat foam can curve two ways. Click a foam seam or an eye or neck
                opening where it starts, then inside the piece where its tip goes. <kbd>Esc</kbd> cancels.
              </p>
            )}
          </>
        )}
      </Group>

      {colourSel && <ColourSeamCard seam={colourSel} />}
      {cutSel && <AutoCutCard cut={cutSel} layer={layer} onKeep={() => keepCut(cutSel)} />}
      {hotCard}
      {noseSel && <NoseEdgeCard />}
      {partSel && <PartCard target={partSel} regions={regions} />}
      {!foam && <PieceCard regions={regions} />}
      {dartCard}
      {selected && (
        <Group title={selected.kind === 'custom' ? 'Selected seam' : `Selected: ${selected.name}`}>
          {selected.kind === 'fixed' && <p className="muted small">The lip line is where a moving jaw opens, so it always stays a seam.</p>}
          {selected.kind === 'builtin' && (
            <>
              <Toggle
                label="Seam in use"
                checked={!selected.hidden}
                onChange={(on) => {
                  checkpoint()
                  editBuiltinSeam(selected.id, (e) => ({ ...e, hidden: !on }))
                  if (!on) detachDarts(dartStarts(darts, selected.id))
                }}
              />
              <button type="button" className="btn" disabled={!selected.edited} onClick={() => resetBuiltinSeam(selected.id)}>
                Reset this seam
              </button>
            </>
          )}
          {custom && (
            <>
              <label className="piece-card-name">
                <span className="muted small">Name</span>
                <input
                  key={`${custom.id}:${custom.name ?? ''}`}
                  className="marking-name piece-name"
                  defaultValue={custom.name ?? ''}
                  placeholder={selected.name}
                  maxLength={PIECE_NAME_MAX}
                  aria-label="Name of the selected seam"
                  onBlur={(e) => {
                    const name = pieceName(e.target.value)
                    if (name !== (custom.name ?? null)) renameSeam(custom.id, name)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  }}
                />
              </label>
              <Toggle
                label="Both sides (mirrored)"
                checked={custom.mirror}
                onChange={(mirror) => {
                  checkpoint()
                  updateSeam(custom.id, (s) => ({ ...s, mirror }))
                  // a dart started on the seam's mirror copy loses its edge with it: it lets go and keeps its place
                  if (!mirror) detachDarts(dartStarts(darts.filter((t) => t.start?.flip), custom.id))
                }}
              />
              <p className="muted small">
                {custom.closed ? 'Closed patch' : 'Seam'} with {custom.points.length} points
                {!custom.closed && (custom.start ? '' : ' · start is loose')}
                {!custom.closed && (custom.end ? '' : ' · end is loose')}
              </p>
              <button type="button" className="btn" onClick={() => removeSeamById(custom.id, layout, darts)}>
                Delete seam
              </button>
            </>
          )}
        </Group>
      )}

      <Group title={foam ? 'Foam seams' : 'Fur seams'}>
        {blank && (
          <p className="muted small">
            {foam ? 'No foam seams yet: the foam is one piece.' : 'No seams yet: the fur is one piece.'} Use Draw seam to add your own,
            starting and ending each on a seam, a {foam ? 'centre line' : 'colour edge or a centre line'} (dotted while you draw), or closing it
            into a loop.
          </p>
        )}
        <ul className="seam-edit-list">
          {layout.seams
            .filter((s) => s.kind !== 'fixed')
            .map((s) => (
              <li key={s.id} className={s.id === editor.selected ? 'active' : ''}>
                <button type="button" className="link" onClick={() => setEditor({ selected: s.id, tool: 'select' })}>
                  {s.name}
                </button>
                <span className="muted small">
                  {s.hidden ? 'removed' : s.kind === 'custom' ? (s.closed ? 'patch' : 'drawn') : s.edited ? 'moved' : ''}
                  {dangling.includes(s.id) ? ' · loose end' : ''}
                </span>
                {s.kind === 'builtin' && s.edited && (
                  <button type="button" className="icon-btn" title="Reset" onClick={() => resetBuiltinSeam(s.id)}>
                    ↺
                  </button>
                )}
                {(s.kind === 'custom' || !s.hidden) && (
                  <button
                    type="button"
                    className="icon-btn"
                    title={s.kind === 'custom' ? 'Delete' : 'Remove'}
                    onClick={() => removeSeamById(s.id, layout, darts)}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
        </ul>
      </Group>

      {!foam && <PiecesGroup regions={regions} />}

      {foam && <ArrangeFoam />}

      {foam && darts.length > 0 && (
        <Group title="Darts">
          <ul className="seam-edit-list">
            {darts.map((d) => (
              <li key={d.id} className={d.id === editor.selected ? 'active' : ''}>
                <button type="button" className="link" onClick={() => setEditor({ selected: d.id, tool: 'select' })}>
                  {d.name}
                </button>
                <span className="muted small">
                  {dartNote(d.id, false)}
                  {d.mirror ? ' · both sides' : ''}
                </span>
                <button type="button" className="icon-btn" title="Delete" onClick={() => removeDart(d.id)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </Group>
      )}

      {foam ? (
        <>
          <button
            type="button"
            className="btn wide"
            disabled={foamMatchesFur}
            onClick={() => copyFurSeamsToFoam(dartStarts(darts))}
            title={foamMatchesFur ? 'The foam seams already match the fur seams' : 'The foam gets the fur’s seams (not its colours or marking edges)'}
          >
            Copy fur seams to foam
          </button>
          {coarse && foamMatchesFur && <small className="choice-help">The foam seams already match the fur seams</small>}
          <button type="button" className="btn wide" disabled={!edited} onClick={resetFoamLayout}>
            Reset foam seams
          </button>
        </>
      ) : (
        <button type="button" className="btn wide" disabled={!edited} onClick={resetFurLayout}>
          Reset all fur seams and fills
        </button>
      )}
      <button
        type="button"
        className="btn wide"
        disabled={blank}
        onClick={scratch}
        title={blank ? 'There are no seams to remove' : 'Remove every seam and draw your own'}
      >
        Start from scratch
      </button>
    </div>
  )
}

/** Opens Colour & fur › Markings at the given marking, and lights its card up for a moment. */
function openMarking(id: string) {
  useStore.getState().setCategory('color', 'markings')
  window.setTimeout(() => {
    const el = document.querySelector(`[data-marking="${id}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.add('flash')
    window.setTimeout(() => el.classList.remove('flash'), 1600)
  }, 60)
}

/** Card for a part sewn on as its own pieces (an ear zone, the fur neck, the hair, the cheek fluff): which
 *  pattern pieces it becomes. */
function PartCard({ target, regions }: { target: PickTarget; regions: HeadRegions | null }) {
  const design = useStore((s) => s.design)
  const setCategory = useStore((s) => s.setCategory)
  const info = describePick(design, regions, target)
  const pieces = partPieces(design, target)
  const look = partLook(design, target)
  const tab = PICK_CATEGORY[target.kind]
  if (!info || !pieces) return null
  return (
    <Group title={`Selected: ${info.title}`}>
      <p className="muted small">{info.detail}</p>
      {look && (
        <p className="small part-look">
          <span className="swatch" style={{ background: look.color }} aria-label="Its colour" />
          <span>
            Its colour, {look.pile != null ? pileText(look.pile) : `${pileText(design.fur.pile)} (the head’s base pile)`}.
            {look.seeThrough && ' Drawn see-through here so the seams under it show, which mixes in the head’s colour.'}
          </span>
        </p>
      )}
      <p className="muted small">
        {pieces.names.length > 1 ? 'Pattern pieces' : 'Pattern piece'}: {pieces.names.join(', ')}.
        {pieces.mayCut && ' If it is too curved to lie flat, the pattern cuts it into halves or quarters.'} Colour it with Paint.
      </p>
      {tab && (
        <button type="button" className="btn" onClick={() => setCategory(tab[0], tab[1])}>
          Open its settings
        </button>
      )}
    </Group>
  )
}

/** Card for the edge of the fur round the nose: cut there and glued to the nose, not sewn. */
function NoseEdgeCard() {
  const setCategory = useStore((s) => s.setCategory)
  const tab = PICK_CATEGORY.nose
  return (
    <Group title="Selected: Edge of the nose">
      <p className="muted small">
        The fur is cut round the nose here and glued to it (the pattern marks this edge “Nose · glue to nose”). Shape the nose in
        its settings.
      </p>
      {tab && (
        <button type="button" className="btn" onClick={() => setCategory(tab[0], tab[1])}>
          Open the nose settings
        </button>
      )}
    </Group>
  )
}

/** Card for a cut the pattern makes by itself across a piece that is too curved: keep it as a seam, or choose your own. */
function AutoCutCard({ cut, layer, onKeep }: { cut: AutoSplitCut; layer: SeamLayer; onKeep: () => void }) {
  const setTool = useStore((s) => s.setTool)
  return (
    <Group title="Selected: Split by the pattern">
      <p className="muted small">
        {layer === 'foam'
          ? 'The pattern cuts this foam piece here because it is too curved to lie flat. Keep the cut as a seam, or add a dart or a seam to choose where.'
          : 'The pattern splits this piece here because it is too curved to lie flat. Keep the cut as a seam, or add a seam to choose where.'}
      </p>
      <p className="muted small">Piece: {cut.name}.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={onKeep}>
          Keep as a seam
        </button>
        <button type="button" className="btn" onClick={() => setTool('draw')}>
          Draw a seam
        </button>
      </div>
    </Group>
  )
}

/** Card for the worst spot of a piece that is too curved (the check's red marker). */
function HotspotCard({ piece, layer, onDart }: { piece: PieceCheck; layer: SeamLayer; onDart: (() => void) | null }) {
  const setTool = useStore((s) => s.setTool)
  const limit = Math.round(checkLimits(layer).limit * 100)
  return (
    <Group title="Selected: Too curved">
      <p className="muted small">
        {piece.name} is too curved to lie flat ({stretchPct(piece, layer)}%, over {limit}%): add {layer === 'foam' ? 'a dart or a seam' : 'a seam'}{' '}
        here.
        {layer === 'foam' && !onDart && ' It is too near the edge of the piece for a dart.'}
      </p>
      <div className="btn-row">
        {onDart && (
          <button type="button" className="btn" onClick={onDart}>
            Add a dart here
          </button>
        )}
        <button type="button" className="btn" onClick={() => setTool('draw')}>
          Draw a seam
        </button>
      </div>
    </Group>
  )
}

/** The card for a selected colour or centre seam: it is sewn like any seam, but shaped elsewhere. */
function ColourSeamCard({ seam }: { seam: ColourSeam }) {
  const info = describeColourSeam(seam)
  return (
    <Group title={`Selected: ${info.title}`}>
      <p className="muted small">{info.text}</p>
      {info.marking && (
        <button type="button" className="btn" onClick={() => openMarking(info.marking!.id)}>
          Open the marking's settings
        </button>
      )}
    </Group>
  )
}

/** Seams › Check: how far each fur piece has to stretch. */
function CheckPart({ layout, dangling, layer }: { layout: ReturnType<typeof evaluateFurSeams>; dangling: string[]; layer: SeamLayer }) {
  const check = useStore((s) => storedCheck(s, layer))
  const foamBase = useStore((s) => s.design.features.baseType === 'foam')
  const setEditor = useStore((s) => s.setSeamEditor)
  const foamEdited = useStore((s) => foamLayoutEdited(s.design.foamLayout))
  // Only a check of the layer shown counts (the other layer's stays out while this one's is worked out).
  const result = check.result?.layer === layer ? check.result : null
  const pieces = result?.pieces ?? []
  const problems = pieces.filter((p) => p.status === 'stretch' || p.status === 'narrow' || p.status === 'failed')
  const foamLim = checkLimits('foam')
  const pct = (x: number) => Math.round(x * 100)
  return (
    <>
    {foamBase && (
      <div className="seg tool-seg" role="group" aria-label="Pieces to check">
        <button type="button" className={layer === 'fur' ? 'active' : ''} onClick={() => setEditor({ checkLayer: 'fur', selected: null })}>
          Fur pieces
        </button>
        <button type="button" className={layer === 'foam' ? 'active' : ''} onClick={() => setEditor({ checkLayer: 'foam', selected: null })}>
          Foam pieces
        </button>
      </div>
    )}
    <Group title={layer === 'foam' ? 'Foam pieces' : 'Fur pieces'} right={check.busy || !result ? <span className="muted small">checking…</span> : undefined}>
        {layer === 'foam' && (
          <p className="muted small">
            The stretch of each piece of the <b>foam base</b>, measured through the middle of the foam (glued along the brown seams of Foam
            seams). Foam bends one way easily but resists curving two ways at once, and its glued edges cannot ease in any fullness: a piece
            over {pct(foamLim.limit)}% will ripple, so add a dart or a seam at its red spot. Yellow pieces ({pct(foamLim.snug)}–
            {pct(foamLim.limit)}%) fit with care. Pieces narrower than {foamLim.narrow} mm are hard to cut and glue.
            {foamEdited &&
              ' Once the foam seams are edited, the pieces are traced from them, so a piece you did not touch can read a point or so differently from the built-in foam.'}
          </p>
        )}
        {layer === 'fur' && (
        <p className="muted small">
          Fur only stretches so far. A piece that has to curve too much (over {Math.round(STRETCH_LIMIT * 100)}% stretch) will pucker or
          pull: add a seam through the red spot. Yellow pieces ({Math.round(STRETCH_SNUG * 100)}–{Math.round(STRETCH_LIMIT * 100)}%) fit if
          the fur's stretch runs the right way. Pieces narrower than {NARROW_PIECE} mm are hard to sew.
        </p>
        )}
        {furCheckShowsCuts(check) && (
          <p className="muted small">
            Dashed lines: the pattern {layer === 'foam' ? 'cuts a foam piece' : 'splits a piece'} there by itself because it is too curved to
            lie flat. Click one to keep it as a seam, or add {layer === 'foam' ? 'a dart or a seam' : 'a seam'} to choose where.
          </p>
        )}
        {result?.bevels?.map((b) => (
          <p key={b.id} className="warn small">
            Very steep bevel: {b.name}
            {b.pair ? ' (both sides)' : ''} needs up to {Math.round(b.max)}° on each edge ({FOAM_STEEP_BEVEL}° or more is hard to cut
            cleanly). Split the corner between two seams.
          </p>
        ))}
        {result?.layoutFailed && <p className="warn small">The seams could not be worked out, so the standard seams are used.</p>}
        {dangling.length > 0 && (
          <p className="warn small">
            {dangling.map((id) => layout.byId.get(id)?.name ?? id).join(', ')} {dangling.length > 1 ? 'have' : 'has'} an end that does not
            meet another seam, so {dangling.length > 1 ? 'they do' : 'it does'} not divide the {layer === 'foam' ? 'foam' : 'fur'} there.
          </p>
        )}
        {problems.length === 0 && pieces.length > 0 && <p className="small ok-text">Every piece can be cut in one.</p>}
        <table className="check-table">
          <tbody>
            {pieces.map((p) => (
              <tr key={p.key}>
                <td>
                  <span className="swatch sm" style={{ background: p.color }} />
                </td>
                <td>
                  {p.name}
                  {p.side === 'C' ? '' : p.pair ? ' ×2' : p.side === 'L' ? ' (left)' : ' (right)'}
                </td>
                <td className="num">{stretchPct(p, layer)}%</td>
                <td>
                  <span className={`check-badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
    </Group>
    {layer === 'foam' && foamBase && <ArrangeFoam compact />}
    </>
  )
}
