import {
  Color,
  DataTexture,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  NearestFilter,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
} from 'three'
import { FORK_AT, LENS_UNDER, SPINE_STEPS, type LockShape } from '../model/hairLocks'
import { LENS_EDGE } from './lockGeometry'
import { FRAME_TEXELS, lockCover, lockFrames, type LockStrandSet } from './lockStrands'
import { ribbonTemplate, strandFragmentShader, type StrandUniforms } from './strandMaterial'

/**
 * The hair's own Realistic strands: each strand's path is read from its lock's solved spine and frames (a float texture,
 * `lockFrames`), so moving, combing or re-styling the locks only re-sends that texture. A strand runs from its place in
 * the lock's root strip along the spine, lying in a shallow pile on the lock's surface (most on top, some underneath),
 * across the lock as wide as the lock is there: so the strands of a pointed lock converge into its tip, a blunt lock's
 * stay parallel and a fork's part into its prongs. The lock's own tube is drawn dark under them, so no lock is see-through.
 */

/** Flags per strand (with its lock index): a forked tip, a stuffed spike (round section). */
export const LOCK_FORK = 1
export const LOCK_STUFFED = 2

const vertexShader = /* glsl */ `
attribute float aT;
attribute float aSide;
attribute vec2 iLock;
attribute vec4 iPlace;
attribute vec3 iColor;

uniform sampler2D uFrames;
uniform float uStrandWidth;
uniform float uMess;
uniform float uMinPx;
uniform float uPixel;

centroid varying vec3 vPos;
centroid varying vec3 vTan;
centroid varying vec3 vNrm;
centroid varying vec3 vCol;
centroid varying float vT;

const int STEPS = ${SPINE_STEPS};
const int TEXELS = ${FRAME_TEXELS};
const float FORK_AT = ${FORK_AT.toFixed(4)};
const float UNDER = ${LENS_UNDER.toFixed(4)};
const float EDGE = ${LENS_EDGE.toFixed(4)};
const float TAU = 6.2831853;
const float CLUMPS = 4.0;

vec4 frameAt(int i, int k) {
  return texelFetch(uFrames, ivec2(clamp(i, 0, STEPS) * TEXELS + k, int(iLock.x + 0.5)), 0);
}
// spine point, the ends extrapolated as the lock's tube does
vec3 spineAt(int i) {
  if (i < 0) return 2.0 * frameAt(0, 0).xyz - frameAt(1, 0).xyz;
  if (i > STEPS) return 2.0 * frameAt(STEPS, 0).xyz - frameAt(STEPS - 1, 0).xyz;
  return frameAt(i, 0).xyz;
}

uniform vec3 uKeyDir;
// the lock's own up (off its spine) at the last point strandPoint gave
vec3 gUp;

// The strand's point at share a of its own length, the lock surface's outward normal there, and how near the lock's
// (or its prong's) edge it lies (0 in the middle, 1 at the edge).
vec3 strandPoint(float a, out vec3 nrm, out float edge) {
  float u = iPlace.x;
  float v = iPlace.y;
  float t = a * iPlace.z;
  float x = t * float(STEPS);
  int i = int(min(floor(x), float(STEPS - 1)));
  float f = x - float(i);
  vec3 p0 = spineAt(i - 1);
  vec3 p1 = spineAt(i);
  vec3 p2 = spineAt(i + 1);
  vec3 p3 = spineAt(i + 2);
  vec3 c = 0.5 * (2.0 * p1 + (p2 - p0) * f + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f * f + (3.0 * p1 - p0 - 3.0 * p2 + p3) * f * f * f);
  float width = mix(frameAt(i, 0).w, frameAt(i + 1, 0).w, f);
  vec4 s0 = frameAt(i, 1);
  vec4 s1 = frameAt(i + 1, 1);
  float thick = mix(s0.w, s1.w, f);
  vec3 side = normalize(mix(s0.xyz, s1.xyz, f));
  vec3 up = mix(frameAt(i, 2).xyz, frameAt(i + 1, 2).xyz, f);
  up = normalize(up - side * dot(up, side));
  gUp = up;

  bool fork = mod(iLock.y, 2.0) > 0.5;
  bool stuffed = iLock.y > 1.5;
  // across the lock; past a fork's split each half of the strands follows its own prong
  // toward the tip the strands gather into a few clumps (more with messiness), so a lock reads as a lock of long fur
  // with partings and points of its own rather than as a smooth ribbon; the edges stay where the lock's edges are
  float ck = min(floor((u + 1.0) * 0.5 * CLUMPS), CLUMPS - 1.0);
  float uc = -1.0 + (2.0 * ck + 1.0) / CLUMPS;
  float uu = mix(u, uc, (0.42 + 0.3 * uMess) * smoothstep(0.08, 0.8, t) * (1.0 - 0.5 * abs(uc)));
  float halfW = 0.5 * width;
  float centre = 0.0;
  if (fork && t > FORK_AT) {
    float k = (t - FORK_AT) / (1.0 - FORK_AT);
    float sgn = u < 0.0 ? -1.0 : 1.0;
    float taper = pow(1.0 - k, 0.7);
    uu = 2.0 * u - sgn;
    halfW = 0.25 * width * taper;
    centre = sgn * 0.25 * width * (1.0 + 0.8 * k);
    thick = min(0.5 * width * taper, thick * taper);
  }
  uu *= 0.94;
  edge = 0.94 * abs(u);
  // the lock's section: a lens (rounder on top, flatter underneath) or a stuffed spike's ellipse
  float e = stuffed ? 1.0 : EDGE;
  float under = stuffed ? 0.5 : UNDER;
  float sn = sqrt(max(1.0 - uu * uu, 1e-4));
  bool top = v >= 0.25;
  float H = thick * (top ? 1.0 - under : under);
  float hgt = H * pow(sn, e) * (top ? 1.0 : -1.0);
  nrm = side * (H * e * pow(sn, e - 1.0) * uu) + up * (max(halfW, 0.05) * sn * (top ? 1.0 : -1.0));
  nrm = length(nrm) > 1e-5 ? normalize(nrm) : up;
  // a shallow pile over the surface: the outer strands lie further out (and are lighter)
  float depth = top ? (v - 0.25) / 0.75 : v / 0.25;
  // (each strand at a depth of its own, so the top of a lock is a loose pile rather than a smooth shell)
  float pile = (0.2 + depth * min(2.8, 0.4 * thick + 0.6)) * (0.55 + 0.9 * fract(iPlace.w * 17.1));
  vec3 p = c + side * (centre + uu * halfW) + up * hgt + nrm * pile;
  // a slight wave, and with messiness a few strays toward the tip
  float rnd = iPlace.w;
  float ph = rnd * TAU * 7.0;
  float amp = (0.25 + 0.9 * uMess) * (0.5 + rnd);
  p += side * (amp * a * sin(TAU * (0.8 + rnd) * a + ph));
  // and fuzz: each strand wanders a little on its own, so a lock reads as fur rather than a sculpted ribbon
  float fz = (0.6 + 0.5 * uMess) * a;
  p += side * (fz * sin(TAU * (2.6 + rnd) * a + ph * 1.7)) + nrm * (0.6 * fz * sin(TAU * (2.1 + 0.7 * rnd) * a + ph * 2.9));
  float stray = smoothstep(0.86, 1.0, fract(rnd * 13.7)) * (0.5 + uMess);
  p += (nrm * 0.7 + side * (u < 0.0 ? -0.7 : 0.7)) * (stray * 4.0 * a);
  // a fuzzy outline: the strands at a lock's edges straggle out past it, as long fur does
  float straggle = smoothstep(0.5, 1.0, abs(u)) * fract(rnd * 31.3);
  p += side * ((u < 0.0 ? -1.0 : 1.0) * straggle * (1.0 + 4.0 * a)) + nrm * (straggle * 1.5 * a * sin(ph));
  return p;
}

void main() {
  vec3 nrm;
  float edge;
  float a = aT;
  float a2 = min(aT + 0.04, 1.0);
  float a1 = a2 - 0.04;
  vec3 p = strandPoint(a, nrm, edge);
  vec3 upA = dot(nrm, gUp) < 0.0 ? -gUp : gUp;
  vec3 n2;
  float e2;
  vec3 q1 = strandPoint(a1, n2, e2);
  vec3 q2 = strandPoint(a2, n2, e2);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vec3 dp = q2 - q1;
  vec3 T = length(dp) > 1e-6 ? normalize(mat3(modelMatrix) * dp) : normalize(mat3(modelMatrix) * nrm);
  vec3 V = cameraPosition - world.xyz;
  float dist = length(V);
  V /= dist;
  vec3 side = cross(T, V);
  float sl = length(side);
  vec3 N = normalize(mat3(modelMatrix) * nrm);
  side = sl > 1e-4 ? side / sl : normalize(cross(N, V) + vec3(1e-4));
  float w = uStrandWidth * (0.6 + 0.8 * fract(iPlace.w * 7.31)) * mix(1.0, 0.15, pow(aT, 1.6));
  w = max(w, uMinPx * dist * uPixel);
  world.xyz += side * (aSide * 0.5 * w);

  vPos = world.xyz;
  // each strand shaded a little off its neighbours' line and facing, so the highlight and the shading break up into
  // fur rather than running in long smooth streaks over a sculpted shape
  vec3 bn = cross(T, N);
  bn = length(bn) > 1e-5 ? normalize(bn) : side;
  float r1 = fract(iPlace.w * 91.7) - 0.5;
  float r2 = fract(iPlace.w * 53.3) - 0.5;
  vTan = normalize(T + bn * (0.5 * r1) + N * (0.4 * r2));
  // and shaded as a loose volume of fur rather than by the lock's own section: half the lens's turn is taken off the
  // normal, so a lock is not lit like a sculpted shape (bright along its crown, dark down its sides)
  vec3 Ns = normalize(mat3(modelMatrix) * normalize(nrm + upA));
  vNrm = normalize(Ns + bn * (0.7 * r2) + T * (0.3 * r1));
  // the edges of a lock darker, so neighbouring locks part even in the head's own colour; each clump a shade of its own
  float ck = min(floor((iPlace.x + 1.0) * 0.5 * CLUMPS), CLUMPS - 1.0);
  float clumpShade = 0.88 + 0.22 * fract(sin(ck * 12.9898 + iLock.x * 78.233) * 43758.5453);
  vCol = iColor * clumpShade * (1.0 - 0.14 * smoothstep(0.4, 0.94, edge));
  // a dark lock shows its strands as dark fur does: each strand catches a little grey light of its own, the tips most
  // (a lift that fades out by mid tones, so a light or bright lock is unchanged)
  float lum = dot(iColor, vec3(0.2126, 0.7152, 0.0722));
  float dark = 1.0 - smoothstep(0.03, 0.25, lum);
  float r3 = fract(iPlace.w * 37.9);
  vCol += vec3(dark * (0.008 + 0.07 * r3 * r3 * r3) * (0.3 + 1.4 * aT * aT));
  // and the light each strand catches as a fine glint along it, strand by strand at its own angle (not one broad sheen
  // over the lock, which reads as lacquer)
  float tl = dot(normalize(uKeyDir + V), vTan);
  vCol += vec3(dark * 0.08 * (0.3 + aT) * pow(sqrt(max(0.0, 1.0 - tl * tl)), 60.0));
  // deep at the root, where the lock is sewn in, a little darker (less than the head's coat)
  vT = mix(0.6, 1.0, aT);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export interface LockStrandUniforms extends StrandUniforms {
  uFrames: { value: DataTexture | null }
  uStrandWidth: { value: number }
  uMess: { value: number }
}

/** The locks' sheen against the head coat's: a lock is long fur, not a glossy ribbon. */
export const LOCK_SHEEN = 0.2

/** The hair strands' material. It shares the head strands' uniform objects (lights, shadow, pixel size), so whatever
 * the progressive render sets for the head's strands holds for the hair's as well. */
export function makeLockStrandMaterial(shared: StrandUniforms): { material: ShaderMaterial; uniforms: LockStrandUniforms } {
  const uniforms: LockStrandUniforms = {
    ...shared,
    // fur fabric, not lacquer: far less sheen on the locks than on the head's coat (follows the head's setting)
    uSheen: {
      get value() {
        return shared.uSheen.value * LOCK_SHEEN
      },
    },
    uFrames: { value: null },
    uStrandWidth: { value: 0.55 },
    uMess: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, { value: unknown }>,
    vertexShader,
    fragmentShader: strandFragmentShader,
  })
  return { material, uniforms }
}

/** The locks' spines and frames as a float texture (one row per lock shape); the old texture is filled in place when the
 * number of shapes is the same, else a new one is made (the caller disposes the old). */
export function framesTexture(old: DataTexture | null, shapes: readonly LockShape[]): DataTexture {
  const f = lockFrames(shapes)
  if (old && old.image.width === f.width && old.image.height === f.height) {
    ;(old.image.data as Float32Array).set(f.data)
    old.needsUpdate = true
    return old
  }
  const tex = new DataTexture(f.data, f.width, f.height, RGBAFormat, FloatType)
  tex.minFilter = NearestFilter
  tex.magFilter = NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

/** The hair's strands as ribbon geometries of at most `chunk` strands each (the strands are in random order, so every
 * chunk is an even sample of the hair). `colors` are the shapes' colours (hex). */
export function buildLockStrandChunks(set: LockStrandSet, shapes: readonly LockShape[], colors: readonly string[], chunk: number): InstancedBufferGeometry[] {
  const lin = colors.map((hex) => new Color(hex))
  const flags = shapes.map((s) => (s.lock.tip === 'fork' ? LOCK_FORK : 0) + (s.lock.build === 'stuffed' ? LOCK_STUFFED : 0))
  const lock = new Float32Array(set.count * 2)
  const color = new Float32Array(set.count * 3)
  for (let i = 0; i < set.count; i++) {
    const li = set.lock[i]
    lock[i * 2] = li
    lock[i * 2 + 1] = flags[li]
    const c = lin[li]
    const k = set.shade[i]
    color[i * 3] = c.r * k
    color[i * 3 + 1] = c.g * k
    color[i * 3 + 2] = c.b * k
  }
  const tpl = ribbonTemplate()
  const out: InstancedBufferGeometry[] = []
  for (let a = 0; a < set.count; a += chunk) {
    const b = Math.min(set.count, a + chunk)
    const g = new InstancedBufferGeometry()
    g.setIndex(tpl.index)
    g.setAttribute('aT', tpl.aT)
    g.setAttribute('aSide', tpl.aSide)
    g.setAttribute('position', tpl.position)
    g.setAttribute('iLock', new InstancedBufferAttribute(lock.subarray(a * 2, b * 2), 2))
    g.setAttribute('iPlace', new InstancedBufferAttribute(set.place.subarray(a * 4, b * 4), 4))
    g.setAttribute('iColor', new InstancedBufferAttribute(color.subarray(a * 3, b * 3), 3))
    g.instanceCount = b - a
    out.push(g)
  }
  return out
}

/** The cover map (`lockCover`) as a texture for the head's strands, its data replaced in place when there is one. */
export function coverTexture(old: DataTexture | null, shapes: readonly LockShape[]): { texture: DataTexture; centre: [number, number, number] } {
  const c = lockCover(shapes)
  if (old && old.image.width === c.width && old.image.height === c.height) {
    ;(old.image.data as Uint8Array).set(c.data)
    old.needsUpdate = true
    return { texture: old, centre: c.centre }
  }
  const t = new DataTexture(c.data, c.width, c.height, RGBAFormat, UnsignedByteType)
  t.wrapS = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearFilter
  t.needsUpdate = true
  return { texture: t, centre: c.centre }
}
