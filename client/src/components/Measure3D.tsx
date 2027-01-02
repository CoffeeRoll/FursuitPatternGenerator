import { useMemo } from 'react'
import { Html, Line } from '@react-three/drei'

// The ruler in the 3D views (the Ruler button): the width, height and depth of the head or paw in mm,
// along three edges of its bounding box, with a tick every centimetre (longer every 5 cm).

type V3 = [number, number, number]

const COLOR = '#4a5165'
/** How far the rulers stand off the box (mm). */
const GAP = 24

/**
 * One ruler from `a` along `axis` for `length` mm; its ticks stand out along `out` (and `out2`, so
 * they show from more than one side).
 */
function Ruler({ a, axis, length, out, out2, label, labelOffset }: { a: V3; axis: 0 | 1 | 2; length: number; out: V3; out2?: V3; label: string; labelOffset: V3 }) {
  const segments = useMemo(() => {
    const at = (t: number): V3 => {
      const q: V3 = [...a]
      q[axis] += t
      return q
    }
    const tip = (q: V3, d: V3, s: number): V3 => [q[0] + d[0] * s, q[1] + d[1] * s, q[2] + d[2] * s]
    const pts: V3[] = [at(0), at(length)]
    const tick = (t: number, s: number) => {
      const q = at(t)
      pts.push(q, tip(q, out, s))
      if (out2) pts.push(q, tip(q, out2, s))
    }
    for (let t = 0; t <= length + 0.01; t += 10) tick(t, Math.round(t) % 50 === 0 ? 9 : 4)
    tick(length, 12)
    return pts
  }, [a, axis, length, out, out2])
  const mid: V3 = [...a]
  mid[axis] += length / 2
  return (
    <group>
      <Line points={segments} segments color={COLOR} lineWidth={1.2} />
      <Html position={[mid[0] + labelOffset[0], mid[1] + labelOffset[1], mid[2] + labelOffset[2]]} center zIndexRange={[1, 0]} className="measure-label">
        {label}
      </Html>
    </group>
  )
}

const mm = (v: number) => `${Math.round(v)} mm`

/** The three rulers around a box (mm): width along the front of the floor, depth along the side, height up the back corner. */
export function Measure3D({ lo, hi }: { lo: V3; hi: V3 }) {
  const w = hi[0] - lo[0]
  const h = hi[1] - lo[1]
  const d = hi[2] - lo[2]
  const x = hi[0] + GAP
  const y = lo[1]
  const zFront = hi[2] + GAP
  return (
    <group>
      <Ruler a={[lo[0], y, zFront]} axis={0} length={w} out={[0, 1, 0]} out2={[0, 0, -1]} label={mm(w)} labelOffset={[0, -14, 10]} />
      <Ruler a={[x, y, lo[2]]} axis={2} length={d} out={[0, 1, 0]} out2={[-1, 0, 0]} label={mm(d)} labelOffset={[12, -14, 0]} />
      <Ruler a={[x, y, lo[2]]} axis={1} length={h} out={[-1, 0, 0]} out2={[0, 0, 1]} label={mm(h)} labelOffset={[16, 0, 0]} />
    </group>
  )
}
