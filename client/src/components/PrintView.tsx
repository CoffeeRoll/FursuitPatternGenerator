import { useCallback, useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { BufferAttribute, BufferGeometry } from 'three'
import { designKey, useStore } from '../state/store'
import type { PrintPart } from '../print/buildPrint'
import { generatePrint, printZip } from '../print/runPrint'
import { Section, Slider, Toggle } from './Controls'
import { saveBlob } from '../printout/runPrintout'
import { SavedFileLink } from './SheetViewer'

const PART_COLORS = ['#7fb3d5', '#f0b27a', '#82e0aa', '#c39bd3', '#f7dc6f', '#85c1e9', '#f1948a', '#76d7c4', '#d7bde2', '#f8c471']

const BEDS: { name: string; bed: [number, number, number] }[] = [
  { name: 'Small (180 mm cube)', bed: [180, 180, 180] },
  { name: 'Standard (220 × 220 × 250)', bed: [220, 220, 250] },
  { name: 'Large (256 mm cube)', bed: [256, 256, 256] },
  { name: 'XL (300 × 300 × 300)', bed: [300, 300, 300] },
]

function PartMesh({ part, color, explode, centre, highlight }: { part: PrintPart; color: string; explode: number; centre: [number, number, number]; highlight: boolean }) {
  const geom = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(part.positions, 3))
    g.setIndex(new BufferAttribute(part.indices, 1))
    g.computeVertexNormals()
    g.computeBoundingBox()
    return g
  }, [part])
  useEffect(() => () => geom.dispose(), [geom])
  const offset = useMemo(() => {
    const bb = geom.boundingBox!
    const c = [(bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2]
    return c.map((v, i) => (v - centre[i]) * explode) as [number, number, number]
  }, [geom, centre, explode])
  return (
    <mesh geometry={geom} position={offset}>
      <meshStandardMaterial color={highlight ? '#e07b39' : color} roughness={0.55} metalness={0.05} />
    </mesh>
  )
}

function fmt(mm: number) {
  return `${Math.round(mm)}`
}

