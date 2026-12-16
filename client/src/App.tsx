import { useEffect, useMemo, useRef } from 'react'
import Viewport from './components/Viewport'
import { RenderPanel } from './components/RenderPanel'
import { PickCard } from './components/PickCard'
import { ColorsPanel, FeaturesPanel, FitPanel, PresetsPanel, ShapePanel } from './components/Panels'
import { SeamsPanel } from './components/SeamsPanel'
import { CHECK_TINT } from './state/seamActions'
import { useFurCheck } from './hooks/useFurCheck'
import type { PieceTint } from './render/paintTexture'
import PatternView from './components/PatternView'
import PrintView from './components/PrintView'
import { useHeadScene } from './hooks/useHeadScene'
import { useStore, type CameraView, type SideTab } from './state/store'
import { createDesign, updateDesign } from './state/savedDesigns'
import { PILE_MAX, PILE_MIN, sanitizeDesign } from './model/design'
import './App.css'

const TABS: { id: SideTab; label: string }[] = [
  { id: 'presets', label: 'Presets' },
  { id: 'shape', label: 'Shape' },
  { id: 'features', label: 'Features' },
  { id: 'colors', label: 'Colours' },
  { id: 'seams', label: 'Seams' },
  { id: 'fit', label: 'Fit' },
]

const CAMERAS: { id: CameraView; label: string; title?: string }[] = [
  { id: 'three-quarter', label: '¾' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'top', label: 'Top' },
  { id: 'back', label: 'Back' },
  { id: 'eyes', label: 'Eyes', title: 'Look out of the head from between the wearer’s eyes (drag to look around)' },
]

