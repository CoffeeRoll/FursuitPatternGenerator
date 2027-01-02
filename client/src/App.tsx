import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { baseDef, baseHasDetails } from './model/bases'
import Viewport from './components/Viewport'
import { RenderHairline, RenderPanel, RenderSheetControls } from './components/RenderPanel'
import { PickCard } from './components/PickCard'
import { Editor } from './components/Editor'
import { Icon, type IconName } from './components/Icons'
import { activeSeamLayer, CHECK_TINT, stretchTintShown } from './state/seamActions'
import { SeamLegend } from './components/SeamLegend'
import { furCheckKey, useFurCheck } from './hooks/useFurCheck'
import type { PieceTint } from './render/paintTexture'
import PatternView from './components/PatternView'
import PrintView from './components/PrintView'
import { useHeadScene } from './hooks/useHeadScene'
import { detailMode, printedFoamTab, storedCheck, useStore, viewTool, type CameraView, type Category, type ViewOptions, type ViewTool } from './state/store'
import type { SeamLayer } from './model/regions'
import { exportProject, importProjectFile, okToReplaceProject, saveProject } from './state/projectActions'
import { PIECES } from './state/project'
import StartPage from './components/StartPage'
import { AboutDialog } from './components/About'
import { PawDesignPage } from './components/paws/PawDesignPage'
import { PawPatternView } from './components/paws/PawPatternView'
import { PILE_MAX, PILE_MIN, type Design } from './model/design'
import type { FitReport } from './model/fit'
import type { FurCheck } from './pattern/buildPattern'
import { isPhoneMode, useCoarsePointer, useCompactBar, useLayoutMode } from './hooks/useLayoutMode'
import { seamCommand, useSeamDraft, type SeamDraftState } from './state/seamDraft'
import { seamsToggleWhy, touchHint } from './viewTools'
import './App.css'
import './mobile.css'