export default function PrintView() {
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.print)
  const setSettings = useStore((s) => s.setPrintSettings)
  const job = useStore((s) => s.printJob)
  const setJob = useStore((s) => s.setPrintJob)
  const setFeatures = useStore((s) => s.setFeatures)
  const [explode, setExplode] = useState(0.25)
  const [hover, setHover] = useState<string | null>(null)
  const key = designKey(design) + JSON.stringify(settings)
  const stale = !!job.result && job.designKey !== key

  const generate = useCallback(async () => {
    const { design: d, print: s } = useStore.getState()
    const k = designKey(d) + JSON.stringify(s)
    setJob({ busy: true, error: null })
    try {
      const result = await generatePrint(d, s)
      setJob({ result, designKey: k, busy: false })
    } catch (e) {
      setJob({ busy: false, error: (e as Error).message })
    }
  }, [setJob])

  useEffect(() => {
    if (!job.result && !job.busy) generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [saving, setSaving] = useState(false)
  const download = async () => {
    if (!job.result || saving) return
    setSaving(true)
    try {
      const blob = await printZip(job.result, design.name, settings)
      saveBlob(blob, `${design.name.replace(/[^a-z0-9]+/gi, '-') || 'head'}-printable-base.zip`)
    } catch (e) {
      setJob({ error: `The download failed: ${(e as Error).message}` })
    } finally {
      setSaving(false)
    }
  }

  const parts = job.result?.parts ?? []
  const centre = useMemo<[number, number, number]>(() => {
    const heads = parts.filter((p) => p.kind === 'head' || p.kind === 'jaw')
    if (!heads.length) return [0, 0, 0]
    let lo = [Infinity, Infinity, Infinity]
    let hi = [-Infinity, -Infinity, -Infinity]
    for (const p of heads) {
      for (let i = 0; i < p.positions.length; i += 3) {
        lo = lo.map((v, k) => Math.min(v, p.positions[i + k]))
        hi = hi.map((v, k) => Math.max(v, p.positions[i + k]))
      }
    }
    return [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2) as [number, number, number]
  }, [parts])
  const totalGrams = parts.reduce((s, p) => s + (p.volume / 1000) * 1.24, 0)
  const bedIdx = BEDS.findIndex((b) => b.bed.join() === settings.bed.join())

  return (
    <div className="pattern-page">
      <aside className="sidebar">
        <div className="panel">
          {design.features.baseType !== 'printed' && (
            <div className="print-note">
              <p className="small">
                This design uses a <strong>foam</strong> base. You can still print a shell, or switch so the sewing pattern drops the foam pieces.
              </p>
              <button type="button" className="btn wide" onClick={() => setFeatures({ baseType: 'printed' })}>
                Use a 3D printed base
              </button>
            </div>
          )}
          <Section title="Printable base">
            <button type="button" className="btn primary wide" onClick={generate} disabled={job.busy}>
              {job.busy ? 'Building parts…' : job.result ? 'Rebuild parts' : 'Build parts'}
            </button>
            {stale && <p className="warn small">The design or settings changed. Rebuild to update the parts.</p>}
            {job.error && <p className="error small">{job.error}</p>}
            <Slider label="Wall thickness" value={settings.wall} min={1.2} max={5} step={0.1} display={`${settings.wall.toFixed(1)} mm`} onChange={(v) => setSettings({ wall: v })} />
            <Slider
              label="Inset below fur surface"
              value={settings.inset}
              min={0}
              max={12}
              step={0.5}
              display={`${settings.inset} mm`}
              onChange={(v) => setSettings({ inset: v })}
            />
            <p className="muted small">Inset leaves room for foam padding or thick fur on top of the shell.</p>
            <label className="field">
              <span>Detail</span>
              <select className="aligned" value={settings.resolution} onChange={(e) => setSettings({ resolution: e.target.value as typeof settings.resolution })}>
                <option value="draft">Draft (fast, faceted)</option>
                <option value="normal">Normal</option>
                <option value="fine">Fine (large files)</option>
              </select>
            </label>
            <label className="field">
              <span>Smoothing</span>
              <select className="aligned" value={settings.smoothing} onChange={(e) => setSettings({ smoothing: e.target.value as typeof settings.smoothing })}>
                <option value="off">Off (as meshed)</option>
                <option value="smooth">Smooth</option>
                <option value="extra">Extra smooth</option>
              </select>
            </label>
            <p className="muted small">Smoothing remeshes the head and jaw finely and rounds off facets and sharp creases (the ears get a finer mesh too), so prints come out smooth; openings and flat eye beds keep their shape and walls are never thinner. Files get about 10–15× larger and the build takes a few seconds (Extra smooth more).</p>
          </Section>
          <Section title="Printer">
            <label className="field">
              <span>Build volume</span>
              <select
                value={bedIdx >= 0 ? String(bedIdx) : 'custom'}
                onChange={(e) => e.target.value !== 'custom' && setSettings({ bed: BEDS[Number(e.target.value)].bed })}
              >
                {BEDS.map((b, i) => (
                  <option key={b.name} value={i}>
                    {b.name}
                  </option>
                ))}
                {bedIdx < 0 && <option value="custom">Custom ({settings.bed.join(' × ')})</option>}
              </select>
            </label>
            {(['X', 'Y', 'Z'] as const).map((axis, i) => (
              <Slider
                key={axis}
                label={`Bed ${axis}`}
                value={settings.bed[i]}
                min={100}
                max={500}
                step={5}
                display={`${settings.bed[i]} mm`}
                onChange={(v) => {
                  const bed = settings.bed.slice() as [number, number, number]
                  bed[i] = v
                  setSettings({ bed })
                }}
              />
            ))}
            <Toggle label="Split into left and right halves" checked={settings.split} onChange={(v) => setSettings({ split: v })} />
            <p className="muted small">Parts that are still too big are cut in half again until they fit.</p>
          </Section>
          <Section title="Include">
            {design.beak ? (
              <p className="muted small">A bird head has no ears. The printed beak comes later: for now, make it to the shape in the 3D view.</p>
            ) : (
              <Toggle label="Ears (solid)" checked={settings.includeEars} onChange={(v) => setSettings({ includeEars: v })} />
            )}
            <Toggle
              label={design.features.eyeStyle === 'followMe' ? 'Eye sockets and plates' : 'Eye lenses'}
              checked={settings.includeEyes}
              onChange={(v) => setSettings({ includeEyes: v })}
            />
            {settings.includeEyes && design.features.eyeStyle === 'followMe' && (
              <p className="muted small">
                Follow-me eyes: each eye gets a socket and a flat plate. Glue the eye artwork (from the pattern) to the plate and the plate to the back
                of the socket; it sits {design.params.followMeDepth} mm behind the opening.
              </p>
            )}
          </Section>
          {design.features.movingJaw && (
            <Section title="Jaw hinge">
              <label className="field">
                <span>Hinge</span>
                <select value={settings.jawHinge} onChange={(e) => setSettings({ jawHinge: e.target.value as typeof settings.jawHinge })}>
                  <option value="bolt">M5 bolts and nuts</option>
                  <option value="pins">Printed pins (no hardware)</option>
                </select>
              </label>
              <p className="muted small">
                The jaw prints with an arm on each side that reaches back inside the cheek to the hinge, {design.params.jawHingeBack} mm behind the
                mouth corners; the head gets a boss inside each cheek. Both options use the same holes.{' '}
                {settings.jawHinge === 'pins'
                  ? 'Printed pins and press-on caps need no hardware and are handy for test fits; switch to bolts for a build you will wear.'
                  : 'Bolts with a washer and nyloc nut each side are the sturdy choice for regular wear.'}
              </p>
            </Section>
          )}
          <Section title="Download">
            <button type="button" className="btn primary wide" disabled={!job.result || job.busy || saving} onClick={() => void download()}>
              {saving ? 'Packing the ZIP…' : 'STL files (.zip)'}
            </button>
            <SavedFileLink kinds={['zip']} />
            {job.result && (
              <p className="muted small">
                {parts.length} parts · about {Math.round(totalGrams)} g of PLA if printed solid (much less with normal infill).
              </p>
            )}
          </Section>
        </div>
      </aside>
      <main className="pattern-main">
        {job.busy && !job.result && <div className="center muted">Building the printable shell…</div>}
        {job.result && (
          <>
            <div className="pattern-summary">
              <div>
                <strong>{parts.length}</strong> parts · built in {(job.result.millis / 1000).toFixed(1)} s · wall {settings.wall.toFixed(1)} mm
              </div>
              {job.result.warnings.map((w, i) => (
                <div key={i} className="warn small">
                  ⚠ {w}
                </div>
              ))}
            </div>
            <div className="print-columns">
              <div className="print-canvas">
                <Canvas camera={{ position: [720, 260, 640], fov: 35, near: 1, far: 8000 }}>
                  <color attach="background" args={['#eef1f5']} />
                  <ambientLight intensity={0.55} />
                  <directionalLight position={[300, 500, 400]} intensity={1.6} />
                  <directionalLight position={[-400, 100, -300]} intensity={0.6} />
                  <group position={[-centre[0], -centre[1], -centre[2]]}>
                    {parts.map((p, i) => (
                      <PartMesh key={p.id} part={p} color={PART_COLORS[i % PART_COLORS.length]} explode={explode} centre={centre} highlight={hover === p.id} />
                    ))}
                  </group>
                  <OrbitControls makeDefault enableDamping />
                </Canvas>
                <div className="print-explode">
                  <Slider label="Explode" value={explode} min={0} max={1} step={0.01} display={`${Math.round(explode * 100)}%`} onChange={setExplode} />
                </div>
              </div>
              <table className="print-table">
                <thead>
                  <tr>
                    <th />
                    <th>Part</th>
                    <th>Size (mm)</th>
                    <th>Fits</th>
                  </tr>
                </thead>
                <tbody>
                  {parts.map((p, i) => (
                    <tr key={p.id} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)} className={hover === p.id ? 'hl' : ''}>
                      <td>
                        <span className="swatch" style={{ background: PART_COLORS[i % PART_COLORS.length] }} />
                      </td>
                      <td>
                        {p.name}
                        <div className="muted small">{p.note}</div>
                      </td>
                      <td className="num">{p.size.map(fmt).join(' × ')}</td>
                      <td>{p.fits ? (p.watertight ? '✓' : '✓ (repair)') : '✗'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
