import type { HeadBase } from '../model/headBase'
import { EarModel } from '../model/earModel'
import { earWrap, fluffSpan, fluffTop, frontStrips, innerTipSplits, type FrontStrip } from '../model/earWrap'
import { PATCH_BASE_OFFSET } from '../model/furPatch'
import { earParamsFor, type Design, type EyeStyle, type Marking } from '../model/design'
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
export function eyeProfile(model: HeadBase, style: EyeStyle, r: number): number {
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
export function buildEyeMesh(model: HeadBase, style: EyeStyle = 'domed'): EyeMesh {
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
function buildFollowMeEye(model: HeadBase): EyeMesh {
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
  /**
   * Back of the ear, inner ear, the border of back fur wrapping onto the front (rim), the
   * ear-tip marking (front or back), or the ear fluff tuft.
   */
  role: 'outer' | 'inner' | 'rim' | 'tip' | 'fluff'
  mesh: MeshArrays
  color: string
  /** Fur pile on this part (mm). */
  pile: number
  /** How far the fur stands out from the surface instead of lying along it (0–1; the tuft only). */
  lift?: number
}

/** Ear shells for the left ear in world space, split by colour. */
/** How far up the ear (fraction of its height) the 3D ear is built. */
const EAR_TIP_END = 0.995
/** How far the surface normal turns out across the rim at the ear's edge (0 = flat sheet). */
const RIM_ROLL = 0.75
/** At least this much of the fur on the wrap band turns from up the ear toward the nearer edge. */
const BAND_COMB = 0.6
/** The ear fluff tuft's base fills this share of the inner ear's cup (a stuffed mound, highest low in the middle). */
const FLUFF_FILL = 0.55
/** How far the tuft's fur stands out of the ear instead of lying along it (0–1). */
const FLUFF_LIFT = 0.6
/** At least this much of the tuft's fur fans out sideways from its middle. */
const FLUFF_FAN = 0.3

export function buildEarParts(model: HeadBase, design: Design, side: 'left' | 'right' = 'left'): EarPart[] {
  // A head with no ears (a bird's).
  if (model.earless) return []
  // Base 1.5 mm inside the head, continuing a little further in, so no seam shows from any angle.
  const ear = new EarModel(earParamsFor(design, side)).fitTo(model, 1.5)
  const T = ear.transform(model)
  const tip = earTipFor(design, side)
  const { start: tipStart, inner: innerTip } = earTipZone(tip)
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
    parts.push({ role: tipPart ? 'tip' : surf, mesh: shade(mesh, nu, nv, (i) => -1 + (2 * i) / nu), color, pile })
  }
  /**
   * The nap runs up the ear and turns out over the rim towards the edges, and the surface rolls
   * outward there like a padded ear edge, so long fur fringes past the outline (as on a real ear)
   * rather than only standing off the two faces. `wOf`: each grid vertex's place across the ear;
   * `comb`: the least share of the nap turned toward the nearer edge (the wrap band).
   */
  const shade = (mesh: MeshArrays, nu: number, nv: number, wOf: (i: number, j: number) => number, comb = 0): MeshArrays => {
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
        const w = wOf(i, j)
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
        const a = Math.max(comb, smooth((Math.abs(w) - 0.5) / 0.5))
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
    return { ...mesh, normals, flow }
  }
  /** One part of the front from strips of it (see frontStrips), meshed between each strip's edges. */
  const addFront = (strips: FrontStrip[], role: EarPart['role'], color: string, pile: number) => {
    const meshes: MeshArrays[] = []
    for (const st of strips) {
      const s1 = Math.min(st.s1, EAR_TIP_END)
      if (s1 - st.s0 < 1e-3) continue
      const nv = Math.max(4, Math.round((ear.p.earNotch ? 72 : 36) * (s1 - st.s0)))
      const full = st.from(st.s0) === -1 && st.to(st.s0) === 1
      const nu = st.zone === 'inner' ? 20 : full ? 28 : 6
      const at = (u: number, v: number) => st.from(v) + (st.to(v) - st.from(v)) * u
      const mesh = buildParamMesh((u, v) => T(ear.inner(at(u, v), v)), 0, 1, st.s0, s1, nu, nv)
      const wOf = (i: number, j: number) => at(i / nu, st.s0 + ((s1 - st.s0) * j) / nv)
      meshes.push(shade(mesh, nu, nv, wOf, st.zone === 'rim' ? BAND_COMB : 0))
    }
    if (meshes.length) parts.push({ role, mesh: mergeMeshes(meshes), color, pile })
  }
  const base = -0.06
  add('outer', base, tipStart, design.colors.earOuter, backPile)
  if (tip) add('outer', tipStart, 1, tip.color, tipPile, true)
  const wrap = earWrap(earParamsFor(design, side))
  if (!wrap.wrapped) {
    add('inner', base, innerTip ? tipStart : 1, design.colors.innerEar, innerPile)
    if (innerTip && tip) add('inner', tipStart, 1, tip.color, tipPile, true)
  } else {
    // The back fur wraps round the edge onto the front as a border round a smaller inner ear; above
    // the tip marking's start the border takes the tip colour (and so does the inner ear with Inner too).
    const below = frontStrips(wrap, base, tipStart)
    const above = frontStrips(wrap, tipStart, 1)
    const innerTips = innerTip && innerTipSplits(wrap, tipStart)
    addFront(below.filter((st) => st.zone === 'rim'), 'rim', design.colors.earOuter, backPile)
    addFront([...below, ...(innerTips ? [] : above)].filter((st) => st.zone === 'inner'), 'inner', design.colors.innerEar, innerPile)
    if (tip) addFront(innerTips ? above : above.filter((st) => st.zone === 'rim'), 'tip', tip.color, tipPile)
  }
  // The ear fluff tuft: a mound of long fur on the lower inner ear (see fluffSpan), standing out of
  // the ear and fanning up and out over the inner ear and the border.
  const fluff = design.earFluff
  const top = Math.min(fluffTop(wrap, fluff), EAR_TIP_END)
  if (fluff.enabled && top > 0.02) {
    const nu = 16
    const nv = Math.max(6, Math.round(48 * (top - base)))
    const at = (u: number, v: number) => {
      const [l, r] = fluffSpan(wrap, fluff, v)
      return l + (r - l) * u
    }
    const f = (u: number, v: number) => {
      const w = at(u, v)
      const p = ear.inner(w, v)
      // The cup's depth here below the line between the ear's edges, filled partly: highest in the
      // tuft's middle and low down, falling to the inner ear at its outline.
      const cup = ear.inner(1, v)[2] - p[2]
      const t = 2 * u - 1
      const rise = PATCH_BASE_OFFSET + FLUFF_FILL * Math.max(0, cup) * (1 - t * t) * Math.sqrt(Math.max(0, 1 - Math.max(0, v) / top))
      return T([p[0], p[1], p[2] + rise])
    }
    const mesh = buildParamMesh(f, 0, 1, base, top, nu, nv)
    parts.push({ role: 'fluff', mesh: shade(mesh, nu, nv, (i) => -1 + (2 * i) / nu, FLUFF_FAN), color: fluff.color, pile: fluff.pile, lift: FLUFF_LIFT })
  }
  return parts
}

/** Several meshes as one (positions, normals, uvs and fur flow kept per vertex). */
function mergeMeshes(meshes: MeshArrays[]): MeshArrays {
  if (meshes.length === 1) return meshes[0]
  const nVert = meshes.reduce((n, m) => n + m.positions.length / 3, 0)
  const nIdx = meshes.reduce((n, m) => n + m.indices.length, 0)
  const positions = new Float32Array(nVert * 3)
  const normals = new Float32Array(nVert * 3)
  const flow = new Float32Array(nVert * 3)
  const uvs = new Float32Array(nVert * 2)
  const indices = new Uint32Array(nIdx)
  let v = 0
  let k = 0
  for (const m of meshes) {
    positions.set(m.positions, v * 3)
    normals.set(m.normals, v * 3)
    if (m.flow) flow.set(m.flow, v * 3)
    uvs.set(m.uvs, v * 2)
    for (let i = 0; i < m.indices.length; i++) indices[k + i] = m.indices[i] + v
    v += m.positions.length / 3
    k += m.indices.length
  }
  return { positions, normals, uvs, indices, flow }
}

/** The ear-tip marking that applies to one ear, if any. */
export function earTipFor(design: Design, side: 'left' | 'right') {
  return design.markings.find((m) => m.enabled && m.type === 'earTips' && (m.side === 'both' || m.side === side))
}

/** Where an ear tip marking starts up the ear (s: 0 base, 1 tip; 1 with no marking) and whether it covers the inner
 *  ear too (Inner too). Shared by the 3D ears, the ear drawings and the pattern, so they always agree. */
export function earTipZone(tip: Pick<Marking, 'size' | 'extent'> | null | undefined): { start: number; inner: boolean } {
  return tip ? { start: 1 - (0.12 + 0.5 * tip.size), inner: tip.extent >= 0.5 } : { start: 1, inner: false }
}

/** One ear's tip marking as its front shows it: colour, where it starts (s), whether it covers the inner ear too. */
export function earTipLook(design: Design, side: 'left' | 'right'): { color: string; start: number; inner: boolean } | null {
  const tip = earTipFor(design, side)
  return tip ? { color: tip.color, ...earTipZone(tip) } : null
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
