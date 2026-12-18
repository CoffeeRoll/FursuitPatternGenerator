import type { Design } from '../model/design'
import {
  type MouthGeometry,
  halfEllipseArc,
  tongueHalfWidth,
  tongueSize,
  toothPositions,
} from '../model/mouth'

/**
 * Mouth lining, tongue and teeth pieces. These are drawn directly in 2D: the
 * palate is a developable (ruled) surface so its flat shape is exact; the
 * lower lining, tongue and teeth are simple shapes sized from the 3D mouth.
 */
export interface FlatPiece {
  key: string
  name: string
  group: 'fur' | 'template'
  material: string
  color: string
  quantity: number
  mirrored: boolean
  seamAllowance: number
  outline: [number, number][]
  guides: [number, number][][]
  labels: { x: number; y: number; text: string; size: number }[]
  notches: { x: number; y: number; nx: number; ny: number }[]
  info: string[]
}

type P = [number, number]

/** Notch on a right-hand edge (listed bottom to top) at index i, plus its mirror on the left edge. */
function pairNotches(edge: P[], i: number) {
  const a = edge[Math.max(0, i - 1)]
  const b = edge[Math.min(edge.length - 1, i + 1)]
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l = Math.hypot(dx, dy) || 1
  const n = { x: edge[i][0], y: edge[i][1], nx: dy / l, ny: -dx / l }
  return [n, { x: -n.x, y: n.y, nx: -n.nx, ny: n.ny }]
}

