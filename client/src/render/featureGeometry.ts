import type { HeadModel } from '../model/headModel'
import { EarModel } from '../model/earModel'
import { earParamsFor, type Design, type EyeStyle } from '../model/design'
import { type Vec3, add, scale } from '../geometry/vec'
import { buildParamMesh, type MeshArrays } from './headGeometry'
import { vertexNormals } from './strands'
import {
  RHO_HOLE,
  RHO_WALL,
  SOCKET,
  SOCKET_SEGMENTS,
  eyeFrameToWorld,
  eyeOutlineXY,
  eyeSurfaceHeight,
  followMeEye,
} from '../model/followMe'

export interface EyeMesh {
  /** The eye itself (textured with the eye artwork). */
  mesh: MeshArrays
  /** Follow-me eyes: the socket's wall around the recessed eye. */
  socket: MeshArrays | null
  a: number
  b: number
  /** Texture half-extent (mm): the eye artwork spans ±R around the centre. */
  R: number
}

/** Surface offset of a domed or flat eye insert at radius r (0 centre .. 1 rim), mm along the normal. */
export function eyeProfile(model: HeadModel, style: EyeStyle, r: number): number {
  const e = model.eye
  const rr = Math.min(1, r)
  if (style !== 'domed') return -1.2
  return 0.14 * Math.min(e.a, e.b) * (1 - rr * rr) - 1.2
}

/**
 * Eye for the left eye opening (mirror for the right). A flat eye is a flat sheet in the opening
 * (the head is flattened around it, see `HeadOptions.flatEyes`); a domed eye follows the head's
 * curve with a dome; a follow-me eye is a flat eye set back in its socket.
 */
export function buildEyeMesh(model: HeadModel, style: EyeStyle = 'domed'): EyeMesh {
  if (style === 'followMe') return buildFollowMeEye(model)
  const e = model.eye
  const nt = 64
  const nr = 10
  const cols = nt + 1
  const rows = nr + 1
  const R = e.reach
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
      let p: Vec3
      if (style === 'flat') {
        // A flat sheet in the plane of the head's flat eye bed.
        p = add(q, scale(e.normal, eyeProfile(model, style, r)))
      } else {
        guess = model.project(q, guess, 10)
        p = add(model.point(guess.z, guess.theta), scale(e.normal, eyeProfile(model, style, r)))
      }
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
  return { mesh: { positions, normals: new Float32Array(0), uvs, indices }, socket: null, a: e.a, b: e.b, R }
}

/**
 * Follow-me eye: the flat eye `followMeDepth` mm behind the opening, seen through the hole in
 * the socket's end wall, and the socket's wall from the head surface down to it. The wall starts
 * a little outside the opening and just under the surface, so no gap shows at the edge.
 */
function buildFollowMeEye(model: HeadModel): EyeMesh {
  const e = model.eye
  const nt = SOCKET_SEGMENTS
  const { zEye, rim } = followMeEye(model)
  const R = e.reach
  const uv = (x: number, y: number): [number, number] => [0.5 + x / (2 * R), 0.5 - y / (2 * R)]

  // Socket wall: rings from the head surface inward and down to the eye.
  const ringsXYZ = (t: number, i: number): [number, number, number][] => {
    const [xo, yo] = eyeOutlineXY(model, t, 1.5)
    const [xw, yw] = eyeOutlineXY(model, t, RHO_WALL)
    const [xh, yh] = eyeOutlineXY(model, t, RHO_HOLE)
    const ledge = zEye + SOCKET.endWall
    return [
      [xo, yo, eyeSurfaceHeight(model, xo, yo).h - 0.8],
      [xw, yw, rim[i] - 0.4],
      [xw, yw, ledge],
      [xh, yh, ledge],
      [xh, yh, zEye],
    ]
  }
  const nRings = 5
  const cols = nt + 1
  const wallPos = new Float32Array(cols * nRings * 3)
  const wallUv = new Float32Array(cols * nRings * 2)
  for (let i = 0; i < cols; i++) {
    const t = (2 * Math.PI * (i % nt)) / nt
    ringsXYZ(t, i % nt).forEach(([x, y, z], j) => {
      wallPos.set(eyeFrameToWorld(model, x, y, z), (j * cols + i) * 3)
      wallUv.set(uv(x, y), (j * cols + i) * 2)
    })
  }
  const wallIdx = new Uint32Array(nt * (nRings - 1) * 6)
  let k = 0
  for (let j = 0; j < nRings - 1; j++) {
    for (let i = 0; i < nt; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      wallIdx.set([a, d, b, a, c, d], k)
      k += 6
    }
  }

  // The flat eye: a disc filling the hole in the end wall.
  const nr = 8
  const pos = new Float32Array(cols * (nr + 1) * 3)
  const uvs = new Float32Array(cols * (nr + 1) * 2)
  for (let i = 0; i < cols; i++) {
    const t = (2 * Math.PI * (i % nt)) / nt
    const [xh, yh] = eyeOutlineXY(model, t, RHO_HOLE)
    for (let j = 0; j <= nr; j++) {
      const f = j / nr
      pos.set(eyeFrameToWorld(model, xh * f, yh * f, zEye), (j * cols + i) * 3)
      uvs.set(uv(xh * f, yh * f), (j * cols + i) * 2)
    }
  }
  const idx = new Uint32Array(nt * nr * 6)
  k = 0
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < nt; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      idx.set([a, b, d, a, d, c], k)
      k += 6
    }
  }
  return {
    mesh: { positions: pos, normals: new Float32Array(0), uvs, indices: idx },
    socket: { positions: wallPos, normals: new Float32Array(0), uvs: wallUv, indices: wallIdx },
    a: e.a,
    b: e.b,
    R,
  }
}