const CAMERAS: { id: CameraView; label: string; title?: string }[] = [
  { id: 'three-quarter', label: '¾', title: 'Three-quarter view' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
  { id: 'back', label: 'Back' },
  { id: 'eyes', label: 'Eyes', title: 'Look out of the head from between the wearer’s eyes (drag to look around)' },
]

const TOOLS: { id: ViewTool; label: string; icon: IconName; help: string }[] = [
  { id: 'orbit', label: 'Orbit', icon: 'orbit', help: 'Drag to turn the head; click a part to edit it' },
  { id: 'paint', label: 'Paint', icon: 'paint', help: 'Click a fur piece, an ear, the fur neck, the hair or the cheek fluff to fill it with the colour and pile above' },
  { id: 'draw', label: 'Draw seam', icon: 'draw', help: 'Click to place seam points; click the start or another seam to finish' },
  { id: 'move', label: 'Move seam', icon: 'move', help: 'Drag seam handles to move them; click a seam to select it' },
  { id: 'dart', label: 'Add dart', icon: 'dart', help: 'Click a foam seam or an opening where the dart starts, then where its tip goes' },
]

/** Close a popup when the pointer goes down outside it or Escape is pressed. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}

function FileMenu({
  onHome,
  onImport,
  onExport,
  onSaveAsNew,
  onAbout,
}: {
  onHome: () => void
  onImport: () => void
  onExport: () => void
  onSaveAsNew: (() => void) | null
  onAbout: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const run = (f: () => void) => () => {
    setOpen(false)
    f()
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="btn ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        File <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="menu" role="menu">
          <button type="button" role="menuitem" onClick={run(onHome)}>
            Projects and pieces…
          </button>
          <button type="button" role="menuitem" onClick={run(onImport)}>
            Import a project file…
          </button>
          <button type="button" role="menuitem" onClick={run(onExport)}>
            Export the project (.json)
          </button>
          {onSaveAsNew && (
            <button type="button" role="menuitem" onClick={run(onSaveAsNew)}>
              Save as a new project
            </button>
          )}
          <button type="button" role="menuitem" className="menu-about" aria-haspopup="dialog" onClick={run(onAbout)}>
            About
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The compact top bar's ⋯ menu (phones and narrow tablets): the project name, Save, Save as new, the project page,
 * Import and Export, which do not fit in one row at 320 px. A dot on the button shows unsaved changes.
 */
function MoreMenu({
  name,
  onName,
  dirty,
  onSave,
  onSaveAsNew,
  onHome,
  onImport,
  onExport,
  onAbout,
}: {
  name: string
  onName: (name: string) => void
  dirty: boolean
  onSave: () => void
  onSaveAsNew: (() => void) | null
  onHome: () => void
  onImport: () => void
  onExport: () => void
  onAbout: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const run = (f: () => void) => () => {
    setOpen(false)
    f()
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <button
        type="button"
        className="btn ghost icon-only topbar-more"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={dirty ? 'Project and file (unsaved changes)' : 'Project and file'}
        onClick={() => setOpen(!open)}
      >
        ⋯{dirty && <span className="unsaved-dot" aria-hidden />}
      </button>
      {open && (
        <div className="menu more-menu" role="dialog" aria-label="Project and file">
          <label className="more-name">
            <span>Project name{dirty ? ' · unsaved' : ''}</span>
            <input value={name} onChange={(e) => onName(e.target.value)} />
          </label>
          <button type="button" className="more-save" onClick={run(onSave)}>
            Save
          </button>
          {onSaveAsNew && (
            <button type="button" onClick={run(onSaveAsNew)}>
              Save as a new project
            </button>
          )}
          <button type="button" onClick={run(onHome)}>
            Projects and pieces
          </button>
          <button type="button" onClick={run(onImport)}>
            Import a project file…
          </button>
          <button type="button" onClick={run(onExport)}>
            Export the project (.json)
          </button>
          <button type="button" className="menu-about" aria-haspopup="dialog" onClick={run(onAbout)}>
            About
          </button>
        </div>
      )}
    </div>
  )
}

function TopBar() {
  const projectName = useStore((s) => s.projectName)
  const piece = useStore((s) => s.piece)
  const goStart = useStore((s) => s.goStart)
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const setName = useStore((s) => s.setName)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const canUndo = useStore((s) => (s.piece === 'handpaws' ? s.pawPast : s.past).length > 0)
  const canRedo = useStore((s) => (s.piece === 'handpaws' ? s.pawFuture : s.future).length > 0)
  const savedId = useStore((s) => s.savedId)
  const dirty = useStore((s) => s.dirty)
  const fileRef = useRef<HTMLInputElement>(null)
  const [about, setAbout] = useState(false)
  // phones and narrow tablets: one row with short step names; the name and file actions move into the ⋯ menu
  const compact = useCompactBar()
  const pieceName = PIECES.find((p) => p.id === piece)?.name ?? 'Head'
  const home = () => goStart('pieces')
  const pickFile = () => {
    if (okToReplaceProject('Import another project')) fileRef.current?.click()
  }

  return (
    <header className={compact ? 'topbar compact' : 'topbar'}>
      <button
        type="button"
        className={compact ? 'btn ghost icon-only home-btn' : 'brand home-btn'}
        onClick={home}
        title="Project home: the project’s pieces, saved projects and files"
        aria-label={`Project home (designing the ${pieceName.toLowerCase()})`}
      >
        <span className="logo" aria-hidden>
          ◆
        </span>
        {!compact && <span className="piece-name">{pieceName}</span>}
      </button>
      {!compact && <input className="design-name" value={projectName} onChange={(e) => setName(e.target.value)} aria-label="Project name" />}
      {!compact && dirty && <span className="muted small">unsaved</span>}
      <nav className="page-switch">
        <button type="button" className={page === 'design' ? 'active' : ''} onClick={() => setPage('design')}>
          {compact ? 'Design' : '1 · Design'}
        </button>
        <button type="button" className={page === 'pattern' ? 'active' : ''} onClick={() => setPage('pattern')}>
          {compact ? 'Pattern' : '2 · Pattern'}
        </button>
        {piece !== 'handpaws' && (
          <button type="button" className={page === 'print' ? 'active' : ''} onClick={() => setPage('print')}>
            {compact ? 'Print' : '3 · 3D print'}
          </button>
        )}
      </nav>
      <div className="spacer" />
      <button type="button" className="btn ghost icon-only" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
        ↶
      </button>
      <button type="button" className="btn ghost icon-only" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
        ↷
      </button>
      {compact ? (
        <MoreMenu
          name={projectName}
          onName={setName}
          dirty={dirty}
          onSave={() => saveProject()}
          onSaveAsNew={savedId ? () => saveProject(true) : null}
          onHome={home}
          onImport={pickFile}
          onExport={exportProject}
          onAbout={() => setAbout(true)}
        />
      ) : (
        <FileMenu
          onHome={home}
          onImport={pickFile}
          onExport={exportProject}
          onSaveAsNew={savedId ? () => saveProject(true) : null}
          onAbout={() => setAbout(true)}
        />
      )}
      {about && <AboutDialog onClose={() => setAbout(false)} />}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (f) await importProjectFile(f)
          e.target.value = ''
        }}
      />
      {!compact && (
        <button type="button" className="btn primary" onClick={() => saveProject()}>
          Save
        </button>
      )}
    </header>
  )
}

/** The hint under the tools, naming the layer the seam tools change: the fur seams or the foam base's seams. */
function toolHint(tool: ViewTool, layer: SeamLayer): string {
  if (layer === 'foam')
    return tool === 'orbit'
      ? 'Foam base: drag to turn the head. Pick Move seam, Draw seam or Add dart on the left to change the foam seams.'
      : `Foam seams: ${TOOLS.find((t) => t.id === tool)!.help.toLowerCase()}`
  return tool === 'orbit'
    ? 'Drag to turn the head. Pick a tool on the left to change the fur seams or paint pieces.'
    : `${tool === 'paint' ? 'Fur colours' : 'Fur seams'}: ${TOOLS.find((t) => t.id === tool)!.help.toLowerCase()}`
}

