import {
  BufferAttribute,
  Color,
  type DepthTexture,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
} from 'three'
import type { StrandSet } from './strands'

/** Segments per strand ribbon. */
export const STRAND_SEGMENTS = 10

/** The ribbon template shared by every strand chunk: a strip of STRAND_SEGMENTS quads. */
export function ribbonTemplate() {
  const rows = STRAND_SEGMENTS + 1
  const t = new Float32Array(rows * 2)
  const side = new Float32Array(rows * 2)
  for (let i = 0; i < rows; i++) {
    t[i * 2] = t[i * 2 + 1] = i / STRAND_SEGMENTS
    side[i * 2] = -1
    side[i * 2 + 1] = 1
  }
  const index: number[] = []
  for (let i = 0; i < STRAND_SEGMENTS; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  return {
    index: new BufferAttribute(new Uint16Array(index), 1),
    aT: new BufferAttribute(t, 1),
    aSide: new BufferAttribute(side, 1),
    // A position attribute is required by three.js (bounds, draw range); the shader ignores it.
    position: new BufferAttribute(new Float32Array(rows * 2 * 3), 3),
  }
}

/**
 * The strands, drawn as one ribbon template (a strip of STRAND_SEGMENTS quads; aT runs from
 * root (0) to tip (1), aSide is the ribbon edge) per strand, split into geometries of at most `chunk` strands each, so a frame can draw
 * part of them. Strands are in random order, so every chunk (and any run of chunks from the
 * first) is an even sample of the whole coat. The ribbon template is shared.
 */
export function buildStrandChunks(set: StrandSet, chunk: number): InstancedBufferGeometry[] {
  const tpl = ribbonTemplate()
  const out: InstancedBufferGeometry[] = []
  for (let a = 0; a < set.count; a += chunk) {
    const b = Math.min(set.count, a + chunk)
    const g = new InstancedBufferGeometry()
    g.setIndex(tpl.index)
    g.setAttribute('aT', tpl.aT)
    g.setAttribute('aSide', tpl.aSide)
    g.setAttribute('position', tpl.position)
    const part = (arr: Float32Array, k: number) => new InstancedBufferAttribute(arr.subarray(a * k, b * k), k)
    g.setAttribute('iRoot', part(set.root, 3))
    g.setAttribute('iNormal', part(set.normal, 3))
    g.setAttribute('iComb', part(set.comb, 3))
    g.setAttribute('iColor', part(set.color, 3))
    g.setAttribute('iClump', part(set.clump, 3))
    g.setAttribute('iParams', part(set.params, 4))
    g.instanceCount = b - a
    out.push(g)
  }
  return out
}

const vertexShader = /* glsl */ `
attribute float aT;
attribute float aSide;
attribute vec3 iRoot;
attribute vec3 iNormal;
attribute vec3 iComb;
attribute vec3 iColor;
attribute vec3 iClump;
attribute vec4 iParams;

uniform float uGravity;
uniform float uCurl;
uniform float uLift;
uniform float uMinPx;
uniform float uPixel;
// hair locks over the fur (lockCover): off for a head without them
uniform sampler2D uCover;
uniform float uCoverOn;
uniform vec3 uCoverCentre;

// centroid: a strand is thinner than a pixel, so with multisampling the pixel centre is
// usually outside it, and plain interpolation would extrapolate (vT below 0, tangents
// through zero): NaNs that would stay in the averaged picture as black spots.
centroid varying vec3 vPos;
centroid varying vec3 vTan;
centroid varying vec3 vNrm;
centroid varying vec3 vCol;
centroid varying float vT;

const int STEPS = 10;
const float TAU = 6.2831853;

void main() {
  float L = iParams.x;
  float pressed = 0.0;
  // sewn hair locks press the fur under them flat (the cover map, see lockCover): fully where a lock lies on the fur
  // over this root, less the higher it is lifted over it, not at all under a lock lifted well clear of the fur
  if (uCoverOn > 0.5) {
    vec3 d = iRoot - uCoverCentre;
    vec4 cv = texture2D(uCover, vec2(atan(d.y, d.z) / TAU, atan(d.x, length(d.yz)) / 3.1415927 + 0.5));
    if (cv.r > 0.02) {
      float h = cv.g / cv.r * 400.0 - length(d);
      if (h > -3.0) pressed = cv.r * (1.0 - smoothstep(1.3 * L + 3.0, 2.2 * L + 8.0, h));
    }
    // a pressed strand lies down along its comb rather than standing short, so it still reads as fur
    L *= 1.0 - 0.3 * pressed;
  }
  float lift = uLift * (1.0 - 0.9 * pressed);
  float rnd = iParams.w;
  vec3 N = normalize(iNormal);
  vec3 C = iComb - N * dot(iComb, N);
  C = length(C) > 1e-4 ? normalize(C) : normalize(cross(N, vec3(0.3, 0.9, 0.1)));
  vec3 B = cross(N, C);

  // Strand centre line: it leaves the skin steeply, then lies down along the
  // comb direction; long pile also sags under gravity. Never dips into the skin.
  float lenN = clamp(L / 60.0, 0.0, 1.0);
  float th0 = lift * (mix(1.2, 0.62, lenN) + (rnd - 0.5) * 0.35);
  float th1 = lift * mix(0.38, 0.12, lenN);
  // Fur that stands up (a hair tuft) carries its lift as the comb's length beyond one:
  // it leaves the skin almost upright, stays up and hardly sags.
  float stand = clamp(length(iComb) - 1.0, 0.0, 1.0);
  th0 = mix(th0, 1.4 + (rnd - 0.5) * 0.25, stand);
  th1 = mix(th1, 1.05 + (rnd - 0.5) * 0.3, stand);
  float sag = uGravity * (1.0 - 0.8 * stand);
  vec3 down = vec3(0.0, -1.0, 0.0);
  vec3 p = vec3(0.0);
  vec3 d = N;
  float ds = aT * L / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    float s = (float(i) + 0.5) / float(STEPS) * aT;
    float th = mix(th0, th1, smoothstep(0.0, 0.85, s));
    d = cos(th) * C + sin(th) * N + down * (sag * lenN * s);
    float h = dot(d, N);
    if (h < 0.05) d += N * (0.05 - h);
    d = normalize(d);
    p += d * ds;
  }
  vec3 dp = d * L;

  // a gentle wave across the strand
  float ph = rnd * TAU;
  float freq = TAU * (1.1 + 1.5 * fract(rnd * 7.31));
  float amp = uCurl * L * 0.035;
  vec3 waveDir = B * sin(freq * aT + ph) + N * 0.4 * cos(freq * aT + ph);
  p += waveDir * amp * aT;
  dp += amp * (waveDir + aT * freq * (B * cos(freq * aT + ph) - N * 0.4 * sin(freq * aT + ph)));

  // lean into the clump toward the tip
  float x = clamp((aT - 0.1) / 0.9, 0.0, 1.0);
  float pull = x * x * (3.0 - 2.0 * x) * iParams.z;
  p += iClump * pull;
  dp += iClump * iParams.z * 6.0 * x * (1.0 - x) / 0.9;

  vec4 world = modelMatrix * vec4(iRoot + N * 0.15 + p, 1.0);
  vec3 T = normalize(mat3(modelMatrix) * dp);
  vec3 V = cameraPosition - world.xyz;
  float dist = length(V);
  V /= dist;
  vec3 side = cross(T, V);
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : normalize(cross(N, V) + vec3(1e-4));

  // Taper to a fine tip; never thinner than a fraction of a pixel so the
  // averaged frames converge to the right coverage.
  float w = iParams.y * mix(1.0, 0.1, pow(aT, 1.4));
  w = max(w, uMinPx * dist * uPixel);
  world.xyz += side * (aSide * 0.5 * w);

  vPos = world.xyz;
  vTan = T;
  vNrm = normalize(mat3(modelMatrix) * N);
  vCol = iColor;
  // a strand pressed flat under a lock is not darkened toward its root, so the fur beside the locks shows no dark blotches
  vT = mix(aT, 1.0, 0.8 * pressed);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

/** The strands' hair shading (also used for the hair's own strands, so both are lit alike). */
export const strandFragmentShader = /* glsl */ `
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uBackDir;
uniform vec3 uBackCol;
uniform vec3 uSky;
uniform vec3 uGround;
uniform float uRootOcc;
uniform float uSheen;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowOn;
uniform vec2 uShadowTexel;

// centroid: a strand is thinner than a pixel, so with multisampling the pixel centre is
// usually outside it, and plain interpolation would extrapolate (vT below 0, tangents
// through zero): NaNs that would stay in the averaged picture as black spots.
centroid varying vec3 vPos;
centroid varying vec3 vTan;
centroid varying vec3 vNrm;
centroid varying vec3 vCol;
centroid varying float vT;

const float INV_PI = 0.31830989;

// Kajiya-Kay style highlight around a tangent shifted toward (or away from) the normal.
float strandSpec(vec3 T, vec3 N, vec3 H, float shift, float power) {
  vec3 Ts = normalize(T + N * shift);
  float c = dot(Ts, H);
  return pow(sqrt(max(0.0, 1.0 - c * c)), power);
}

vec3 hairLight(vec3 Ld, vec3 Lc, vec3 T, vec3 N, vec3 V, vec3 col) {
  float tl = dot(T, Ld);
  float kk = sqrt(max(0.0, 1.0 - tl * tl));
  // the head and the rest of the coat shade strands on the far side
  float wrap = clamp((dot(N, Ld) + 0.45) / 1.45, 0.0, 1.0);
  vec3 H = normalize(Ld + V);
  float facing = smoothstep(-0.15, 0.35, dot(N, Ld));
  // primary (white) and secondary (tinted, broader) highlights
  float s1 = strandSpec(T, N, H, 0.12, 110.0) * 0.16;
  float s2 = strandSpec(T, N, H, -0.18, 26.0) * 0.2;
  vec3 diff = col * kk * wrap * INV_PI * 1.15;
  vec3 spec = (vec3(s1) + col * s2 * 2.2) * facing * uSheen;
  return Lc * (diff + spec);
}

float shadowAt(vec3 p) {
  vec4 s = uShadowMatrix * vec4(p, 1.0);
  vec3 c = s.xyz / s.w;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float lit = 0.0;
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++) {
      float d = texture2D(uShadowMap, c.xy + vec2(float(i), float(j)) * uShadowTexel * 1.5).r;
      lit += c.z - 0.004 > d ? 0.0 : 1.0;
    }
  return lit / 9.0;
}

