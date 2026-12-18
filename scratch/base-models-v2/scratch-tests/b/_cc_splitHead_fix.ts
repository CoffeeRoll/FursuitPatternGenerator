import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import type { HeadModel } from '../src/model/headModel'
import type { HeadRegions } from '../src/model/regions'
import { type MouthGeometry, rotateJaw } from '../src/model/mouth'
import { meshPolygon, type ParamSurface } from './_cc_meshPiece_fix'
import { cross, dist, normalize, smoothstep, sub, type Vec3 } from '../src/geometry/vec'
import type { MeshArrays } from '../src/render/headGeometry'

/**
 * Head meshes for a moving jaw: the head without the lower jaw, and the lower
 * jaw on its own, both triangulated so their edges follow the lip line exactly.
 * Texture coordinates match the regular head mesh so the same painted texture
 * is used.
 */
export interface SplitHead {
  upper: MeshArrays
  /** Per-vertex share of the jaw rotation for the upper mesh (stretchy throat fur). */
  upperWeights: Float32Array
  jaw: MeshArrays
}

export const HALF_DOMAIN: Polygon = [
  [
    [0, 0],
    [Math.PI, 0],
    [Math.PI, 1],
    [0, 1],
    [0, 0],
  ],
]

interface HalfMeshes {
  positions: number[]
  uvs: number[]
  params: [number, number][]
  indices: number[]
}

/** Mesh a left-half parameter region and mirror it to the right side. */
export function meshMirrored(
  model: HeadModel,
  geomL: MultiPolygon,
  opts: { boundary: number; interior: number; plane?: (u: number, v: number) => [number, number] },
): HalfMeshes {
  const surface: ParamSurface = { eval: (u, v) => model.evalUV(u, v), orientation: 1 }
  const positions: number[] = []
  const uvs: number[] = []
  const params: [number, number][] = []
  const indices: number[] = []
  // Polygon clipping can leave centre-line points a hair off u = 0 / u = pi;
  // snap them so the centre line is exactly straight (no sliver triangles).
  const snap = (u: number) => (Math.abs(u) < 1e-7 ? 0 : Math.abs(u - Math.PI) < 1e-7 ? Math.PI : u)
  for (const polyIn of geomL) {
    const poly: Polygon = polyIn.map((ring) => ring.map(([u, v]) => [snap(u), v] as [number, number]))
    const pm = meshPolygon(surface, poly, opts)
    for (const side of [1, -1]) {
      const base = positions.length / 3
      pm.mesh.positions.forEach((p, i) => {
        const [u, v] = pm.param[i]
        // keep the centre line exactly on x = 0 so both halves meet
        const onCentre = Math.abs(u) < 1e-9 || Math.abs(Math.abs(u) - Math.PI) < 1e-9
        positions.push(onCentre ? 0 : p[0] * side, p[1], p[2])
        uvs.push((side * u + Math.PI) / (2 * Math.PI), v)
        params.push([side * u, v])
      })
      for (const [a, b, c] of pm.mesh.triangles) {
        if (side === 1) indices.push(base + a, base + b, base + c)
        else indices.push(base + a, base + c, base + b)
      }
    }
  }
  return { positions, uvs, params, indices }
}

/**
 * The front of the head is meshed finer than the rest: the rim of the nose pad and the roll of
 * the lip pads are only a few millimetres wide, and a nose or a lip made of 5 mm triangles shows
 * every one of them. The fine part reaches FRONT_DEPTH (mm) back from the front of the head, or
 * FRONT_MARGIN behind the nose and the front curve of the lips where a large nose or a wide
 * mouth goes further back than that, and never further than FRONT_MAX.
 */
const FRONT_DEPTH = 50
const FRONT_MARGIN = 8
const FRONT_MAX = 110
const FRONT_MESH = { boundary: 1.5, interior: 2 }
/** The same spacing along the edges as the front, so the two meet point for point where they join. */
const REST_MESH = { boundary: 1.5, interior: 5 }

/** Where the fine mesh of the front of the head ends (v): behind the nose and the front of the lips. */
export function fineFrontEdge(model: HeadModel, regions: HeadRegions): number {
  let vNose = 0
  for (const poly of regions.nose) for (const ring of poly) for (const q of ring) vNose = Math.max(vNose, q[1])
  let z = model.zOfV(vNose)
  for (const q of model.lip.params.slice(model.lip.frontStart)) z = Math.min(z, q.z)
  return model.vOfZ(Math.max(model.zFront - FRONT_MAX, Math.min(model.zFront - FRONT_DEPTH, z - FRONT_MARGIN)))
}