/** The tools on the 3D view: they work whichever editor tab is open. */
function ToolPalette() {
  const tool = useStore(viewTool)
  const setTool = useStore((s) => s.setTool)
  const foam = useStore(activeSeamLayer) === 'foam'
  // A printed base's Foam seams sub-tab: no seams to edit and no fur shown, so Orbit only.
  const shell = useStore(printedFoamTab)
  return (
    <div className="tool-palette" role="toolbar" aria-label="Tools" aria-orientation="vertical">
      {/* Add dart is for the foam base only. */}
      {TOOLS.filter((t) => t.id !== 'dart' || foam).map((t) => (
        <button
          key={t.id}
          type="button"
          className={tool === t.id ? 'active' : ''}
          aria-pressed={tool === t.id}
          disabled={(foam && t.id === 'paint') || (shell && t.id !== 'orbit')}
          title={
            shell && t.id !== 'orbit'
              ? `${t.label}: a printed base has no seams to edit here; change the fur in Fur seams`
              : foam && t.id === 'paint'
                ? 'Paint: the foam has no colours; paint the fur in Fur seams'
                : `${t.label}: ${t.help}`
          }
          onClick={() => setTool(t.id)}
        >
          <Icon name={t.icon} />
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Colours already in the design, for quick picks in the paint bar. */
function designSwatches(d: Design): string[] {
  const out: string[] = []
  const add = (c: string) => {
    const k = c.toLowerCase()
    if (!out.includes(k)) out.push(k)
  }
  add(d.colors.base)
  for (const m of d.markings) if (m.enabled) add(m.color)
  for (const f of d.furLayout.fills) if (f.color) add(f.color)
  add(d.colors.earOuter)
  add(d.colors.innerEar)
  return out.slice(0, 10)
}

/** Options for the Paint tool: what a click fills a piece with. */
function PaintBar() {
  const design = useStore((s) => s.design)
  const ed = useStore((s) => s.seamEditor)
  const setSeamEditor = useStore((s) => s.setSeamEditor)
  const swatches = useMemo(() => designSwatches(design), [design])
  const pile = ed.fillPile
  return (
    <div className="paint-bar" role="toolbar" aria-label="Paint options">
      <div className="paint-group">
        <span className="paint-label">Colour</span>
        <input
          type="color"
          value={ed.fillColor}
          onChange={(e) => setSeamEditor({ fillColor: e.target.value, erase: false })}
          aria-label="Fill colour"
          disabled={ed.erase}
        />
        <div className="swatches">
          {swatches.map((c) => (
            <button
              key={c}
              type="button"
              className={`swatch ${!ed.erase && ed.fillColor.toLowerCase() === c ? 'active' : ''}`}
              style={{ background: c }}
              title={c}
              aria-label={`Use ${c}`}
              onClick={() => setSeamEditor({ fillColor: c, erase: false })}
            />
          ))}
        </div>
      </div>
      <div className="paint-group">
        <span className="paint-label">Pile</span>
        <div className="seg small">
          <button type="button" className={pile === null ? 'active' : ''} onClick={() => setSeamEditor({ fillPile: null })} title="Keep the piece’s pile length">
            Keep
          </button>
          <button
            type="button"
            className={pile !== null ? 'active' : ''}
            onClick={() => setSeamEditor({ fillPile: pile ?? design.fur.pile })}
            title="Set the pile length of the pieces you fill"
          >
            Set
          </button>
        </div>
        {pile !== null && (
          <>
            <input
              type="range"
              min={PILE_MIN}
              max={PILE_MAX}
              step={0.5}
              value={pile}
              aria-label="Fill pile length"
              onChange={(e) => setSeamEditor({ fillPile: Number(e.target.value) })}
            />
            <span className="paint-value">{Math.round(pile)} mm</span>
          </>
        )}
      </div>
      <div className="paint-group">
        <div className="seg small">
          <button type="button" className={ed.fillMirror ? 'active' : ''} onClick={() => setSeamEditor({ fillMirror: true })} title="Fill the matching piece on the other side too">
            Both sides
          </button>
          <button type="button" className={!ed.fillMirror ? 'active' : ''} onClick={() => setSeamEditor({ fillMirror: false })} title="Fill only the piece you click">
            One side
          </button>
        </div>
        <button
          type="button"
          className={`btn small ${ed.erase ? 'active' : 'ghost'}`}
          aria-pressed={ed.erase}
          onClick={() => setSeamEditor({ erase: !ed.erase })}
          title="Click pieces to take their own colour and pile off again"
        >
          Clear
        </button>
      </div>
    </div>
  )
}

type ViewChoice = 'flat' | 'fluffy' | 'realistic' | 'base' | 'baseColors'

/** Why the view menu is locked: the Seams tab edits the fur pattern or the foam base, the seam and paint tools work on flat fur colours. */
const VIEW_LOCK_WHY = {
  seams: 'The Seams tab edits the fur pattern, so it shows the fur colours; open another tab to change the view',
  foam: 'Foam seams edits the foam base, so it shows the foam pieces in foam shades; open another tab to change the view',
  tool: 'The seam and paint tools show flat fur colours; pick Orbit to change the view',
  printed: 'A printed base has no seams, so Foam seams shows the bare printed shell; open another tab to change the view',
  details: 'The Details tab shapes the base, so it shows the bare foam base; open another tab to change the view',
  detailsPrinted: 'The Details tab shapes the base, so it shows the bare printed base; open another tab to change the view',
}

/** The looks the view menu offers (and the phone View sheet), with the one in use. */
function viewChoices(view: ViewOptions, printed: boolean, setView: (v: Partial<ViewOptions>) => void) {
  const current: ViewChoice =
    view.mode === 'base' ? (view.baseColors ? 'baseColors' : 'base') : view.realistic ? 'realistic' : view.fluffy ? 'fluffy' : 'flat'
  const base = printed ? 'Printed base' : 'Foam base'
  const items: { id: ViewChoice; label: string; help: string; apply: () => void }[] = [
    { id: 'flat', label: 'Fur colours', help: 'Flat colours with the seams; fastest', apply: () => setView({ mode: 'fur', fluffy: false, realistic: false }) },
    { id: 'fluffy', label: 'Fluffy fur', help: 'Quick fur pile preview', apply: () => setView({ mode: 'fur', fluffy: true, realistic: false }) },
    { id: 'realistic', label: 'Realistic fur', help: 'Individual hair strands, refined while the view is still (slow)', apply: () => setView({ mode: 'fur', realistic: true }) },
    { id: 'base', label: base, help: printed ? 'The 3D printed shell' : 'The foam base and its panels', apply: () => setView({ mode: 'base', baseColors: false }) },
    { id: 'baseColors', label: `${base} under the fur colours`, help: 'The base’s panels with the fur colours where they fall: a quick preview without fur', apply: () => setView({ mode: 'base', baseColors: true }) },
  ]
  return { current, items }
}

function ViewMenu({ locked, printed }: { locked: keyof typeof VIEW_LOCK_WHY | null; printed: boolean }) {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const { current, items } = viewChoices(view, printed, setView)
  const label =
    locked === 'foam' || locked === 'details'
      ? 'Foam base'
      : locked === 'printed' || locked === 'detailsPrinted'
        ? 'Printed base'
        : locked
          ? 'Fur colours'
          : items.find((i) => i.id === current)!.label
  return (
    <div className="menu-wrap" ref={ref}>
      <button
        type="button"
        className="view-menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!!locked}
        title={locked ? VIEW_LOCK_WHY[locked] : 'How the head is drawn'}
        onClick={() => setOpen(!open)}
      >
        <Icon name="eye" size={16} />
        {label}
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              role="menuitemradio"
              aria-checked={i.id === current}
              className={i.id === current ? 'active' : ''}
              onClick={() => {
                i.apply()
                setOpen(false)
              }}
            >
              <span>{i.label}</span>
              <small>{i.help}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** The Show toggles (seams, the wearer's head, the mesh): in the view tool bar, and in the View sheet on phones. */
function ShowToggles({
  view,
  seamMode,
  furry,
  printedFoam,
  detailing = false,
}: {
  view: ViewOptions
  seamMode: boolean
  furry: boolean
  printedFoam: boolean
  /** The Details tab: the bare base, with no seams or wearer to show. */
  detailing?: boolean
}) {
  const setView = useStore((s) => s.setView)
  return (
    <>
      <button
        type="button"
        className={!detailing && (seamMode || (view.showSeams && !furry)) ? 'active' : ''}
        aria-pressed={!detailing && (seamMode || (view.showSeams && !furry))}
        disabled={furry || seamMode || printedFoam || detailing}
        title={seamsToggleWhy(furry, printedFoam) ?? 'Show the seams'}
        onClick={() => setView({ showSeams: !view.showSeams })}
      >
        Seams
      </button>
      <button
        type="button"
        className={view.showWearer && !detailing ? 'active' : ''}
        aria-pressed={view.showWearer && !detailing}
        disabled={detailing}
        title="Show the wearer’s head inside"
        onClick={() => setView({ showWearer: !view.showWearer })}
      >
        Wearer
      </button>
      <button type="button" className={view.wireframe ? 'active' : ''} aria-pressed={view.wireframe} title="Show the mesh" onClick={() => setView({ wireframe: !view.wireframe })}>
        Wire
      </button>
      <button type="button" className={view.ruler ? 'active' : ''} aria-pressed={view.ruler} title="Show the size in mm" onClick={() => setView({ ruler: !view.ruler })}>
        Ruler
      </button>
    </>
  )
}

interface Chip {
  id: string
  text: string
  level: 'warn' | 'bad'
  title: string
  go: [Category, string]
}

const BAD_PIECE: FurCheck['pieces'][number]['status'][] = ['stretch', 'narrow', 'failed']

/** Problems with the design, each pointing at the tab that fixes it. */
function problemChips(fit: FitReport | null, check: FurCheck | null, foamBase = false): Chip[] {
  const out: Chip[] = []
  if (fit && fit.status !== 'ok')
    out.push({
      id: 'fit',
      text: fit.status === 'tight' ? 'Fit: tight' : 'Fit: too small',
      level: fit.status === 'tight' ? 'warn' : 'bad',
      title: 'The head is close to or inside the wearer’s head; see Fit › Fit check',
      go: ['fit', 'check'],
    })
  if (fit?.vision && fit.vision.status !== 'clear')
    out.push({
      id: 'vision',
      text: fit.vision.status === 'one' ? 'Vision: one eye blocked' : 'Vision: blocked',
      level: 'warn',
      title: 'The wearer can’t see straight ahead through the eyes; see Eyes › Vision',
      go: ['eyes', 'vision'],
    })
  if (fit?.fur?.visionBlocked)
    out.push({ id: 'eyefur', text: 'Fur over the eyes', level: 'warn', title: 'Long fur around the eyes may block the view; see Colour & fur › Base fur', go: ['color', 'base'] })
  if (check) {
    const bad = check.pieces.filter((p) => BAD_PIECE.includes(p.status)).length
    const open = check.dangling.length
    if (bad || open)
      out.push({
        id: 'seams',
        // On a foam base the foam has a check of its own: say this one counts fur pieces.
        text: [bad ? `${bad} ${foamBase ? 'fur ' : ''}piece${bad === 1 ? '' : 's'} won’t lie flat` : '', open ? `${open} open seam${open === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '),
        level: 'warn',
        title: `Some fur pieces stretch too much or are too narrow; see Seams › Check${foamBase ? ' › Fur pieces' : ''}`,
        go: ['seams', 'check'],
      })
  }
  return out
}

function StatusChips({ fit }: { fit: FitReport | null }) {
  const setCategory = useStore((s) => s.setCategory)
  const design = useStore((s) => s.design)
  const furCheck = useStore((s) => s.furCheck)
  const patternSettings = useStore((s) => s.pattern.settings)
  const check = furCheck.result && furCheck.key === furCheckKey(design, patternSettings) ? furCheck.result : null
  const setSeamEditor = useStore((s) => s.setSeamEditor)
  const chips = problemChips(fit, check, design.features.baseType === 'foam')
  // The seams chip counts fur pieces, so it opens Check on the fur pieces (set before the tab, so the tools follow the layer).
  const go = (c: Chip) => {
    if (c.id === 'seams') setSeamEditor({ checkLayer: 'fur', selected: null })
    setCategory(c.go[0], c.go[1])
  }
  if (!fit) return null
  const size = `${Math.round(fit.head.width)} × ${Math.round(fit.head.height)} × ${Math.round(fit.head.length)} mm`
  const furSize = fit.fur ? `with fur ${Math.round(fit.fur.finished.width)} × ${Math.round(fit.fur.finished.height)} × ${Math.round(fit.fur.finished.length)} mm` : ''
  return (
    <div className="status-chips">
      {chips.length === 0 ? (
        <button type="button" className="chip ok" onClick={() => setCategory('fit', 'check')} title="The head fits the wearer and they can see out">
          ✓ Fits and sees out
        </button>
      ) : (
        chips.map((c) => (
          <button key={c.id} type="button" className={`chip ${c.level}`} onClick={() => go(c)} title={c.title}>
            {c.level === 'bad' ? '✕' : '!'} {c.text}
          </button>
        ))
      )}
      {design.base && design.base !== 'classic' && (
        <span className="chip-size" title={baseDef(design.base).hint}>
          Base: {baseDef(design.base).label}
        </span>
      )}
      <span className="chip-size" title={furSize ? `Finished size ${furSize}` : undefined}>
        {size}
      </span>
    </div>
  )
}

/** Finish / Undo point / Cancel for a seam being drawn or a dart being added: the Enter, Backspace and Esc keys on touch screens. */
function DraftBar({ draft, floating = false }: { draft: NonNullable<SeamDraftState['draft']>; floating?: boolean }) {
  const seam = draft.kind === 'seam'
  return (
    <div className={floating ? 'draft-bar floating' : 'draft-bar'} role="toolbar" aria-label={seam ? 'Seam being drawn' : 'Dart being added'}>
      <span className="draft-what">{seam ? `${draft.points} point${draft.points === 1 ? '' : 's'}` : 'Tap where the tip goes'}</span>
      {seam && (
        <button type="button" className="btn draft-undo" onClick={() => seamCommand('undo')}>
          Undo point
        </button>
      )}
      {seam && (
        <button type="button" className="btn primary draft-finish" disabled={draft.points < 2} onClick={() => seamCommand('finish')}>
          Finish
        </button>
      )}
      <button type="button" className="btn draft-cancel" onClick={() => seamCommand('cancel')}>
        Cancel
      </button>
    </div>
  )
}

/**
 * Phones: the view's tool bars folded into two buttons and a full-screen toggle. Tool opens a menu of the tools with
 * their help (and why one is off); View opens a sheet with the look, the Show toggles, the camera views, the jaw
 * preview and the base-colours note.
 */
function CompactViewBar({
  view,
  locked,
  printed,
  seamMode,
  furry,
  printedFoam,
  jaw,
  baseColorsNote,
  full,
  onFull,
}: {
  view: ViewOptions
  locked: keyof typeof VIEW_LOCK_WHY | null
  printed: boolean
  seamMode: boolean
  furry: boolean
  printedFoam: boolean
  jaw: boolean
  baseColorsNote: boolean
  full: boolean
  onFull: () => void
}) {
  const tool = useStore(viewTool)
  const setTool = useStore((s) => s.setTool)
  const foam = useStore(activeSeamLayer) === 'foam'
  const storeView = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const cameraView = useStore((s) => s.camera.view)
  const setCamera = useStore((s) => s.setCamera)
  const [menu, setMenu] = useState<'tool' | 'view' | null>(null)
  const close = useCallback(() => setMenu(null), [])
  const ref = useDismiss(menu !== null, close)
  const current = TOOLS.find((t) => t.id === tool) ?? TOOLS[0]
  const { current: look, items } = viewChoices(storeView, printed, setView)
  const off = (id: ViewTool) =>
    printedFoam && id !== 'orbit'
      ? 'A printed base has no seams to edit here; change the fur in Fur seams'
      : foam && id === 'paint'
        ? 'The foam has no colours; paint the fur in Fur seams'
        : null
  const toggle = (m: 'tool' | 'view') => setMenu(menu === m ? null : m)
  return (
    <div className="cvb" ref={ref}>
      <button type="button" className="cvb-btn cvb-tool" aria-haspopup="menu" aria-expanded={menu === 'tool'} onClick={() => toggle('tool')}>
        <Icon name={current.icon} size={18} />
        <span>{current.label}</span>
        <Icon name="chevron" size={14} />
      </button>
      <button type="button" className="cvb-btn cvb-view" aria-haspopup="dialog" aria-expanded={menu === 'view'} onClick={() => toggle('view')}>
        <Icon name="eye" size={18} />
        <span>View</span>
        <Icon name="chevron" size={14} />
      </button>
      <button type="button" className="cvb-btn cvb-full" aria-pressed={full} aria-label={full ? 'Back to the panel' : 'Full screen view'} onClick={onFull}>
        {full ? '⤡' : '⤢'}
      </button>
      {menu === 'tool' && (
        <div className="cvb-sheet tool-menu" role="menu" aria-label="Tools">
          {TOOLS.filter((t) => t.id !== 'dart' || foam).map((t) => {
            const why = off(t.id)
            return (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={tool === t.id}
                className={tool === t.id ? 'active' : ''}
                disabled={!!why}
                onClick={() => {
                  setTool(t.id)
                  close()
                }}
              >
                <Icon name={t.icon} size={20} />
                <span className="tool-menu-text">
                  <span>{t.label}</span>
                  <small>{why ?? t.help.replace(/\bClick/g, 'Tap').replace(/\bclick/g, 'tap')}</small>
                </span>
              </button>
            )
          })}
        </div>
      )}
      {menu === 'view' && (
        <div className="cvb-sheet view-sheet" role="dialog" aria-label="View">
          <div className="sheet-head">
            <strong>View</strong>
            <button type="button" className="sheet-close" aria-label="Close" onClick={close}>
              ✕
            </button>
          </div>
          <div className="sheet-group" role="group" aria-label="Look">
            {locked && <p className="sheet-note">{VIEW_LOCK_WHY[locked]}</p>}
            {items.map((i) => (
              <Fragment key={i.id}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!locked && i.id === look}
                  className={!locked && i.id === look ? 'sheet-item active' : 'sheet-item'}
                  disabled={!!locked}
                  onClick={i.apply}
                >
                  <span>{i.label}</span>
                  <small>{i.help}</small>
                </button>
                {/* the realistic render's quality, progress and Save image, under its look */}
                {!locked && i.id === 'realistic' && look === 'realistic' && <RenderSheetControls />}
              </Fragment>
            ))}
          </div>
          <div className="sheet-label">Show</div>
          <div className="seg" role="group" aria-label="Show">
            <ShowToggles view={view} seamMode={seamMode} furry={furry} printedFoam={printedFoam} detailing={locked === 'details' || locked === 'detailsPrinted'} />
          </div>
          {!seamMode && seamsToggleWhy(furry, printedFoam) && <p className="sheet-note">{seamsToggleWhy(furry, printedFoam)}</p>}
          <div className="sheet-label">Camera</div>
          <div className="seg" role="group" aria-label="Camera">
            {CAMERAS.map((c) => (
              <button key={c.id} type="button" title={c.title} className={cameraView === c.id ? 'active' : ''} onClick={() => setCamera(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          {jaw && (
            <label className="sheet-jaw">
              <span>Jaw (preview only)</span>
              <input type="range" min={0} max={35} step={0.5} value={storeView.jawOpen} onChange={(e) => setView({ jawOpen: Number(e.target.value) })} />
              <span className="jaw-value">{Math.round(storeView.jawOpen)}°</span>
            </label>
          )}
          {baseColorsNote && (
            <p className="sheet-note">
              {printed ? 'Printed base under the fur colours. Brown lines: the base’s panel lines.' : 'Foam base under the fur colours. Brown lines: foam seams.'} Colours: where
              the fur colours fall.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * On the 3D view while the Wearer view or the Eyes camera is on: the fur is hidden (or the view is from inside), so
 * say so and give a one-tap way back. `compact`: the phone's dock line.
 */
function WearerNotice({ pov, furry, compact = false }: { pov: boolean; furry: boolean; compact?: boolean }) {
  const setView = useStore((s) => s.setView)
  const setCamera = useStore((s) => s.setCamera)
  const text = pov
    ? compact
      ? 'Looking out as the wearer'
      : 'Looking out through the eyes, as the wearer.'
    : compact
      ? furry
        ? 'Wearer view · fur hidden'
        : 'Wearer view'
      : `Wearer view: the head is see-through${furry ? ' and the fur is hidden' : ''}.`
  const action = pov ? 'Back to ¾ view' : furry ? 'Show the fur' : 'Hide the wearer'
  return (
    <div className={compact ? 'dock-hint wearer' : 'tool-hint wearer'} role="status">
      <span>{text}</span>
      <button type="button" onClick={() => (pov ? setCamera('three-quarter') : setView({ showWearer: false }))}>
        {action}
      </button>
    </div>
  )
}

function DesignPage() {
  const design = useStore((s) => s.design)
  const category = useStore((s) => s.category)
  const tool = useStore(viewTool)
  // Seams › Foam seams on a printed base: the bare printed shell, nothing to edit (it has no seams).
  const printedFoam = useStore(printedFoamTab)
  const storeView = useStore((s) => s.view)
  const view = useMemo(() => (printedFoam ? { ...storeView, mode: 'base' as const, baseColors: false, showSeams: false } : storeView), [printedFoam, storeView])
  const cameraView = useStore((s) => s.camera.view)
  const setView = useStore((s) => s.setView)
  const setCamera = useStore((s) => s.setCamera)
  const setPage = useStore((s) => s.setPage)
  // On phones "Make pattern" sits at the end of the panel instead of floating over the small 3D view, and the view's
  // tool bars fold into the compact bar, with a dock of the hint and chips at the bottom of the view.
  const mode = useLayoutMode()
  const phone = isPhoneMode(mode)
  // A seam being drawn or a dart being added: Finish / Undo point / Cancel buttons on touch screens (keys on a desktop).
  const coarse = useCoarsePointer()
  const seamDraft = useSeamDraft((s) => s.draft)
  // Full-screen 3D view (phones and tablets): the panel is hidden until the toggle is tapped again.
  const [full, setFull] = useState(false)
  const viewFull = full && mode !== 'desktop'
  const printed = design.features.baseType === 'printed'
  // The seam and paint tools work on the flat fur colours; the Seams tab shows them too.
  const seamMode = tool !== 'orbit' || (category === 'seams' && !printedFoam)
  const draftBar = seamDraft && seamMode && (mode !== 'desktop' || coarse) ? seamDraft : null
  // The Details tab shapes the bare base with tools of its own.
  const detailTool = useStore(detailMode)
  const detailing = !!detailTool && baseHasDetails(design.base)
  // Seams › Foam seams (and Check of the foam pieces) shows the foam base in foam shades, never the fur colours.
  const seamLayer = useStore(activeSeamLayer)
  const paintMode = seamMode ? (seamLayer === 'foam' ? 'foam' : 'fur') : view.mode === 'fur' && !detailing ? 'fur' : printed ? 'printed' : 'foam'
  const furry = !seamMode && !detailing && view.mode === 'fur' && (view.fluffy || view.realistic)
  useFurCheck(seamMode)
  // the check of the layer shown (each layer keeps its own; the status chips read the fur's)
  const furCheck = useStore((s) => storedCheck(s, seamLayer).result)
  const tintShown = useStore(stretchTintShown)
  const tint = useMemo<PieceTint | null>(() => {
    // only in the Seams tab, with its legend, whatever the tool
    if (!tintShown || !furCheck || furCheck.layer !== seamLayer) return null
    const m: PieceTint = new Map()
    for (const p of furCheck.pieces) {
      const c = CHECK_TINT[p.status]
      if (!c) continue
      m.set(p.key, c)
      if (p.pair) m.set(p.key.replace('-L', '-R'), c)
    }
    return m
  }, [tintShown, furCheck, seamLayer])
  // The base in the design's colours (no fur): a quick look at the finished colours on the base's panels.
  const baseColors = !seamMode && !detailing && view.mode === 'base' && view.baseColors
  const viewLock: keyof typeof VIEW_LOCK_WHY | null =
    category === 'seams' ? (printedFoam ? 'printed' : seamLayer === 'foam' ? 'foam' : 'seams') : seamMode ? 'tool' : detailing ? (printed ? 'detailsPrinted' : 'details') : null
  const realisticShown = !seamMode && !detailing && view.mode === 'fur' && view.realistic && !view.wireframe && !view.showWearer
  // The Wearer view (see-through head, no fur) or the Eyes camera: say so on the view, with a way back to the fur.
  const pov = cameraView === 'eyes'
  const wearerShown = !seamMode && !detailing && !printedFoam && (view.showWearer || pov)
  const { scene, regions, texture, furMask, eyeTexture, eyeTextureR, fit, mouthScene, paintVersion } = useHeadScene(
    design,
    paintMode,
    // In seam mode the seam editor draws every seam of the fur pattern (layout and colour seams).
    !seamMode && !detailing && view.showSeams && !furry,
    tint,
    baseColors,
    // Foam seams: each foam piece in a foam shade of its own.
    seamMode && seamLayer === 'foam',
  )

  return (
    <div className={viewFull ? 'design-page view-full' : 'design-page'}>
      <Editor model={scene.model} regions={regions} fit={fit} />
      <main className="viewport">
        <Viewport
          scene={scene}
          texture={texture}
          furMask={furMask}
          paintVersion={paintVersion}
          eyeTexture={eyeTexture}
          eyeTextureR={eyeTextureR}
          mouthScene={design.features.movingJaw || design.features.teeth === 'fangs' ? mouthScene : null}
          baseColor={printed ? '#c3c8d1' : '#e3cf6a'}
          seamEditor={seamMode ? { regions, check: furCheck, layer: seamLayer } : null}
          toolActive={(seamMode && tool !== 'orbit') || (detailing && detailTool === 'sculpt')}
          detailTool={detailing && !seamMode ? detailTool : null}
          bareShell={printedFoam}
          wearerSamples={fit?.samples ?? null}
          vision={fit?.vision ?? null}
          regions={regions}
        />
        {phone ? (
          <CompactViewBar
            view={view}
            locked={viewLock}
            printed={printed}
            seamMode={seamMode}
            furry={furry}
            printedFoam={printedFoam}
            jaw={design.features.movingJaw && !seamMode}
            baseColorsNote={baseColors}
            full={viewFull}
            onFull={() => setFull(!full)}
          />
        ) : (
          <>
          <div className="view-toolbar">
            <ViewMenu
              locked={viewLock}
              printed={printed}
            />
            <div className="seg" role="group" aria-label="Show">
              <span className="seg-label">Show</span>
              <ShowToggles view={view} seamMode={seamMode} furry={furry} printedFoam={printedFoam} detailing={detailing} />
            </div>
            <div className="seg" role="group" aria-label="Camera">
              {CAMERAS.map((c) => (
                <button key={c.id} type="button" title={c.title} className={cameraView === c.id ? 'active' : ''} onClick={() => setCamera(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <ToolPalette />
          </>
        )}
        {tool === 'paint' && <PaintBar />}
        {!phone && seamMode && <div className={seamLayer === 'foam' ? 'tool-hint foam' : 'tool-hint'}>{toolHint(tool, seamLayer)}</div>}
        {!phone && printedFoam && (
          <div className="tool-hint shell">Printed base: drag to turn the head. The shell has no seams; the 3D print page splits it into parts.</div>
        )}
        {!phone && realisticShown && <RenderPanel />}
        {phone && realisticShown && <RenderHairline />}
        {!phone && wearerShown && <WearerNotice pov={pov} furry={furry} />}
        {!seamMode && view.mode === 'fur' && !view.showWearer && cameraView !== 'eyes' && (
          <PickCard regions={regions} below={view.realistic && !view.wireframe} />
        )}
        {!phone && design.features.movingJaw && !seamMode && (
          <label className="jaw-control" title="Preview only: how far the jaw is open">
            <span>Jaw</span>
            <input type="range" min={0} max={35} step={0.5} value={view.jawOpen} onChange={(e) => setView({ jawOpen: Number(e.target.value) })} />
            <span className="jaw-value">{Math.round(view.jawOpen)}°</span>
          </label>
        )}
        {category === 'seams' && !printedFoam && <SeamLegend regions={regions} />}
        {!phone && baseColors && (
          <div className="seam-legend" role="note">
            <div className="seam-legend-title">{printed ? 'Printed' : 'Foam'} base under the fur colours</div>
            <div className="seam-legend-row">
              {printed ? 'Brown lines: the base’s panel lines.' : 'Brown lines: foam seams.'} Colours: where the fur colours fall.
            </div>
          </div>
        )}
        {phone ? (
          <div className="view-dock">
            {draftBar ? (
              <DraftBar draft={draftBar} />
            ) : seamMode || printedFoam ? (
              <div className={seamLayer === 'foam' || printedFoam ? 'dock-hint foam' : 'dock-hint'}>{touchHint(tool, seamLayer, printedFoam)}</div>
            ) : (
              wearerShown && <WearerNotice pov={pov} furry={furry} compact />
            )}
            <StatusChips fit={fit} />
          </div>
        ) : (
          <StatusChips fit={fit} />
        )}
        {!phone && draftBar && <DraftBar draft={draftBar} floating />}
        {mode === 'tablet' && (
          <button type="button" className="cvb-btn cvb-full" aria-pressed={viewFull} aria-label={viewFull ? 'Back to the panel' : 'Full screen view'} onClick={() => setFull(!full)}>
            {viewFull ? '⤡' : '⤢'}
          </button>
        )}
        {!phone && (
          <button type="button" className="btn primary next-btn" onClick={() => setPage('pattern')}>
            Make pattern →
          </button>
        )}
      </main>
    </div>
  )
}

export default function App() {
  const page = useStore((s) => s.page)
  const piece = useStore((s) => s.piece)
  const toast = useStore((s) => s.toast)
  const showToast = useStore((s) => s.showToast)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  useEffect(() => {
    if (!toast) return
    // long enough to read: a longer message stays longer
    const h = window.setTimeout(() => showToast(null), Math.max(3000, toast.length * 55))
    return () => window.clearTimeout(h)
  }, [toast, showToast])

  if (page === 'start')
    return (
      <div className="app start">
        <StartPage />
        {toast && <div className="toast">{toast}</div>}
      </div>
    )
  return (
    <div className="app">
      <TopBar />
      {piece === 'handpaws' ? (
        page === 'pattern' ? <PawPatternView /> : <PawDesignPage />
      ) : page === 'design' ? (
        <DesignPage />
      ) : page === 'pattern' ? (
        <PatternView />
      ) : (
        <PrintView />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
