import type { HeadModel } from '../model/headModel'
import { EarModel } from '../model/earModel'
import type { Design, EyeStyle } from '../model/design'
import { type Vec3, add, scale } from '../geometry/vec'
import { buildParamMesh, type MeshArrays } from './headGeometry'

export interface EyeMesh {
  mesh: MeshArrays
  a: number
  b: number
}

/** Surface offset of the eye insert at radius r (0 centre .. 1 rim), mm along the normal. */
export function eyeProfile(model: HeadModel, style: EyeStyle, r: number): number {
  const e = model.eye
  const rr = Math.min(1, r)
  if (style === 'flat') return -1.2
  if (style === 'followMe') return -model.p.eyeConcavity * (1 - rr * rr) - 1.2
  return 0.14 * Math.min(e.a, e.b) * (1 - rr * rr) - 1.2
}

/** Eye insert filling the eye opening (left eye; mirror for right): domed, flat or a concave follow-me dish. */
export function buildEyeMesh(model: HeadModel, style: EyeStyle = 'domed'): EyeMesh {
  const e = model.eye
  const nt = 64
  const nr = 10
  const cols = nt + 1
  const rows = nr + 1
  const R = Math.max(e.a, e.b)
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  for (let i = 0; i < cols; i++) {
    const t = (2 * Math.PI * i) / nt
    const [X, Y] = model.eyeShape(t)
    // March outward from the centre so each projection starts close to its answer.
    let guess = e.param
    for (let j = 0; j < rows; j++) {
      const r = j / nr
      const lx = e.a * r * X
      const ly = e.b * r * Y
      const q = add(add(e.center, scale(e.e1, lx)), scale(e.e2, ly))
      guess = model.project(q, guess, 10)
      const sp = model.point(guess.z, guess.theta)
      const p: Vec3 = add(sp, scale(e.normal, eyeProfile(model, style, r)))
      const o = (j * cols + i) * 3
      positions.set(p, o)
      uvs[(j * cols + i) * 2] = 0.5 + lx / (2 * R)
      uvs[(j * cols + i) * 2 + 1] = 0.5 - ly / (2 * R)
    }
  }
  const indices = new Uint32Array(nt * nr * 6)
  let k = 0
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < nt; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.set([a, b, d, a, d, c], k)
      k += 6
    }
  }
  return { mesh: { positions, normals: new Float32Array(0), uvs, indices }, a: e.a, b: e.b }
}

export interface EarPart {
  mesh: MeshArrays
  color: string
  /** Fur pile on this part (mm). */
  pile: number
}

/** Ear shells for the left ear in world space, split by colour. */
export function buildEarParts(model: HeadModel, design: Design, side: 'left' | 'right' = 'left'): EarPart[] {
  // Base 1.5 mm inside the head, continuing a little further in, so no seam shows from any angle.
  const ear = new EarModel(design.params).fitTo(model, 1.5)
  const T = ear.transform(model)
  const tip = earTipFor(design, side)
  const tipStart = tip ? 1 - (0.12 + 0.5 * tip.size) : 1
  const innerTip = !!tip && tip.extent >= 0.5
  const parts: EarPart[] = []
  const basePile = design.fur.pile
  const tipPile = tip?.pile ?? basePile
  // The pattern's ear nap points up the ear (local +y); carry it through the transform.
  const o = T([0, 0, 0])
  const up = T([0, 100, 0])
  const l = Math.hypot(up[0] - o[0], up[1] - o[1], up[2] - o[2]) || 1
  const nap: [number, number, number] = [(up[0] - o[0]) / l, (up[1] - o[1]) / l, (up[2] - o[2]) / l]
  const add = (surf: 'inner' | 'outer', s0: number, s1: number, color: string, pile = basePile) => {
    if (s1 - s0 < 1e-3) return
    const f =
      surf === 'inner'
        ? (u: number, v: number) => T(ear.inner(u, v))
        : (u: number, v: number) => T(ear.outer(u, v))
    const nv = Math.max(4, Math.round(36 * (s1 - s0)))
    const mesh = buildParamMesh(f, -1, 1, s0, s1, 28, nv, surf === 'outer')
    const flow = new Float32Array(mesh.positions.length)
    for (let i = 0; i < flow.length; i += 3) flow.set(nap, i)
    parts.push({ mesh: { ...mesh, flow }, color, pile })
  }
  const base = -0.06
  add('outer', base, tipStart, design.colors.earOuter)
  if (tip) add('outer', tipStart, 1, tip.color, tipPile)
  add('inner', base, innerTip ? tipStart : 1, design.colors.innerEar)
  if (innerTip && tip) add('inner', tipStart, 1, tip.color, tipPile)
  return parts
}

/** The ear-tip marking that applies to one ear, if any. */
export function earTipFor(design: Design, side: 'left' | 'right') {
  return design.markings.find((m) => m.enabled && m.type === 'earTips' && (m.side === 'both' || m.side === side))
}

/** Mirror a mesh across X (for the right eye / ear), fixing triangle winding. */
export function mirrorX(m: MeshArrays): MeshArrays {
  const positions = m.positions.slice()
  for (let i = 0; i < positions.length; i += 3) positions[i] = -positions[i]
  const indices = m.indices.slice()
  for (let i = 0; i < indices.length; i += 3) {
    const t = indices[i + 1]
    indices[i + 1] = indices[i + 2]
    indices[i + 2] = t
  }
  const normals = m.normals.slice()
  for (let i = 0; i < normals.length; i += 3) normals[i] = -normals[i]
  let flow: Float32Array | undefined
  if (m.flow) {
    flow = m.flow.slice()
    for (let i = 0; i < flow.length; i += 3) flow[i] = -flow[i]
  }
  return { positions, normals, uvs: m.uvs, indices, flow }
}
