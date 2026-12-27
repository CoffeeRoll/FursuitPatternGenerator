import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LayoutPlacement, LayoutSection, PatternRequest } from '../printout'
import { downloadPdf, downloadSvg, requestLayout } from '../printout/runPrintout'
import { bevelText, foamThicknessText, type PatternPiece, type PatternResult } from '../pattern/buildPattern'
import { generatePattern } from '../pattern/runPattern'
import { downloadGuide } from '../guide'
import { designKey, useStore, type PatternSettings } from '../state/store'
import { Section, Slider, Toggle } from './Controls'
import { SavedFileLink, SheetViewer } from './SheetViewer'
import { useTouchUi } from '../hooks/useLayoutMode'

const PAPERS = [
  { id: 'letter', name: 'US Letter' },
  { id: 'a4', name: 'A4' },
  { id: 'legal', name: 'US Legal' },
  { id: 'tabloid', name: 'Tabloid' },
  { id: 'a3', name: 'A3' },
  { id: 'a0', name: 'A0 (copy shop)' },
  { id: 'plotter36', name: '36" plotter' },
]

function fmtLen(mm: number, units: 'mm' | 'in') {
  return units === 'mm' ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(1)}"`
}

function saText(mm: number) {
  const frac = Math.round((mm / 25.4) * 16)
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(frac, 16) || 1
  return `Seam allowance ${mm.toFixed(1)} mm (${frac / d}/${16 / d}") included`
}

export function buildRequest(result: PatternResult, settings: PatternSettings, title: string): PatternRequest {
  const groups = (Object.keys(settings.groups) as (keyof PatternSettings['groups'])[]).filter((g) => settings.groups[g])
  const pieces: PatternPiece[] = result.pieces.map((p) => {
    if (p.seamAllowance <= 0) return p
    return {
      ...p,
      seamAllowance: settings.seamAllowance,
      info: p.info.map((l) => (l.startsWith('Seam allowance') ? saText(settings.seamAllowance) : l)),
    }
  })
  return {
    title,
    units: settings.units,
    paper: { size: settings.paper, orientation: settings.orientation, marginMm: settings.marginMm, overlapMm: settings.overlapMm },
    groups,
    pieces,
    seams: result.seams,
    notes: result.warnings,
    dimensions: result.dimensions,
    foamThickness: groups.includes('foam') ? result.foamThickness : undefined,
  }
}

function PieceSvg({ piece, place, highlight }: { piece: PatternPiece; place: LayoutPlacement; highlight: boolean }) {
  const T = (x: number, y: number): [number, number] => [place.offsetX + x, place.offsetY + (place.flipBase - y)]
  const path = (pts: [number, number][], transform: boolean) =>
    pts.map(([x, y], i) => {
      const [a, b] = transform ? T(x, y) : [x, y]
      return `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`
    }).join('') + 'Z'
  const cut = path(place.cutOutline, false) + place.cutHoles.map((h) => path(h, false)).join('')
  const seam = path(piece.outline, true) + piece.holes.map((h) => path(h, true)).join('')
  const fill = piece.group === 'foam' ? '#f3e7b3' : piece.group === 'template' ? '#e3e6ec' : piece.color
  const [ax, ay] = T(piece.anchor[0], piece.anchor[1])
  return (
    <g className={`pv-piece ${highlight ? 'hl' : ''}`}>
      <path d={cut} fill={fill} fillOpacity={piece.group === 'fur' ? 0.35 : 1} fillRule="evenodd" stroke="#111" strokeWidth={0.6} />
      {piece.seamAllowance > 0 && <path d={seam} fill="none" stroke="#333" strokeWidth={0.35} strokeDasharray="2 1.2" />}
      {piece.guides?.map((g, i) => (
        <path key={`g${i}`} d={g.map(([x, y], k) => { const [a, b] = T(x, y); return `${k ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}` }).join('')} fill="none" stroke="#556" strokeWidth={0.3} strokeDasharray="1 1" />
      ))}
      {piece.notches.map((n, i) => {
        const [x, y] = T(n.x, n.y)
        const len = piece.seamAllowance + 2.5
        return <line key={i} x1={x - n.nx * 2} y1={y + n.ny * 2} x2={x + n.nx * len} y2={y - n.ny * len} stroke="#000" strokeWidth={0.6} />
      })}
      {piece.arrow && (() => {
        const [x, y] = T(piece.arrow.x, piece.arrow.y)
        const L = piece.arrow.length
        return (
          <g stroke="#222" fill="#222">
            <line x1={x} y1={y - L / 2} x2={x} y2={y + L / 2} strokeWidth={0.7} />
            <path d={`M${x} ${y + L / 2} l-2.5 -5 h5 z`} stroke="none" />
          </g>
        )
      })()}
      <text x={ax} y={ay - 4} className="pv-name">
        {piece.name}
      </text>
      <text x={ax} y={ay + 2} className="pv-info">
        {piece.info[0]}
      </text>
      {piece.labels.map((l, i) => {
        const [x, y] = T(l.x, l.y)
        return (
          <text key={i} x={x} y={y + 1.5} className={l.text.length <= 3 ? 'pv-seam' : 'pv-edge'}>
            {l.text}
          </text>
        )
      })}
    </g>
  )
}