/**
 * A flat map of the front of the head (v up to vMax) to choose its triangles in: the view from
 * straight ahead, opened out so that a small square on the surface stays a square on the map
 * wherever it is. Each ring around the front pole becomes a circle; the circles are spaced so
 * that the map stretches the surface as much along the head as around it (around a round nose
 * tip that is the plain front view, along a tube-shaped snout the rings spread out). Triangles
 * that are well shaped on the map are then well shaped on the head, right up to the pole, which
 * is one point on the head but a whole edge of the (u, v) rectangle.
 */
function frontPlane(model: HeadModel, vMax: number): (u: number, v: number) => [number, number] {
  const K = 48
  const dv = vMax / K
  // length of surface per radian around the head and per unit of v along it, over four meridians
  const stretch = (v: number): [number, number] => {
    let around = 0
    let along = 0
    for (const u of [0.5, 1.2, 1.9, 2.6]) {
      const p = model.evalUV(u, v)
      around += dist(model.evalUV(u + 0.02, v), p) / 0.02
      along += dist(model.evalUV(u, v + 2e-4), p) / 2e-4
    }
    return [around / 4, along / 4]
  }
  const lnR = new Float64Array(K + 1)
  let [around, along] = stretch(dv)
  lnR[1] = Math.log(Math.max(around, 1e-3))
  let slope = along / Math.max(around, 1e-3)
  for (let k = 2; k <= K; k++) {
    ;[around, along] = stretch(k * dv)
    const next = along / Math.max(around, 1e-3)
    lnR[k] = lnR[k - 1] + 0.5 * (slope + next) * dv
    slope = next
  }
  const r1 = Math.exp(lnR[1])
  return (u, v) => {
    const t = Math.min(K, Math.max(0, v / dv))
    const k = Math.min(K - 1, Math.floor(t))
    // a hair more than nothing at the pole, so the two ends of that edge stay two points on the map
    const r = 0.02 + (t <= 1 ? r1 * t : Math.exp(lnR[k] + (lnR[k + 1] - lnR[k]) * (t - k)))
    // The centre line has to stay exactly straight on the map: sin(pi) is not quite zero, and a
    // row of edge points that is bent by that little makes the triangulation give up and fall
    // back to a much slower one.
    const onCentre = Math.abs(u) < 1e-9 || Math.abs(Math.abs(u) - Math.PI) < 1e-9
    return [onCentre ? 0 : r * Math.sin(u), r * Math.cos(u)]
  }
}

/**
 * Normals close to the front pole. The model's own normal steps along z and around the head,
 * and beside the pole neither step is small any more (0.6 mm along z is several millimetres of
 * surface there, and every angle is the same point), so on a nose that is tilted up it comes out
 * turned a different way for each direction it is asked from. Here the normal is taken from four
 * points a fraction of a millimetre to either side instead, and eased into the model's normal a
 * few millimetres out.
 */
function poleNormals(model: HeadModel): (u: number, v: number) => Vec3 | null {
  const NEAR = 8
  const STEP = 0.4
  const v1 = 0.004
  const perV = dist(model.evalUV(Math.PI / 2, v1), model.evalUV(0, 0)) / v1
  return (u, v) => {
    const s = v * perV
    if (s >= NEAR) return null
    const at = (dx: number, dy: number) => {
      const x = s * Math.sin(u) + dx
      const y = s * Math.cos(u) + dy
      return model.evalUV(Math.atan2(x, y), Math.hypot(x, y) / perV)
    }
    let n = normalize(cross(sub(at(STEP, 0), at(-STEP, 0)), sub(at(0, STEP), at(0, -STEP))), [0, 0, 1])
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]]
    const w = smoothstep(NEAR / 2, NEAR, s)
    if (w <= 0) return n
    const far = model.normal(model.zOfV(Math.max(0.0005, v)), u)
    return normalize([n[0] + (far[0] - n[0]) * w, n[1] + (far[1] - n[1]) * w, n[2] + (far[2] - n[2]) * w], far)
  }
}

function joinMeshes(parts: HalfMeshes[]): HalfMeshes {
  const out: HalfMeshes = { positions: [], uvs: [], params: [], indices: [] }
  for (const m of parts) {
    const base = out.positions.length / 3
    for (const x of m.positions) out.positions.push(x)
    for (const x of m.uvs) out.uvs.push(x)
    for (const q of m.params) out.params.push(q)
    for (const i of m.indices) out.indices.push(base + i)
  }
  return out
}