function TopBar() {
  const design = useStore((s) => s.design)
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const setName = useStore((s) => s.setName)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const randomize = useStore((s) => s.randomize)
  const savedId = useStore((s) => s.savedId)
  const dirty = useStore((s) => s.dirty)
  const markSaved = useStore((s) => s.markSaved)
  const loadDesign = useStore((s) => s.loadDesign)
  const showToast = useStore((s) => s.showToast)
  const fileRef = useRef<HTMLInputElement>(null)

  const save = (asNew = false) => {
    try {
      const rec = savedId && !asNew ? updateDesign(savedId, design) : createDesign(design)
      markSaved(rec.id)
      showToast(`Saved “${rec.name}”`)
    } catch (e) {
      showToast(`Save failed: ${(e as Error).message}`)
    }
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${design.name.replace(/[^a-z0-9]+/gi, '-') || 'design'}.fursuit.json`
    a.click()
  }

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo" aria-hidden>
          ◆
        </span>
        Fursuit Head Designer
      </div>
      <input className="design-name" value={design.name} onChange={(e) => setName(e.target.value)} aria-label="Design name" />
      {dirty && <span className="muted small">unsaved</span>}
      <nav className="page-switch">
        <button type="button" className={page === 'design' ? 'active' : ''} onClick={() => setPage('design')}>
          1 · Design
        </button>
        <button type="button" className={page === 'pattern' ? 'active' : ''} onClick={() => setPage('pattern')}>
          2 · Pattern
        </button>
        <button type="button" className={page === 'print' ? 'active' : ''} onClick={() => setPage('print')}>
          3 · 3D print
        </button>
      </nav>
      <div className="spacer" />
      <button type="button" className="btn ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)">
        ↶
      </button>
      <button type="button" className="btn ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">
        ↷
      </button>
      <button type="button" className="btn ghost" onClick={randomize} title="Randomise shape around the current design">
        🎲
      </button>
      <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()} title="Import a design file">
        Import
      </button>
      <button type="button" className="btn ghost" onClick={exportJson} title="Download the design as JSON">
        Export
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try {
            loadDesign(sanitizeDesign(JSON.parse(await f.text())))
            showToast(`Imported ${f.name}`)
          } catch {
            showToast('That file is not a valid design.')
          }
          e.target.value = ''
        }}
      />
      {savedId && (
        <button type="button" className="btn ghost" onClick={() => save(true)}>
          Save as new
        </button>
      )}
      <button type="button" className="btn primary" onClick={() => save(false)}>
        Save
      </button>
    </header>
  )
}

function DesignPage() {
  const design = useStore((s) => s.design)
  const tab = useStore((s) => s.tab)
  const setTab = useStore((s) => s.setTab)
  const view = useStore((s) => s.view)
  const cameraView = useStore((s) => s.camera.view)
  const setView = useStore((s) => s.setView)
  const furPile = design.fur.pile
  const setFur = useStore((s) => s.setFur)
  const checkpoint = useStore((s) => s.checkpoint)
  const setCamera = useStore((s) => s.setCamera)
  const setPage = useStore((s) => s.setPage)
  const printed = design.features.baseType === 'printed'
  // The seam editor works on the flat fur colours.
  const seamMode = tab === 'seams'
  const paintMode = view.mode === 'fur' || seamMode ? 'fur' : printed ? 'printed' : 'foam'
  const furry = !seamMode && view.mode === 'fur' && (view.fluffy || view.realistic)
  useFurCheck(seamMode)
  const furCheck = useStore((s) => s.furCheck.result)
  const showCheck = useStore((s) => s.seamEditor.showCheck)
  const seamTool = useStore((s) => s.seamEditor.tool)
  const tint = useMemo<PieceTint | null>(() => {
    if (!seamMode || !showCheck || !furCheck) return null
    const m: PieceTint = new Map()
    for (const p of furCheck.pieces) {
      const c = CHECK_TINT[p.status]
      if (!c) continue
      m.set(p.key, c)
      if (p.pair) m.set(p.key.replace('-L', '-R'), c)
    }
    return m
  }, [seamMode, showCheck, furCheck])
  // The base in the design's colours (no fur): a quick look at the finished colours on the base's panels.
  const baseColors = !seamMode && view.mode === 'base' && view.baseColors
  const { scene, regions, texture, furMask, eyeTexture, eyeTextureR, fit, mouthScene, paintVersion } = useHeadScene(
    design,
    paintMode,
    seamMode || (view.showSeams && !furry),
    tint,
    baseColors,
  )

  return (
    <div className="design-page">
      <aside className="sidebar">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
              {t.id === 'fit' && fit && fit.status !== 'ok' && <span className={`dot ${fit.status}`} />}
            </button>
          ))}
        </div>
        <div className="sidebar-scroll">
          {tab === 'presets' && <PresetsPanel />}
          {tab === 'shape' && <ShapePanel />}
          {tab === 'features' && <FeaturesPanel />}
          {tab === 'colors' && <ColorsPanel regions={regions} />}
          {tab === 'seams' && <SeamsPanel model={scene.model} regions={regions} />}
          {tab === 'fit' && <FitPanel fit={fit} />}
        </div>
      </aside>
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
          seamEditor={seamMode ? { regions, check: furCheck } : null}
          wearerSamples={fit?.samples ?? null}
          vision={fit?.vision ?? null}
          regions={regions}
        />
        {seamMode && (
          <div className="seam-mode-badge">
            Editing fur seams · {seamTool === 'draw' ? 'click to place points, drag to orbit' : seamTool === 'fill' ? 'click a piece to fill it' : 'drag handles to move seams'}
          </div>
        )}
        <div className="view-toolbar">
          {!seamMode && (
            <div className="seg">
              <button type="button" className={view.mode === 'fur' ? 'active' : ''} onClick={() => setView({ mode: 'fur' })}>
                Fur
              </button>
              <button type="button" className={view.mode === 'base' ? 'active' : ''} onClick={() => setView({ mode: 'base' })}>
                {printed ? 'Printed base' : 'Foam base'}
              </button>
            </div>
          )}
          {view.mode === 'base' && !seamMode && (
            <div className="seg">
              <button
                type="button"
                className={view.baseColors ? 'active' : ''}
                onClick={() => setView({ baseColors: !view.baseColors })}
                title="Paint the base in the design’s colours, with the eyes, nose and ears: a quick preview without fur"
              >
                Colours
              </button>
            </div>
          )}
          {view.mode === 'fur' && !seamMode && (
            <div className="seg">
              <button
                type="button"
                className={view.fluffy && !view.realistic ? 'active' : ''}
                onClick={() => setView({ fluffy: view.realistic ? true : !view.fluffy, realistic: false })}
                title="Quick fur pile preview"
              >
                Fluffy
              </button>
              <button
                type="button"
                className={view.realistic ? 'active' : ''}
                onClick={() => setView({ realistic: !view.realistic })}
                title="Individual hair strands, refined while the view is still (slow)"
              >
                Realistic
              </button>
              {furry && (
                <label className="pile-control" title="Base fur pile length (saved with the design; markings can differ in the Colours tab)">
                  <span>Pile</span>
                  <input
                    type="range"
                    min={PILE_MIN}
                    max={PILE_MAX}
                    step={0.5}
                    value={furPile}
                    onPointerDown={checkpoint}
                    onKeyDown={checkpoint}
                    onChange={(e) => setFur({ pile: Number(e.target.value) })}
                  />
                  <span className="jaw-value">{Math.round(furPile)} mm</span>
                </label>
              )}
            </div>
          )}
          {!seamMode && (
            <div className="seg">
              <button
                type="button"
                className={view.showSeams && !furry ? 'active' : ''}
                disabled={furry}
                title={furry ? 'Seams are hidden under the fur; turn off Fluffy to see them' : undefined}
                onClick={() => setView({ showSeams: !view.showSeams })}
              >
                Seams
              </button>
              <button type="button" className={view.showWearer ? 'active' : ''} onClick={() => setView({ showWearer: !view.showWearer })}>
                Wearer
              </button>
              <button type="button" className={view.wireframe ? 'active' : ''} onClick={() => setView({ wireframe: !view.wireframe })}>
                Wire
              </button>
            </div>
          )}
          <div className="seg">
            {CAMERAS.map((c) => (
              <button key={c.id} type="button" title={c.title} onClick={() => setCamera(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
        {!seamMode && view.mode === 'fur' && view.realistic && !view.wireframe && !view.showWearer && <RenderPanel />}
        {!seamMode && view.mode === 'fur' && !view.showWearer && cameraView !== 'eyes' && (
          <PickCard regions={regions} below={view.realistic && !view.wireframe} />
        )}
        {design.features.movingJaw && !seamMode && (
          <label className="jaw-control" title="Preview only: how far the jaw is open">
            <span>Jaw</span>
            <input type="range" min={0} max={35} step={0.5} value={view.jawOpen} onChange={(e) => setView({ jawOpen: Number(e.target.value) })} />
            <span className="jaw-value">{Math.round(view.jawOpen)}°</span>
          </label>
        )}
        {fit && (
          <div className={`fit-badge ${fit.status}`} onClick={() => setTab('fit')} role="button" tabIndex={0}>
            {fit.status === 'ok' ? 'Fit OK' : fit.status === 'tight' ? 'Fit: tight' : 'Fit: too small'} · {Math.round(fit.head.width)} × {Math.round(fit.head.height)} ×{' '}
            {Math.round(fit.head.length)} mm
            {fit.fur && (
              <span className="muted"> · with fur {Math.round(fit.fur.finished.width)} × {Math.round(fit.fur.finished.height)} × {Math.round(fit.fur.finished.length)}</span>
            )}
            {fit.fur?.visionBlocked && <span title="Fur around the eyes may block the view"> · ⚠ eye fur</span>}
          </div>
        )}
        <button type="button" className="btn primary next-btn" onClick={() => setPage('pattern')}>
          Make pattern →
        </button>
      </main>
    </div>
  )
}

export default function App() {
  const page = useStore((s) => s.page)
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
    const h = window.setTimeout(() => showToast(null), 3000)
    return () => window.clearTimeout(h)
  }, [toast, showToast])

  return (
    <div className="app">
      <TopBar />
      {page === 'design' ? <DesignPage /> : page === 'pattern' ? <PatternView /> : <PrintView />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
