import { useMemo, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { deleteDesign, getDesign, listDesigns, type DesignSummary } from '../state/savedDesigns'
import { PIECES, UNTITLED_PROJECT, type PieceId } from '../state/project'
import { exportProject, importProjectFile, okToReplaceProject, saveProject } from '../state/projectActions'
import { Icon, type IconName } from './Icons'
import { AboutButton } from './About'
import { Slider } from './Controls'
import { MeasureGuide } from './MeasureGuide'
import { MEASURES, mmIn } from './measures'
import { WEARER_RANGES, type WearerKey } from '../state/wearer'
import './StartPage.css'

/**
 * The start page: first open a project (continue the one in progress, open a saved one, import a file or start a
 * new one), then the wearer's measurements (straight after starting a project), then choose the piece to design.
 */

const PIECE_ICON: Record<PieceId, IconName> = { head: 'head', handpaws: 'handpaw', feetpaws: 'feetpaw', tail: 'tail' }

function pieceNames(ids: PieceId[]): string {
  const names = PIECES.filter((p) => ids.includes(p.id)).map((p) => p.name)
  return names.length ? names.join(', ') : 'No pieces yet'
}

/** “5 minutes ago”, “yesterday”, “3 Mar 2026”. */
function whenText(iso: string | null, now = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const s = Math.round((t - now) / 1000)
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const abs = Math.abs(s)
  if (abs < 45) return 'just now'
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (abs < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day')
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function readSaved(): DesignSummary[] {
  try {
    return listDesigns()
  } catch {
    return []
  }
}

function ProjectStep() {
  const projectName = useStore((s) => s.projectName)
  const started = useStore((s) => s.started)
  const savedId = useStore((s) => s.savedId)
  const dirty = useStore((s) => s.dirty)
  const autosavedAt = useStore((s) => s.autosavedAt)
  const goStart = useStore((s) => s.goStart)
  const loadProject = useStore((s) => s.loadProject)
  const newProject = useStore((s) => s.newProject)
  const showToast = useStore((s) => s.showToast)
  const fileRef = useRef<HTMLInputElement>(null)
  const [naming, setNaming] = useState(false)
  const [newName, setNewName] = useState('')
  const [deletes, setDeletes] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const saved = useMemo(() => readSaved(), [savedId, deletes, dirty])
  const inProgress = (Object.keys(started) as PieceId[]).filter((k) => started[k])
  const hasCurrent = inProgress.length > 0

  const create = () => {
    if (!okToReplaceProject('Start a new project')) return
    newProject(newName)
    setNaming(false)
    setNewName('')
  }

  return (
    <div className="start-step">
      <div className="start-intro">
        <h1>Fursuit Designer</h1>
        <p>
          Design the pieces of a fursuit and get the patterns to make them by hand. Everything for one character is kept together as a
          project, so it saves and exports as a single file.
        </p>
      </div>

      {hasCurrent && (
        <section className="start-section" aria-labelledby="continue-title">
          <h2 id="continue-title">Continue where you left off</h2>
          <div className="project-card current">
            <div className="project-card-text">
              <strong>{projectName}</strong>
              <span className="muted small">
                {pieceNames(inProgress)}
                {autosavedAt ? ` · changed ${whenText(autosavedAt)}` : ''}
              </span>
              {dirty && (
                <span className="small warn-text">
                  {savedId ? 'Has changes since it was saved.' : 'Not saved yet: it is only kept until you start or open another project.'}
                </span>
              )}
            </div>
            <div className="project-card-actions">
              {dirty && (
                <button type="button" className="btn ghost" onClick={() => saveProject()}>
                  Save
                </button>
              )}
              <button type="button" className="btn primary" onClick={() => goStart('pieces')}>
                Continue
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="start-section" aria-labelledby="new-title">
        <h2 id="new-title">{hasCurrent ? 'Or start something else' : 'Get started'}</h2>
        <div className="start-actions">
          {naming ? (
            <form
              className="start-action new-form"
              onSubmit={(e) => {
                e.preventDefault()
                create()
              }}
            >
              <label>
                <span>Project name</span>
                <input autoFocus value={newName} placeholder={UNTITLED_PROJECT} maxLength={80} onChange={(e) => setNewName(e.target.value)} />
              </label>
              <div className="row-buttons">
                <button type="button" className="btn ghost" onClick={() => setNaming(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary">
                  Create project
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="start-action" onClick={() => setNaming(true)}>
              <Icon name="plus" size={26} />
              <strong>Start a new project</strong>
              <span className="muted small">A fresh character: name it, check your measurements, then choose a piece.</span>
            </button>
          )}
          <button
            type="button"
            className="start-action"
            onClick={() => {
              if (okToReplaceProject('Import another project')) fileRef.current?.click()
            }}
          >
            <Icon name="upload" size={26} />
            <strong>Import a project file</strong>
            <span className="muted small">A .fursuit.json file exported from this designer (head designs from before projects work too).</span>
          </button>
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
        </div>
      </section>

      <section className="start-section" aria-labelledby="saved-title">
        <h2 id="saved-title">Saved in this browser</h2>
        {saved.length === 0 ? (
          <p className="muted small">Nothing saved yet. Projects you save appear here; export them to keep a copy or move them to another device.</p>
        ) : (
          <ul className="saved-projects">
            {saved.map((d) => (
              <li key={d.id} className={d.id === savedId ? 'open' : ''}>
                <button
                  type="button"
                  className="saved-open"
                  onClick={() => {
                    if (d.id === savedId) return goStart('pieces')
                    if (!okToReplaceProject(`Open “${d.name}”`)) return
                    try {
                      const rec = getDesign(d.id)
                      if (!rec) throw new Error('it is no longer saved in this browser')
                      loadProject(rec.design, rec.id)
                      showToast(`Opened “${rec.name}”`)
                    } catch (e) {
                      showToast(`Could not open: ${(e as Error).message}`)
                    }
                  }}
                >
                  <Icon name="folder" size={20} />
                  <span className="saved-text">
                    <strong>
                      {d.name}
                      {d.id === savedId ? <span className="start-tag">open</span> : null}
                    </strong>
                    <span className="muted small">
                      {pieceNames(d.pieces)} · saved {whenText(d.updatedAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title={`Delete “${d.name}”`}
                  aria-label={`Delete “${d.name}”`}
                  onClick={() => {
                    if (!window.confirm(`Delete “${d.name}” from this browser? This can't be undone.`)) return
                    deleteDesign(d.id)
                    setDeletes((n) => n + 1)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** One measurement, read straight from the piece that keeps it. */
function useMeasure(k: WearerKey): number {
  return useStore((s) =>
    k === 'headCircumference'
      ? s.design.params.wearerCircumference
      : k === 'eyeSpacing'
        ? s.design.params.wearerEyeSpacing
        : k === 'handLength'
          ? s.handpaws.hand.length
          : s.handpaws.hand.width,
  )
}

function MeasureSlider({ k }: { k: WearerKey }) {
  const value = useMeasure(k)
  const setWearer = useStore((s) => s.setWearer)
  const r = WEARER_RANGES[k]
  const m = MEASURES[k]
  return (
    <Slider
      label={m.label}
      value={value}
      min={r.min}
      max={r.max}
      step={r.step}
      hint={m.hint}
      howTo={<MeasureGuide id={k} />}
      display={k === 'eyeSpacing' ? `${Math.round(value)} mm` : mmIn(value)}
      onChange={(v) => setWearer({ [k]: v })}
      onReset={() => setWearer({ [k]: r.default })}
    />
  )
}

/** The wearer's measurements: asked for after starting a project, and changed from the pieces step. */
function WearerStep() {
  const goStart = useStore((s) => s.goStart)
  return (
    <div className="start-step">
      <button type="button" className="back-link" onClick={() => goStart('project')}>
        ← Projects
      </button>
      <div className="start-intro">
        <h1>Your measurements</h1>
        <p>Every piece is sized for them, so you can see how a design fits before you start.</p>
      </div>
      <div className="wearer-grid">
        <section className="wearer-card" aria-labelledby="wearer-head">
          <h2 id="wearer-head">Head</h2>
          <MeasureSlider k="headCircumference" />
          <MeasureSlider k="eyeSpacing" />
        </section>
        <section className="wearer-card" aria-labelledby="wearer-hands">
          <h2 id="wearer-hands">Hands</h2>
          <MeasureSlider k="handLength" />
          <MeasureSlider k="handWidth" />
        </section>
      </div>
      <div className="row-buttons wearer-next">
        <button type="button" className="btn primary" onClick={() => goStart('pieces')}>
          Continue
        </button>
      </div>
    </div>
  )
}

/** The measurements on the pieces step, with the way back to change them. */
function WearerSummary() {
  const goStart = useStore((s) => s.goStart)
  const head = useMeasure('headCircumference')
  const eyes = useMeasure('eyeSpacing')
  const length = useMeasure('handLength')
  const width = useMeasure('handWidth')
  return (
    <button type="button" className="wearer-summary" onClick={() => goStart('wearer')}>
      <span className="piece-icon">
        <Icon name="fit" size={26} />
      </span>
      <span className="saved-text">
        <strong>Your measurements</strong>
        <span className="muted small">
          {MEASURES.headCircumference.label} {Math.round(head)} mm · {MEASURES.eyeSpacing.label.toLowerCase()} {Math.round(eyes)} mm · hand{' '}
          {Math.round(length)} × {Math.round(width)} mm
        </span>
      </span>
      <span className="start-tag">Change</span>
    </button>
  )
}

function PiecesStep() {
  const projectName = useStore((s) => s.projectName)
  const setName = useStore((s) => s.setName)
  const started = useStore((s) => s.started)
  const dirty = useStore((s) => s.dirty)
  const savedId = useStore((s) => s.savedId)
  const goStart = useStore((s) => s.goStart)
  const openPiece = useStore((s) => s.openPiece)
  return (
    <div className="start-step">
      <button type="button" className="back-link" onClick={() => goStart('project')}>
        ← Projects
      </button>
      <div className="start-intro">
        <label className="project-name-field">
          <span className="sr-only">Project name</span>
          <input value={projectName} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
        </label>
        <p>What would you like to design?</p>
      </div>
      <WearerSummary />
      <div className="piece-grid">
        {PIECES.map((p) => {
          const inProject = !!started[p.id]
          return (
            <button
              key={p.id}
              type="button"
              className={`piece-tile${inProject ? ' in-project' : ''}`}
              disabled={!p.ready}
              onClick={() => openPiece(p.id)}
            >
              <span className="piece-icon">
                <Icon name={PIECE_ICON[p.id]} size={34} />
              </span>
              <strong>{p.name}</strong>
              <span className="muted small">{p.blurb}</span>
              <span className={`start-tag${!p.ready ? ' soon' : inProject ? ' done' : ''}`}>{!p.ready ? 'Coming soon' : inProject ? 'Continue' : 'Start'}</span>
            </button>
          )
        })}
      </div>
      <div className="project-file-row">
        <span className="muted small">
          {savedId ? (dirty ? 'Changes since the last save.' : 'Saved in this browser.') : 'Not saved yet.'} The whole project saves and exports as one file.
        </span>
        <div className="row-buttons">
          <button type="button" className="btn ghost" onClick={exportProject}>
            Export (.json)
          </button>
          <button type="button" className="btn primary" onClick={() => saveProject()} disabled={!dirty && !!savedId}>
            Save project
          </button>
        </div>
      </div>
    </div>
  )
}

export default function StartPage() {
  const step = useStore((s) => s.startStep)
  return (
    <div className="start-page">
      <header className="start-top">
        <span className="logo" aria-hidden>
          ◆
        </span>
        Fursuit Designer
        <AboutButton className="btn ghost start-about" />
      </header>
      <main className="start-main">{step === 'pieces' ? <PiecesStep /> : step === 'wearer' ? <WearerStep /> : <ProjectStep />}</main>
    </div>
  )
}