function SectionPreview({ section, pieces, hover }: { section: LayoutSection; pieces: Map<string, PatternPiece>; hover: string | null }) {
  const pad = 6
  // Touch screens: a tap opens the sheet full screen to pinch and zoom (a pinch on the page itself would zoom the page).
  const touchUi = useTouchUi()
  const [zoomed, setZoomed] = useState(false)
  const sheet = (
    <svg
      viewBox={`${-pad} ${-pad} ${section.sheetWidth + 2 * pad} ${section.sheetHeight + 2 * pad}`}
      className="pv-svg"
      style={{ aspectRatio: `${section.sheetWidth + 2 * pad} / ${section.sheetHeight + 2 * pad}` }}
      onClick={touchUi ? () => setZoomed(true) : undefined}
    >
      <rect x={0} y={0} width={section.sheetWidth} height={section.sheetHeight} fill="#fff" />
      {section.pages.map((p) => (
        <g key={p.label}>
          <rect x={p.x0} y={p.y0} width={p.width} height={p.height} className={`pv-page ${p.blank ? 'blank' : ''}`} />
          <text x={p.x0 + 5} y={p.y0 + 10} className="pv-page-label">
            {p.label}
            {p.blank ? ' (skip)' : ''}
          </text>
        </g>
      ))}
      {section.placements.map((pl) => {
        const piece = pieces.get(pl.pieceId)
        return piece ? <PieceSvg key={pl.pieceId} piece={piece} place={pl} highlight={hover === pl.pieceId} /> : null
      })}
    </svg>
  )
  return (
    <div className="pv-section">
      <h3>
        {section.title} <span className="muted">· {section.printedPages} pages ({section.columns} × {section.rows} grid)</span>
      </h3>
      {touchUi && <p className="muted small pv-zoom-hint">Tap the sheet to zoom in.</p>}
      {sheet}
      {zoomed && (
        <SheetViewer title={section.title} onClose={() => setZoomed(false)}>
          {sheet}
        </SheetViewer>
      )}
    </div>
  )
}

