import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import type { HeadModel } from '../model/headModel'
import type { HeadRegions } from '../model/regions'
import { type MouthGeometry, rotateJaw } from '../model/mouth'
import { meshPolygon, type ParamSurface } from '../pattern/meshPiece'
import { smoothstep } from '../geometry/vec'
import type { MeshArrays } from './headGeometry'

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

/** Mesh a left-half parameter region and mirror it to the right side. */
export function meshMirrored(
  model: HeadModel,
  geomL: MultiPolygon,
  opts: { boundary: number; interior: number },
): { positions: number[]; uvs: number[]; params: [number, number][]; indices: number[] } {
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

function toArrays(model: HeadModel, m: ReturnType<typeof meshMirrored>): MeshArrays {
  const normals = new Float32Array(m.positions.length)
  m.params.forEach(([u, v], i) => {
    const n = model.normal(model.zOfV(Math.min(0.9995, Math.max(0.0005, v))), u)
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
  const opts = { boundary: 3, interior: 5 }
  const upperGeom = polygonClipping.difference(HALF_DOMAIN, regions.jaw.L)
  const up = meshMirrored(model, upperGeom, opts)
  const jw = meshMirrored(model, [regions.jaw.L], opts)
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