export function mouthPieces(m: MouthGeometry, design: Design, seamAllowance: number): FlatPiece[] {
  const f = design.features
  const p = design.params
  const out: FlatPiece[] = []
  const N = m.lip.length
  const s = m.palateArc
  const xs = m.lip.map((q) => q[0])
  const canine = m.canineIndex

  if (f.movingJaw) {
    // ---- palate (upper lining): exact development of the ruled surface
    const right: P[] = xs.map((x, i) => [x, s[i]])
    const left: P[] = xs.map((x, i) => [-x, s[i]] as P).reverse().slice(1)
    const palate: P[] = [...right, ...left]
    out.push({
      key: 'fur:palate',
      name: 'Mouth roof (palate)',
      group: 'fur',
      material: 'Fleece / minky (mouth)',
      color: design.colors.mouth,
      quantity: 1,
      mirrored: false,
      seamAllowance,
      outline: palate,
      guides: [],
      labels: [
        { x: xs[Math.floor(N / 3)] - 10, y: s[Math.floor(N / 3)], text: 'Sew to upper lip edge', size: 6 },
        { x: 0, y: 6, text: 'Back · sew to mouth back', size: 6 },
      ],
      notches: pairNotches(right, canine),
      info: ['Centre front at the point', 'Notches: canine / nose corner'],
    })

    // ---- trough (lower lining): each cross-section is half an ellipse
    const half = xs.map((x, i) => halfEllipseArc(x, m.sag[i]) / 2)
    const tr: P[] = half.map((w, i) => [w, s[i]])
    const tl: P[] = half.map((w, i) => [-w, s[i]] as P).reverse().slice(1)
    out.push({
      key: 'fur:mouthBed',
      name: 'Mouth bed (lower lining)',
      group: 'fur',
      material: 'Fleece / minky (mouth)',
      color: design.colors.mouth,
      quantity: 1,
      mirrored: false,
      seamAllowance,
      outline: [...tr, ...tl],
      guides: [[[0, 0], [0, s[N - 1]]]],
      labels: [
        { x: half[Math.floor(N / 3)] - 10, y: s[Math.floor(N / 3)], text: 'Sew to lower lip edge', size: 6 },
        { x: 0, y: 6, text: 'Back · sew to mouth back', size: 6 },
      ],
      notches: pairNotches(tr, canine),
      info: ['Sags into the lower jaw', 'Centre line marks the floor'],
    })

    // ---- mouth back: closes the lining behind the corners
    const a = xs[0]
    const b = m.sag[0]
    const back: P[] = []
    for (let k = 0; k <= 32; k++) {
      const phi = Math.PI + (Math.PI * k) / 32
      back.push([a * Math.cos(phi), b * Math.sin(phi)])
    }
    out.push({
      key: 'fur:mouthBack',
      name: 'Mouth back',
      group: 'fur',
      material: 'Fleece / minky (mouth)',
      color: design.colors.mouth,
      quantity: 1,
      mirrored: false,
      seamAllowance,
      outline: back,
      guides: [],
      labels: [
        { x: 0, y: -6, text: 'Top · sew to palate back', size: 6 },
        { x: 0, y: -b + 8, text: 'Curve · sew to mouth bed back', size: 6 },
      ],
      notches: [],
      info: [],
    })
  }

  // ---- tongue
  if (f.movingJaw && f.tongue) {
    const t = tongueSize(m, p.tongueLength, p.tongueWidth)
    // the fabric wraps the tongue's thickness, so add half of it all round
    const pad = t.T * 0.5
    const shape = (inset: number): P[] => {
      const pts: P[] = []
      const n = 40
      for (let k = 0; k <= n; k++) {
        const xi = -1 + (2 * k) / n
        pts.push([Math.max(0.5, tongueHalfWidth(t.W, xi) + pad - inset), ((xi + 1) / 2) * (t.L + 2 * pad) - inset * 0.5])
      }
      const right = pts
      const left = pts.map(([x, y]) => [-x, y] as P).reverse()
      return [...right, ...left.slice(1, -1)]
    }
    out.push({
      key: 'fur:tongue',
      name: 'Tongue',
      group: 'fur',
      material: 'Fleece / minky (tongue)',
      color: design.colors.tongue,
      quantity: 2,
      mirrored: false,
      seamAllowance,
      outline: shape(0),
      guides: [[[0, t.L * 0.35], [0, t.L + 2 * pad - 6]]],
      labels: [{ x: 0, y: 8, text: 'Back · leave open to stuff', size: 6 }],
      notches: [],
      info: ['Top and bottom', 'Stitch the centre line on the top piece'],
    })
    out.push({
      key: 'template:tongueInsert',
      name: 'Tongue insert',
      group: 'template',
      material: 'Foam (1/2")',
      color: '#e8d36a',
      quantity: 1,
      mirrored: false,
      seamAllowance: 0,
      outline: shape(pad + 2),
      guides: [],
      labels: [],
      notches: [],
      info: ['Glue to the mouth bed'],
    })
  }

  // ---- teeth
  if (f.teeth === 'full' && f.movingJaw) {
    const L = m.lipLength
    const positions = toothPositions(m, 'full', p.toothSize)
    const strip = (lower: boolean): P[] => {
      const band = 6
      const pts: P[] = [
        [0, 0],
        [L, 0],
        [L, band],
      ]
      const teeth = positions.slice().sort((q, r) => r.s - q.s)
      for (const tp of teeth) {
        const scale = lower ? 0.8 : 1
        const h = (tp.canine ? p.fangSize : p.toothSize) * scale
        const w = (tp.canine ? p.fangSize * 0.42 : p.toothSize * 0.8) * scale
        const sx = Math.max(w / 2, Math.min(L - w / 2, tp.s))
        pts.push([sx + w / 2, band], [sx + w * 0.08, band + h], [sx - w * 0.08, band + h], [sx - w / 2, band])
      }
      pts.push([0, band])
      return pts
    }
    for (const lower of [false, true]) {
      out.push({
        key: `template:teeth${lower ? 'Lower' : 'Upper'}`,
        name: lower ? 'Lower teeth' : 'Upper teeth',
        group: 'template',
        material: 'Felt / craft foam or resin',
        color: design.colors.teeth,
        quantity: 2,
        mirrored: true,
        seamAllowance: 0,
        outline: strip(lower),
        guides: [[[0, 6], [L, 6]]],
        labels: [{ x: L / 2, y: 2.5, text: lower ? 'Glue along the lower lip (corner → centre)' : 'Glue along the upper lip (corner → centre)', size: 6 }],
        notches: [],
        info: ['Dashed line: lip line', 'Left end at the mouth corner'],
      })
    }
  } else if (f.teeth === 'fangs' || (f.teeth === 'full' && !f.movingJaw)) {
    const w = p.fangSize * 0.42
    const h = p.fangSize
    const fang: P[] = []
    const n = 16
    // right edge: straight-ish; left edge: curved toward the tip
    fang.push([-w / 2, 0], [w / 2, 0])
    for (let k = 1; k <= n; k++) {
      const t = k / n
      fang.push([w / 2 - w * 0.55 * t - 0.15 * w * Math.sin(Math.PI * t), h * t])
    }
    for (let k = n - 1; k >= 1; k--) {
      const t = k / n
      fang.push([-w / 2 + w * 0.05 * t + 0.1 * w * Math.sin(Math.PI * t), h * t])
    }
    out.push({
      key: 'template:fang',
      name: 'Fang',
      group: 'template',
      material: 'Felt (or resin)',
      color: design.colors.teeth,
      quantity: f.movingJaw ? 8 : 4,
      mirrored: false,
      seamAllowance: 0,
      outline: fang,
      guides: [],
      labels: [{ x: 0, y: 2.5, text: 'Base', size: 6 }],
      notches: [],
      info: ['Two layers per fang, stuffed', f.movingJaw ? 'Upper and lower fangs' : 'Upper fangs, over the lower lip'],
    })
  }
  return out
}
