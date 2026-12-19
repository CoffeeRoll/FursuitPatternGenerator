import type { HeadModel } from '../model/headModel'
import { HairModel, type HairPuff } from '../model/hair'
import { CheekFluffModel, type CheekFluff } from '../model/cheekFluff'
import type { FurPatch } from '../model/furPatch'
import { meshPolygon } from '../pattern/meshPiece'
import type { MeshArrays } from './headGeometry'
import { mirrorX } from './featureGeometry'

export interface HairMesh {
  model: HairModel
  /** The hair's base (the stuffed dome), with its comb direction per vertex. */
  mesh: MeshArrays
}

/**
 * Render mesh for the hair puff: the dome surface the pattern piece is flattened from, wound to
 * face outward. Texture coordinates follow the head's own (u, v) layout so the shell fur has the
 * head's strand density; `flow` holds the comb direction.
 */
export function buildHairMesh(model: HeadModel, hair: HairPuff): HairMesh | null {
  const hm = new HairModel(model, hair)
  const mesh = buildPatchMesh(model, hm)
  return mesh && { model: hm, mesh }
}

export interface CheekFluffMesh {
  model: CheekFluffModel
  /** The left and right patches' bases (stuffed domes), with their comb directions. */
  left: MeshArrays
  right: MeshArrays
}

/** Render meshes for the cheek fluff: the left patch and its mirror image. */
export function buildCheekFluffMesh(model: HeadModel, fluff: CheekFluff): CheekFluffMesh | null {
  const cm = new CheekFluffModel(model, fluff)
  const left = buildPatchMesh(model, cm)
  return left && { model: cm, left, right: mirrorX(left) }
}

/** The dome of a fur patch as a render mesh, wound to face outward. */
export function buildPatchMesh(model: HeadModel, hm: FurPatch): MeshArrays | null {
  if (hm.footprintArea < 50) return null
  const surface = hm.surface()
  let pm
  try {
    pm = meshPolygon(surface, [hm.outlineUV], { boundary: 3, interior: 5 })
  } catch {
    return null
  }
  const P = pm.mesh.positions
  const T = pm.mesh.triangles
  if (T.length < 2) return null
  const n = P.length
  const positions = new Float32Array(n * 3)
  const uvs = new Float32Array(n * 2)
  const flow = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    positions.set(P[i], i * 3)
    const [u, v] = pm.param[i]
    uvs[i * 2] = (u + Math.PI) / (2 * Math.PI)
    uvs[i * 2 + 1] = v
    flow.set(hm.comb(u, v), i * 3)
  }

  // Wind outward: compare one triangle with the head's normal under it.
  const [a, b, c] = T[Math.floor(T.length / 2)]
  const e1 = [P[b][0] - P[a][0], P[b][1] - P[a][1], P[b][2] - P[a][2]]
  const e2 = [P[c][0] - P[a][0], P[c][1] - P[a][1], P[c][2] - P[a][2]]
  const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  const [u0, v0] = pm.param[a]
  const hn = model.normal(model.zOfV(v0), u0)
  const flip = fn[0] * hn[0] + fn[1] * hn[1] + fn[2] * hn[2] < 0

  const indices = new Uint32Array(T.length * 3)
  const normals = new Float32Array(n * 3)
  T.forEach(([i, j, k], t) => {
    if (flip) [j, k] = [k, j]
    indices[t * 3] = i
    indices[t * 3 + 1] = j
    indices[t * 3 + 2] = k
    // area-weighted vertex normals
    const ax = P[j][0] - P[i][0]
    const ay = P[j][1] - P[i][1]
    const az = P[j][2] - P[i][2]
    const bx = P[k][0] - P[i][0]
    const by = P[k][1] - P[i][1]
    const bz = P[k][2] - P[i][2]
    const nx = ay * bz - az * by
    const ny = az * bx - ax * bz
    const nz = ax * by - ay * bx
    for (const q of [i, j, k]) {
      normals[q * 3] += nx
      normals[q * 3 + 1] += ny
      normals[q * 3 + 2] += nz
    }
  })
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1
    normals[i * 3] /= l
    normals[i * 3 + 1] /= l
    normals[i * 3 + 2] /= l
  }
  return { positions, normals, uvs, indices, flow }
}
