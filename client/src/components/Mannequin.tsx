import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Quaternion, TubeGeometry, Vector3 } from 'three'
import type { HeadBase } from '../model/headBase'
import { TIGHT } from '../model/fit'
import { mannequinFace, mannequinMesh, wearerFrame, type FaceDot } from '../model/mannequin'

const SKIN: [number, number, number] = [0.84, 0.82, 0.78]
const AMBER: [number, number, number] = [0.98, 0.66, 0.16]
const RED: [number, number, number] = [0.92, 0.2, 0.18]
/** Hash cell for the gap samples; also how far a vertex looks for one (mm). */
const CELL = 24

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** Colour for a gap (mm) between the wearer and the foam. */
function gapColor(gap: number): [number, number, number] {
  if (gap < 0.5) return mix(RED, AMBER, smooth(-1.5, 0.5, gap))
  return mix(AMBER, SKIN, smooth(TIGHT - 3, TIGHT, gap))
}

/**
 * Colour the head of the mannequin by its gap to the foam, read from the
 * fit check's samples on the inside of the foam: the gap to the plane of the
 * nearby samples, so it works for overlaps too.
 */
function paintGaps(colors: Float32Array, model: HeadBase, samples: Float32Array | null): void {
  const mesh = mannequinMesh()
  const { center, scale } = wearerFrame(model)
  const grid = new Map<string, number[]>()
  const key = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`
  if (samples) {
    for (let s = 0; s < samples.length; s += 7) {
      const k = key(samples[s], samples[s + 1], samples[s + 2])
      const cell = grid.get(k)
      if (cell) cell.push(s)
      else grid.set(k, [s])
    }
  }
  const pos = mesh.positions
  for (let v = 0; v < mesh.onHead.length; v++) {
    let c = SKIN
    if (mesh.onHead[v] && samples) {
      const x = pos[v * 3] * scale + center[0]
      const y = pos[v * 3 + 1] * scale + center[1]
      const z = pos[v * 3 + 2] * scale + center[2]
      const gx = Math.floor(x / CELL)
      const gy = Math.floor(y / CELL)
      const gz = Math.floor(z / CELL)
      // Blend the gaps to the planes of the nearby samples (closer and tighter ones count more).
      let sum = 0
      let weight = 0
      let nearest = Infinity
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            const cell = grid.get(`${gx + i},${gy + j},${gz + k}`)
            if (!cell) continue
            for (const s of cell) {
              const d = Math.hypot(samples[s] - x, samples[s + 1] - y, samples[s + 2] - z)
              if (d >= CELL) continue
              nearest = Math.min(nearest, d)
              const gap = (samples[s] - x) * samples[s + 3] + (samples[s + 1] - y) * samples[s + 4] + (samples[s + 2] - z) * samples[s + 5]
              // Lean towards the smallest gap so a tight spot is not averaged away.
              const w = (1 - d / CELL) ** 4 * Math.exp(-Math.max(-30, Math.min(30, gap)) / 3)
              sum += gap * w
              weight += w
            }
          }
      // Fade out where the samples run out (at the edge of the foam).
      if (weight > 0) c = mix(gapColor(sum / weight), SKIN, smooth(10, 18, nearest))
    }
    colors[v * 3] = c[0]
    colors[v * 3 + 1] = c[1]
    colors[v * 3 + 2] = c[2]
  }
}

/** Colour of the :3 drawn on the face. */
const INK = '#2a2127'
/** Half-sizes of an eye dot (template mm): across, up and into the face. */
const EYE_DOT: [number, number, number] = [7.5, 9.5, 5]
/** Thickness of the mouth line (template mm). */
const MOUTH_LINE = 1.9

/** An eye dot: an oval sunk a little into the face, facing out along the surface. */
function EyeDot({ dot }: { dot: FaceDot }) {
  const n = new Vector3(...dot.normal)
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n)
  const sink = EYE_DOT[2] * 0.45
  const at: [number, number, number] = [dot.at[0] - n.x * sink, dot.at[1] - n.y * sink, dot.at[2] - n.z * sink]
  return (
    <mesh position={at} quaternion={q} scale={EYE_DOT}>
      <sphereGeometry args={[1, 24, 16]} />
      <meshStandardMaterial color={INK} roughness={0.25} metalness={0} />
    </mesh>
  )
}

/**
 * The :3 face (template frame): two dot eyes where the wearer's eyes are, at their measured
 * spacing, and the two curves of the mouth under the nose.
 */
function Face({ eyeHalf }: { eyeHalf: number }) {
  const face = useMemo(() => mannequinFace(eyeHalf), [eyeHalf])
  const tubes = useMemo(
    () => face.mouth.map((line) => new TubeGeometry(new CatmullRomCurve3(line.map((v) => new Vector3(...v))), 28, MOUTH_LINE, 8, false)),
    [face],
  )
  useEffect(() => () => tubes.forEach((t) => t.dispose()), [tubes])
  // Round ends: the two corners, and where the curves meet in the middle.
  const ends = [face.mouth[0][0], face.mouth[1][0], face.mouth[0][face.mouth[0].length - 1]]
  return (
    <group>
      <EyeDot dot={face.eyes.L} />
      <EyeDot dot={face.eyes.R} />
      {tubes.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={INK} roughness={0.5} metalness={0} />
        </mesh>
      ))}
      {ends.map((e, i) => (
        <mesh key={`end${i}`} position={e} scale={MOUTH_LINE}>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color={INK} roughness={0.5} metalness={0} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * The wearer as a display mannequin (head, neck and shoulders) with a :3 face, sized from the
 * head circumference, its eyes at the measured eye spacing, and placed where the fit check puts
 * the wearer. The head turns amber where the foam is closer than the tight limit and red where it
 * would press in.
 */
export function Mannequin({ model, samples }: { model: HeadBase; samples: Float32Array | null }) {
  const geometry = useMemo(() => {
    const mesh = mannequinMesh()
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(mesh.positions.length), 3))
    g.setIndex(new BufferAttribute(mesh.index, 1))
    g.computeBoundingSphere()
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => {
    const attr = geometry.getAttribute('color') as BufferAttribute
    paintGaps(attr.array as Float32Array, model, samples)
    attr.needsUpdate = true
  }, [geometry, model, samples])
  const { center, scale } = wearerFrame(model)
  // The eyes keep their measured spacing whatever the head's size: in the template frame that is this far out.
  const eyeHalf = Math.round((model.p.wearerEyeSpacing / 2 / scale) * 10) / 10
  return (
    <group position={center} scale={scale}>
      <mesh geometry={geometry}>
        <meshStandardMaterial vertexColors roughness={0.7} metalness={0} />
      </mesh>
      <Face eyeHalf={eyeHalf} />
    </group>
  )
}
