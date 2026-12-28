import { Color, MeshLambertMaterial, MeshStandardMaterial, type Texture, Vector3 } from 'three'
import type { Vec3 } from '../geometry/vec'

/**
 * Shell-texture fur. The mesh is drawn as an InstancedMesh with one instance
 * per shell; each shell is pushed out along the normal (and bent along the
 * fur flow and by gravity) and keeps only the pixels that belong to a strand.
 * Strands come from a 3D cell noise on the undisplaced surface position, so
 * they need no texture coordinates and do not pinch at the poles.
 */
/**
 * three.js layer for fur drawn over a surface (shells and strands). The view's camera draws it; contact shadows and
 * other passes that only need the surface leave it out (each fur shell redraws the whole surface).
 */
export const FUR_LAYER = 1

export interface FurUniforms {
  uFurLen: { value: number }
  uFurLayers: { value: number }
  uFurGravity: { value: Vector3 }
  uFurSpacing: { value: number }
  uFurMask: { value: Texture | null }
}

export function makeFurMaterial(opts: {
  map?: Texture | null
  color?: string
  mask?: Texture | null
  /** Plain diffuse lighting: much cheaper per pixel, and fur this rough barely shines anyway. */
  lambert?: boolean
}): {
  material: MeshStandardMaterial | MeshLambertMaterial
  uniforms: FurUniforms
} {
  const uniforms: FurUniforms = {
    uFurLen: { value: 20 },
    uFurLayers: { value: 24 },
    uFurGravity: { value: new Vector3(0, -1, 0) },
    uFurSpacing: { value: 1.1 },
    uFurMask: { value: opts.mask ?? null },
  }
  const color = new Color(opts.map ? '#ffffff' : (opts.color ?? '#888888'))
  const material = opts.lambert
    ? new MeshLambertMaterial({ map: opts.map ?? null, color })
    : new MeshStandardMaterial({ map: opts.map ?? null, color, roughness: 0.95, metalness: 0 })
  if (opts.mask) material.defines = { FUR_MASK: '' }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 furDir;
uniform float uFurLen;
uniform float uFurLayers;
uniform vec3 uFurGravity;
#ifdef FUR_MASK
uniform sampler2D uFurMask;
#endif
varying float vFurH;
varying vec3 vFurBase;
varying float vFurMask;`,
      )
      .replace(
        '#include <begin_vertex>',
        `float furH = (float(gl_InstanceID) + 1.0) / uFurLayers;
float furM = 1.0;
#ifdef FUR_MASK
furM = texture2D(uFurMask, uv).r;
#endif
float furL = uFurLen * furM;
vec3 transformed = position + normal * (furL * furH)
  + (furDir * 0.5 + uFurGravity * 0.3) * (furL * furH * furH);
vFurH = furH;
vFurBase = position;
vFurMask = furM;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uFurSpacing;
varying float vFurH;
varying vec3 vFurBase;
varying float vFurMask;
vec4 furHash(vec3 p) {
  vec4 p4 = fract(vec4(p.xyzx) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
float furStrand(vec3 p, float h) {
  vec3 c = floor(p);
  vec4 r = furHash(c);
  float len = 0.45 + 0.55 * r.w;
  if (h > len) return 0.0;
  vec3 centre = 0.5 + (r.xyz - 0.5) * 0.6;
  float radius = 0.72 * (1.0 - h / len);
  return step(length(fract(p) - centre), radius);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
if (diffuseColor.a < 0.5 || vFurMask < 0.012) discard;
vec3 furP = vFurBase / uFurSpacing;
if (furStrand(furP, vFurH) + furStrand(furP * 1.37 + vec3(0.5, 0.37, 0.71), vFurH) < 0.5) discard;
diffuseColor.rgb *= mix(0.45, 1.1, vFurH);
diffuseColor.a = 1.0;`,
      )
  }
  material.customProgramCacheKey = () => (opts.mask ? 'fur-mask' : 'fur') + (opts.lambert ? '-lambert' : '')
  return { material, uniforms }
}

/**
 * Per-vertex comb direction projected onto the surface: the pattern's nap
 * where the vertex has one (perVertex, non-zero), else the general flow.
 * `lift` (0..1) is for fur that stands up: the lean shrinks so the shells
 * rise more straight off the surface.
 */
export function furDirections(normals: ArrayLike<number>, flow: Vec3, perVertex?: ArrayLike<number>, lift = 0): Float32Array {
  const lean = 1 - 0.8 * Math.min(1, Math.max(0, lift))
  const n = normals.length / 3
  const out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const nx = normals[3 * i]
    const ny = normals[3 * i + 1]
    const nz = normals[3 * i + 2]
    let fx = flow[0]
    let fy = flow[1]
    let fz = flow[2]
    if (perVertex) {
      const px = perVertex[3 * i]
      const py = perVertex[3 * i + 1]
      const pz = perVertex[3 * i + 2]
      if (px * px + py * py + pz * pz > 0.09) {
        fx = px
        fy = py
        fz = pz
      }
    }
    const k = fx * nx + fy * ny + fz * nz
    let x = fx - k * nx
    let y = fy - k * ny
    let z = fz - k * nz
    const l = Math.hypot(x, y, z)
    if (l > 1e-6) {
      x *= lean / l
      y *= lean / l
      z *= lean / l
    } else {
      x = y = z = 0
    }
    out[3 * i] = x
    out[3 * i + 1] = y
    out[3 * i + 2] = z
  }
  return out
}

/** Number of shells for a pile length: about one per 0.9 mm, within limits. */
export function furLayers(length: number): number {
  return Math.max(10, Math.min(32, Math.round(length / 0.9)))
}
