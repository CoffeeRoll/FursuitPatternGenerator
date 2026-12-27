import { useCallback, useEffect, useMemo, useState } from 'react'
import { downloadPdf, downloadSvg, requestLayout } from '../../printout/runPrintout'
import { handpawKey } from '../../handpaws/design'
import { buildHandpawPatternAsync } from '../../handpaws/run'
import { downloadPawGuide } from '../../handpaws/downloadGuide'
import { useStore } from '../../state/store'
import { Section } from '../Controls'
import { SavedFileLink } from '../SheetViewer'
import { PrintingSettings, SectionPreview } from '../PatternView'
import { fmtLen } from '../patternText'
import { pawRequest } from '../../handpaws/request'

/** What the pattern was made from (the seam allowance is applied when it prints, so it isn't part of it). */
const patternKey = (d: Parameters<typeof handpawKey>[0]) => handpawKey(d)

export function PawPatternView() {
  const design = useStore((s) => s.handpaws)
  const projectName = useStore((s) => s.projectName)
  const settings = useStore((s) => s.pattern.settings)
  const pattern = useStore((s) => s.pawPattern)
  const setPawPattern = useStore((s) => s.setPawPattern)
  const showToast = useStore((s) => s.showToast)
  const [hover, setHover] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [guideProgress, setGuideProgress] = useState<string | null>(null)
  const title = `${projectName} handpaws`
  const key = patternKey(design)
  const stale = !!pattern.result && pattern.key !== key

  const generate = useCallback(async () => {
    const { handpaws: d, pattern: p } = useStore.getState()
    setPawPattern({ busy: true, error: null })
    try {
      const result = await buildHandpawPatternAsync(d, p.settings.seamAllowance)
      if (result) setPawPattern({ result, key: patternKey(d), busy: false, layout: null })
    } catch (e) {
      setPawPattern({ busy: false, error: (e as Error).message })
    }
  }, [setPawPattern])

  // Made the first time the page opens, and again when the design changed since (it takes well under a second).
  useEffect(() => {
    if ((!pattern.result || stale) && !pattern.busy) generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const request = useMemo(() => (pattern.result ? pawRequest(pattern.result, settings, title) : null), [pattern.result, settings, title])

  useEffect(() => {
    if (!request || pattern.layout) return
    let cancelled = false
    const h = window.setTimeout(() => {
      requestLayout(request)
        .then((layout) => !cancelled && setPawPattern({ layout }))
        .catch((e: Error) => !cancelled && setPawPattern({ error: `Layout failed: ${e.message}` }))
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [request, pattern.layout, setPawPattern])
  // paper settings change the layout
  useEffect(() => {
    if (pattern.layout) setPawPattern({ layout: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings])

  const pieces = useMemo(() => new Map(pattern.result?.pieces.map((p) => [p.id, p]) ?? []), [pattern.result])

  const download = async (kind: 'pdf' | 'svg') => {
    if (!request) return
    setDownloading(kind)
    try {
      if (kind === 'pdf') await downloadPdf(request)
      else await downloadSvg(request)
    } catch (e) {
      showToast(`Download failed: ${(e as Error).message}`)
    } finally {
      setDownloading(null)
    }
  }

  const guide = async () => {
    if (!pattern.result || !request) return
    setDownloading('guide')
    setGuideProgress('Preparing…')
    try {
      const { handpaws: d, pattern: p, pawPattern } = useStore.getState()
      let result = pawPattern.result!
      if (pawPattern.key !== patternKey(d)) {
        setGuideProgress('Updating the pattern…')
        const fresh = await buildHandpawPatternAsync(d, p.settings.seamAllowance)
        if (!fresh) throw new Error('The pattern changed while it was being made. Try again.')
        result = fresh
        setPawPattern({ result, key: patternKey(d), layout: null })
      }
      await downloadPawGuide(d, { ...result, pieces: pawRequest(result, p.settings, title).pieces }, {
        title,
        units: p.settings.units,
        paper: p.settings.paper,
        onProgress: (done, total) => setGuideProgress(`Drawing step ${Math.min(done + 1, total)} of ${total}…`),
      })
    } catch (e) {
      showToast(`Guide failed: ${(e as Error).message}`)
    } finally {
      setDownloading(null)
      setGuideProgress(null)
    }
  }

  const u = settings.units
  const result = pattern.result
  return (
    <div className="pattern-page">
      <aside className="sidebar">
        <div className="panel">
          <Section title="Pattern">
            <button type="button" className="btn primary wide" onClick={generate} disabled={pattern.busy}>
              {pattern.busy ? 'Making the pieces…' : 'Regenerate pattern'}
            </button>
            {stale && !pattern.busy && <p className="warn small">The paws changed since this pattern was made. Regenerate to update it.</p>}
            {pattern.error && <p className="error small">{pattern.error}</p>}
            <p className="muted small">Every piece is cut twice: once as drawn and once flipped, for the left and right paws.</p>
          </Section>
          <PrintingSettings />
          <Section title="Download">
            <button type="button" className="btn primary wide" disabled={!request || !!downloading} onClick={() => download('pdf')}>
              {downloading === 'pdf' ? 'Preparing PDF…' : 'Tiled PDF (print at 100%)'}
            </button>
            <button type="button" className="btn wide" disabled={!request || !!downloading} onClick={() => download('svg')}>
              {downloading === 'svg' ? 'Preparing SVG…' : '1:1 SVG (plotter / projector)'}
            </button>
            <button type="button" className="btn wide" disabled={!request || !!downloading} onClick={guide}>
              {downloading === 'guide' ? (guideProgress ?? 'Preparing guide…') : 'Assembly guide (PDF)'}
            </button>
            <SavedFileLink kinds={['pdf', 'svg']} />
            {pattern.layout && (
              <p className="muted small">
                {pattern.layout.totalPages} pages of {pattern.layout.paper.name} + cover sheet.
              </p>
            )}
            <p className="muted small">The assembly guide is a separate PDF: what to buy, a cutting checklist and the build, step by step with pictures.</p>
          </Section>
        </div>
      </aside>
      <main className="pattern-main">
        {pattern.busy && !result && <div className="center muted">Laying the paws out flat…</div>}
        {result && (
          <>
            <div className="pattern-summary">
              <div>
                <strong>{result.pieces.length}</strong> pieces · each paw about {fmtLen(result.dimensions.width, u)} wide × {fmtLen(result.dimensions.length, u)} long
              </div>
              {result.notes.map((w, i) => (
                <div key={i} className="warn small">
                  ⚠ {w}
                </div>
              ))}
            </div>
            <div className="pattern-columns">
              <div className="pattern-previews">
                {!pattern.layout && <div className="muted">Laying out pages…</div>}
                {pattern.layout?.sections.map((s) => (
                  <SectionPreview key={s.group} section={s} pieces={pieces} hover={hover} />
                ))}
              </div>
              <div className="piece-table">
                <h3>Cut list</h3>
                <table>
                  <thead>
                    <tr>
                      <th />
                      <th>Piece</th>
                      <th>Cut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.pieces.map((p) => (
                      <tr key={p.id} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}>
                        <td>
                          <span className="swatch sm" style={{ background: p.color }} />
                        </td>
                        <td>
                          {p.name}
                          <div className="muted small">
                            {p.material} · {p.colorName}
                          </div>
                        </td>
                        <td>{p.mirrored ? `${p.quantity} (mirror)` : p.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h3>Seam key</h3>
                <ul className="seam-list">
                  {result.seams.map((s) => (
                    <li key={s.label}>
                      <b>{s.label}</b> {s.a} ↔ {s.b} <span className="muted">({fmtLen(s.length, u)})</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