export default function PatternView() {
  const design = useStore((s) => s.design)
  const pattern = useStore((s) => s.pattern)
  const setPatternState = useStore((s) => s.setPatternState)
  const setSettings = useStore((s) => s.setPatternSettings)
  const showToast = useStore((s) => s.showToast)
  const settings = pattern.settings
  const [hover, setHover] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const key = designKey(design)
  const stale = !!pattern.result && pattern.designKey !== key

  const generate = useCallback(async () => {
    const { design: d, pattern: p } = useStore.getState()
    setPatternState({ busy: true, error: null })
    try {
      const result = await generatePattern(d, {
        seamAllowance: p.settings.seamAllowance,
        quality: p.settings.quality,
        autoSplit: p.settings.autoSplit,
      })
      setPatternState({ result, designKey: designKey(d), busy: false, layout: null })
    } catch (e) {
      setPatternState({ busy: false, error: (e as Error).message })
    }
  }, [setPatternState])

  // Generate the first time the page is opened.
  useEffect(() => {
    if (!pattern.result && !pattern.busy) generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const request = useMemo(
    () => (pattern.result ? buildRequest(pattern.result, settings, design.name) : null),
    [pattern.result, settings, design.name],
  )

  useEffect(() => {
    if (!request || pattern.layout) return
    let cancelled = false
    const h = window.setTimeout(() => {
      requestLayout(request)
        .then((layout) => !cancelled && setPatternState({ layout }))
        .catch((e: Error) => !cancelled && setPatternState({ error: `Layout failed: ${e.message}` }))
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [request, pattern.layout, setPatternState])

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

  const [guideProgress, setGuideProgress] = useState<string | null>(null)
  const guide = async () => {
    if (!pattern.result || !request) return
    setDownloading('guide')
    setGuideProgress('Preparing…')
    try {
      // The guide's pictures are drawn from the design, so they must match the pattern's design.
      const { design: d, pattern: p } = useStore.getState()
      let result = p.result!
      if (p.designKey !== designKey(d)) {
        setGuideProgress('Updating the pattern…')
        result = await generatePattern(d, { seamAllowance: p.settings.seamAllowance, quality: p.settings.quality, autoSplit: p.settings.autoSplit })
        setPatternState({ result, designKey: designKey(d), layout: null })
      }
      const pieces = buildRequest(result, p.settings, d.name).pieces
      await downloadGuide(d, { ...result, pieces }, {
        title: d.name,
        units: p.settings.units,
        paper: p.settings.paper,
        print: useStore.getState().print,
        onProgress: (done, total) => setGuideProgress(`Drawing step ${Math.min(done + 1, total)} of ${total}…`),
      })
    } catch (e) {
      showToast(`Guide failed: ${(e as Error).message}`)
    } finally {
      setDownloading(null)
      setGuideProgress(null)
    }
  }

  const exportJson = () => {
    if (!request) return
    const blob = new Blob([JSON.stringify(request, null, 1)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${design.name.replace(/[^a-z0-9]+/gi, '-') || 'pattern'}-pieces.json`
    a.click()
  }

  const u = settings.units
  return (
    <div className="pattern-page">
      <aside className="sidebar">
        <div className="panel">
          <Section title="Pattern">
            <button type="button" className="btn primary wide" onClick={generate} disabled={pattern.busy}>
              {pattern.busy ? 'Flattening pieces…' : pattern.result ? 'Regenerate pattern' : 'Generate pattern'}
            </button>
            {stale && <p className="warn small">The design changed since this pattern was made. Regenerate to update it.</p>}
            {pattern.error && <p className="error small">{pattern.error}</p>}
            <label className="field">
              <span>Quality</span>
              <select value={settings.quality} onChange={(e) => setSettings({ quality: e.target.value as PatternSettings['quality'] })}>
                <option value="draft">Draft (fast)</option>
                <option value="normal">Normal</option>
                <option value="fine">Fine (slow)</option>
              </select>
            </label>
            <Toggle
              label="Split pieces that need a lot of stretch"
              checked={settings.autoSplit > 0}
              onChange={(v) => setSettings({ autoSplit: v ? 0.12 : 0 })}
            />
            {settings.autoSplit > 0 && (
              <Slider
                label="Split above"
                value={settings.autoSplit}
                min={0.06}
                max={0.3}
                step={0.01}
                display={`${Math.round(settings.autoSplit * 100)}% stretch`}
                onChange={(v) => setSettings({ autoSplit: v })}
              />
            )}
            <p className="muted small">Changes here apply when you regenerate.</p>
          </Section>
          <Section title="Printing">
            <label className="field">
              <span>Paper</span>
              <select value={settings.paper} onChange={(e) => setSettings({ paper: e.target.value })}>
                {PAPERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Orientation</span>
              <select value={settings.orientation} onChange={(e) => setSettings({ orientation: e.target.value as 'portrait' | 'landscape' })}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label className="field">
              <span>Units on labels</span>
              <select value={settings.units} onChange={(e) => setSettings({ units: e.target.value as 'mm' | 'in' })}>
                <option value="in">Inches</option>
                <option value="mm">Millimetres</option>
              </select>
            </label>
            <Slider
              label="Seam allowance (fur)"
              value={settings.seamAllowance}
              min={3}
              max={16}
              step={0.05}
              display={`${settings.seamAllowance.toFixed(1)} mm · ${(settings.seamAllowance / 25.4).toFixed(2)}"`}
              onChange={(v) => setSettings({ seamAllowance: v })}
            />
            <Slider label="Page margin" value={settings.marginMm} min={5} max={25} step={0.5} display={`${settings.marginMm} mm`} onChange={(v) => setSettings({ marginMm: v })} />
            <Slider label="Page overlap" value={settings.overlapMm} min={0} max={25} step={0.5} display={`${settings.overlapMm} mm`} onChange={(v) => setSettings({ overlapMm: v })} />
          </Section>
          <Section title="Include">
            <Toggle label="Fur pieces" checked={settings.groups.fur} onChange={(v) => setSettings({ groups: { ...settings.groups, fur: v } })} />
            {design.features.baseType === 'foam' ? (
              <Toggle label="Foam base pieces" checked={settings.groups.foam} onChange={(v) => setSettings({ groups: { ...settings.groups, foam: v } })} />
            ) : (
              <p className="muted small">3D-printed base: no foam pieces. Get the printable parts on the 3D print page.</p>
            )}
            <Toggle label="Templates (eyes, ear inserts, teeth)" checked={settings.groups.template} onChange={(v) => setSettings({ groups: { ...settings.groups, template: v } })} />
          </Section>
          <Section title="Download">
            <button type="button" className="btn primary wide" disabled={!request || !!downloading} onClick={() => download('pdf')}>
              {downloading === 'pdf' ? 'Preparing PDF…' : 'Tiled PDF (print at 100%)'}
            </button>
            <button type="button" className="btn wide" disabled={!request || !!downloading} onClick={() => download('svg')}>
              {downloading === 'svg' ? 'Preparing SVG…' : '1:1 SVG (plotter / projector)'}
            </button>
            <button type="button" className="btn wide" disabled={!request || !!downloading} onClick={guide}>
              {downloading === 'guide' ? guideProgress ?? 'Preparing guide…' : 'Assembly guide (PDF)'}
            </button>
            <SavedFileLink kinds={['pdf', 'svg']} />
            <button type="button" className="btn wide" disabled={!request} onClick={exportJson}>
              Pieces as JSON
            </button>
            {pattern.layout && (
              <p className="muted small">
                {pattern.layout.totalPages} pages of {pattern.layout.paper.name} + cover sheet.
              </p>
            )}
            <p className="muted small">
              The assembly guide is a separate PDF: what to buy, a cutting checklist and the build, step by step with pictures. Print it once; print the pattern as often as you need.
            </p>
          </Section>
        </div>
      </aside>
      <main className="pattern-main">
        {pattern.busy && !pattern.result && <div className="center muted">Flattening the head into pattern pieces…</div>}
        {pattern.result && (
          <>
            <div className="pattern-summary">
              <div>
                <strong>{pattern.result.pieces.length}</strong> pieces · generated in {(pattern.result.millis / 1000).toFixed(1)} s · head{' '}
                {fmtLen(pattern.result.dimensions.width, u)} × {fmtLen(pattern.result.dimensions.height, u)} × {fmtLen(pattern.result.dimensions.length, u)}
              </div>
              {pattern.result.warnings.map((w, i) => (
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
                      <th title="Largest stretch needed to fit the 3D shape">Stretch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pattern.result.pieces
                      .filter((p) => settings.groups[p.group])
                      .map((p) => (
                        <tr key={p.id} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}>
                          <td>
                            <span className="swatch sm" style={{ background: p.group === 'fur' ? p.color : p.group === 'foam' ? '#e8d36a' : '#cfd5df' }} />
                          </td>
                          <td>
                            {p.name}
                            <div className="muted small">{p.group === 'fur' ? p.colorName : p.material}</div>
                          </td>
                          <td>{p.mirrored ? `${p.quantity} (mirror)` : p.quantity}</td>
                          <td className={p.stats.maxStretch > 0.12 ? 'warn' : ''}>{Math.round(p.stats.maxStretch * 100)}%</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {settings.groups.foam && pattern.result.foamThickness !== undefined && (
                  <p className="muted small foam-note">
                    Foam pieces are sized for <b>{foamThicknessText(pattern.result.foamThickness)}</b> foam (set it under Fit). Trace them
                    on the outside face. Seams marked with a bevel turn a corner: tilt the blade by that angle so the inside face is
                    the smaller one, or the larger one for seams marked “in”.
                  </p>
                )}
                <h3>Seam key</h3>
                <ul className="seam-list">
                  {pattern.result.seams
                    .filter((s) => settings.groups[s.group])
                    .map((s) => (
                      <li key={s.group + s.label}>
                        <b>{s.label}</b> <span className="tag">{s.group}</span> {s.a} ↔ {s.b}{' '}
                        <span className="muted">({fmtLen(s.length, u)})</span>
                        {s.bevel && <span className="bevel"> · {bevelText(s.bevel)}</span>}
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