export interface EarPart {
  /** Back of the ear, inner ear, or the ear-tip marking (front or back). */
  role: 'outer' | 'inner' | 'tip'
  mesh: MeshArrays
  color: string
  /** Fur pile on this part (mm). */
  pile: number
}

/** Ear shells for the left ear in world space, split by colour. */
/** How far up the ear (fraction of its height) the 3D ear is built. */
const EAR_TIP_END = 0.995
/** How far the surface normal turns out across the rim at the ear's edge (0 = flat sheet). */
const RIM_ROLL = 0.75

export function buildEarParts(model: HeadModel, design: Design, side: 'left' | 'right' = 'left'): EarPart[] {
  // Base 1.5 mm inside the head, continuing a little further in, so no seam shows from any angle.
  const ear = new EarModel(earParamsFor(design, side)).fitTo(model, 1.5)
  const T = ear.transform(model)
  const tip = earTipFor(design, side)
  const tipStart = tip ? 1 - (0.12 + 0.5 * tip.size) : 1
  const innerTip = !!tip && tip.extent >= 0.5
  const parts: EarPart[] = []
  const backPile = design.earFur.back ?? design.fur.pile
  const innerPile = design.earFur.inner ?? design.fur.pile
  const tipPile = tip?.pile ?? backPile
  // The pattern's ear nap points up the ear (local +y); carry it through the transform.
  const o = T([0, 0, 0])
  const up = T([0, 100, 0])
  const l = Math.hypot(up[0] - o[0], up[1] - o[1], up[2] - o[2]) || 1
  const nap: [number, number, number] = [(up[0] - o[0]) / l, (up[1] - o[1]) / l, (up[2] - o[2]) / l]
  const add = (surf: 'inner' | 'outer', s0: number, s1In: number, color: string, pile: number, tipPart = false) => {
    // Stop a hair short of the tip, where the ear closes to a point: the vertices there all
    // coincide, have no normal, and render (and grow fur) black.
    const s1 = Math.min(s1In, EAR_TIP_END)
    if (s1 - s0 < 1e-3) return
    const f =
      surf === 'inner'
        ? (u: number, v: number) => T(ear.inner(u, v))
        : (u: number, v: number) => T(ear.outer(u, v))
    const nv = Math.max(4, Math.round((ear.p.earNotch ? 72 : 36) * (s1 - s0)))
    const nu = 28
    const mesh = buildParamMesh(f, -1, 1, s0, s1, nu, nv, surf === 'outer')
    // The nap runs up the ear and turns out over the rim towards the edges, and the surface rolls
    // outward there like a padded ear edge, so long fur fringes past the outline (as on a real ear)
    // rather than only standing off the two faces.
    const P = mesh.positions
    const normals = vertexNormals(P, mesh.indices)
    const flow = new Float32Array(P.length)
    const smooth = (x: number) => {
      const t = Math.min(1, Math.max(0, x))
      return t * t * (3 - 2 * t)
    }
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const o = (j * (nu + 1) + i) * 3
        const w = -1 + (2 * i) / nu
        // Across the ear, towards the nearer edge.
        const i0 = (j * (nu + 1) + Math.max(0, i - 1)) * 3
        const i1 = (j * (nu + 1) + Math.min(nu, i + 1)) * 3
        const sgn = Math.sign(w)
        let sx = (P[i1] - P[i0]) * sgn
        let sy = (P[i1 + 1] - P[i0 + 1]) * sgn
        let sz = (P[i1 + 2] - P[i0 + 2]) * sgn
        const sl = Math.hypot(sx, sy, sz) || 1
        sx /= sl
        sy /= sl
        sz /= sl
        const a = smooth((Math.abs(w) - 0.5) / 0.5)
        const fx = nap[0] * (1 - a) + sx * a
        const fy = nap[1] * (1 - a) + sy * a
        const fz = nap[2] * (1 - a) + sz * a
        const fl = Math.hypot(fx, fy, fz) || 1
        flow[o] = fx / fl
        flow[o + 1] = fy / fl
        flow[o + 2] = fz / fl
        const r = RIM_ROLL * smooth((Math.abs(w) - 0.65) / 0.35)
        const nx = normals[o] * (1 - r) + sx * r
        const ny = normals[o + 1] * (1 - r) + sy * r
        const nz = normals[o + 2] * (1 - r) + sz * r
        const nl = Math.hypot(nx, ny, nz) || 1
        normals[o] = nx / nl
        normals[o + 1] = ny / nl
        normals[o + 2] = nz / nl
      }
    }
    parts.push({ role: tipPart ? 'tip' : surf, mesh: { ...mesh, normals, flow }, color, pile })
  }
  const base = -0.06
  add('outer', base, tipStart, design.colors.earOuter, backPile)
  if (tip) add('outer', tipStart, 1, tip.color, tipPile, true)
  add('inner', base, innerTip ? tipStart : 1, design.colors.innerEar, innerPile)
  if (innerTip && tip) add('inner', tipStart, 1, tip.color, tipPile, true)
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