/**
 * Gives every triangle at the front pole its own copy of the pole vertex, with the texture
 * coordinate of the direction the triangle lies in (the regular head mesh has the same: one pole
 * vertex per column). The pole is one point on the head but the whole top edge of the texture:
 * with a single shared vertex each triangle around it reaches across up to half the texture's
 * width, and the paint and the fur mask are then read from a blur of everything in between,
 * which shows as a dark triangle of fur on the nose.
 */
function fanPole(m: HalfMeshes): HalfMeshes {
  for (let t = 0; t < m.indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = m.indices[t + k]
      const a = m.indices[t + ((k + 1) % 3)]
      const b = m.indices[t + ((k + 2) % 3)]
      if (m.params[i][1] > 1e-9 || m.params[a][1] <= 1e-9 || m.params[b][1] <= 1e-9) continue
      m.indices[t + k] = m.params.length
      m.positions.push(m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2])
      m.uvs.push((m.uvs[2 * a] + m.uvs[2 * b]) / 2, m.uvs[2 * i + 1])
      m.params.push([(m.params[a][0] + m.params[b][0]) / 2, m.params[i][1]])
    }
  }
  return m
}

function toArrays(model: HeadModel, m: HalfMeshes): MeshArrays {
  const normals = new Float32Array(m.positions.length)
  const atPole = poleNormals(model)
  m.params.forEach(([u, v], i) => {
    const n = atPole(u, v) ?? model.normal(model.zOfV(Math.min(0.9995, Math.max(0.0005, v))), u)
    normals.set(n, i * 3)
  })
  return {
    positions: new Float32Array(m.positions),
    normals,
    uvs: new Float32Array(m.uvs),
    indices: new Uint32Array(m.indices),
  }
}

export function buildSplitHead(model: HeadModel, regions: HeadRegions, mouth: MouthGeometry): SplitHead | null {
  if (!regions.jaw) return null
  const vFront = fineFrontEdge(model, regions)
  // the band reaches past the edges of the (u, v) rectangle, so only its v = vFront side cuts
  const frontBand: Polygon = [
    [
      [-1, -1],
      [Math.PI + 1, -1],
      [Math.PI + 1, vFront],
      [-1, vFront],
      [-1, -1],
    ],
  ]
  const fine = { ...FRONT_MESH, plane: frontPlane(model, vFront) }
  const mesh = (geom: MultiPolygon) =>
    fanPole(
      joinMeshes([
        meshMirrored(model, polygonClipping.intersection(geom, frontBand), fine),
        meshMirrored(model, polygonClipping.difference(geom, frontBand), REST_MESH),
      ]),
    )
  const up = mesh(polygonClipping.difference(HALF_DOMAIN, regions.jaw.L))
  const jw = mesh([regions.jaw.L])
  const upper = toArrays(model, up)
  const jaw = toArrays(model, jw)

  const zMC = model.zMouthCorner
  const tMo = regions.seamKey.thetaMouth
  const band = Math.max(20, zMC - mouth.hinge.z)
  const upperWeights = new Float32Array(up.params.length)
  up.params.forEach(([u, v], i) => {
    const z = model.zOfV(v)
    if (z > zMC + 0.5) return
    upperWeights[i] = smoothstep(zMC - band, zMC, z) * smoothstep(tMo, tMo + 0.5, Math.abs(u))
  })
  return { upper, upperWeights, jaw }
}

/** Positions/normals of a mesh with each vertex rotated by weight * angle around the hinge. */
export function poseMesh(
  mesh: MeshArrays,
  hinge: { y: number; z: number },
  angle: number,
  weights?: Float32Array,
): MeshArrays {
  if (angle === 0) return mesh
  const positions = new Float32Array(mesh.positions.length)
  const normals = new Float32Array(mesh.normals.length)
  const flow = mesh.flow ? new Float32Array(mesh.flow.length) : undefined
  const n = mesh.positions.length / 3
  for (let i = 0; i < n; i++) {
    const w = weights ? weights[i] : 1
    const a = angle * w
    const p = rotateJaw([mesh.positions[3 * i], mesh.positions[3 * i + 1], mesh.positions[3 * i + 2]], hinge, a)
    positions.set(p, 3 * i)
    if (mesh.normals.length) {
      const q = rotateJaw([mesh.normals[3 * i], mesh.normals[3 * i + 1], mesh.normals[3 * i + 2]], { y: 0, z: 0 }, a)
      normals.set(q, 3 * i)
    }
    if (flow && mesh.flow) {
      const f = rotateJaw([mesh.flow[3 * i], mesh.flow[3 * i + 1], mesh.flow[3 * i + 2]], { y: 0, z: 0 }, a)
      flow.set(f, 3 * i)
    }
  }
  return { positions, normals, uvs: mesh.uvs, indices: mesh.indices, flow }
}