void main() {
  // (guarded as well, for drivers that still extrapolate)
  float t = clamp(vT, 0.0, 1.0);
  vec3 T = length(vTan) > 1e-6 ? normalize(vTan) : vec3(0.0, 1.0, 0.0);
  vec3 N = length(vNrm) > 1e-6 ? normalize(vNrm) : vec3(0.0, 1.0, 0.0);
  vec3 V = normalize(cameraPosition - vPos);
  // deeper in the coat (toward the root) less light gets in
  float occ = mix(uRootOcc, 1.0, pow(t, 0.75));
  vec3 col = max(vCol, vec3(0.0)) * mix(0.8, 1.06, t);
  float shadow = uShadowOn > 0.5 ? mix(0.18, 1.0, shadowAt(vPos)) : 1.0;
  vec3 c = hairLight(uKeyDir, uKeyCol * shadow, T, N, V, col);
  c += hairLight(uFillDir, uFillCol, T, N, V, col);
  c += hairLight(uBackDir, uBackCol, T, N, V, col);
  // sky and ground bounce
  c += col * mix(uGround, uSky, N.y * 0.5 + 0.5) * INV_PI * 0.85;
  // light passing through the tips when lit from behind
  float back = pow(max(0.0, dot(-V, uKeyDir)), 3.0) * t * t;
  c += col * uKeyCol * back * 0.25 * shadow;
  gl_FragColor = vec4(clamp(c * occ, 0.0, 64.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

export interface StrandUniforms {
  uGravity: { value: number }
  uCurl: { value: number }
  uLift: { value: number }
  uCover: { value: Texture | null }
  uCoverOn: { value: number }
  uCoverCentre: { value: Vector3 }
  uMinPx: { value: number }
  uPixel: { value: number }
  uKeyDir: { value: Vector3 }
  uKeyCol: { value: Color }
  uFillDir: { value: Vector3 }
  uFillCol: { value: Color }
  uBackDir: { value: Vector3 }
  uBackCol: { value: Color }
  uSky: { value: Color }
  uGround: { value: Color }
  uRootOcc: { value: number }
  uSheen: { value: number }
  uShadowMap: { value: DepthTexture | null }
  uShadowMatrix: { value: Matrix4 }
  uShadowOn: { value: number }
  uShadowTexel: { value: Vector2 }
}

export interface StrandLights {
  key: { dir: Vector3; color: Color }
  fill: { dir: Vector3; color: Color }
  back: { dir: Vector3; color: Color }
  sky: Color
  ground: Color
}

export function makeStrandMaterial(lights: StrandLights): { material: ShaderMaterial; uniforms: StrandUniforms } {
  const uniforms: StrandUniforms = {
    uGravity: { value: 0.45 },
    uCurl: { value: 1 },
    uLift: { value: 1 },
    uCover: { value: null },
    uCoverOn: { value: 0 },
    uCoverCentre: { value: new Vector3() },
    uMinPx: { value: 0.35 },
    uPixel: { value: 0.001 },
    uKeyDir: { value: lights.key.dir.clone().normalize() },
    uKeyCol: { value: lights.key.color.clone() },
    uFillDir: { value: lights.fill.dir.clone().normalize() },
    uFillCol: { value: lights.fill.color.clone() },
    uBackDir: { value: lights.back.dir.clone().normalize() },
    uBackCol: { value: lights.back.color.clone() },
    uSky: { value: lights.sky.clone() },
    uGround: { value: lights.ground.clone() },
    uRootOcc: { value: 0.22 },
    uSheen: { value: 1 },
    uShadowMap: { value: null },
    uShadowMatrix: { value: new Matrix4() },
    uShadowOn: { value: 0 },
    uShadowTexel: { value: new Vector2(1 / 2048, 1 / 2048) },
  }
  const material = new ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, { value: unknown }>,
    vertexShader,
    fragmentShader: strandFragmentShader,
  })
  return { material, uniforms }
}
