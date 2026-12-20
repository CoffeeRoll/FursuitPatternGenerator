import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  Box3,
  Color,
  type DataTexture,
  DoubleSide,
  DepthTexture,
  Group,
  HalfFloatType,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  Sphere,
  ShaderMaterial,
  type Texture,
  UnsignedIntType,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { Vec3 } from '../geometry/vec'
import type { MeshArrays } from '../render/headGeometry'
import type { ImageLike, StrandSet, StrandSource } from '../render/strands'
import { generateStrandsAsync } from '../render/runStrands'
import { buildStrandChunks, makeStrandMaterial, type StrandLights } from '../render/strandMaterial'
import type { LockShape } from '../model/hairLocks'
import { LOCK_STRAND_BUDGET, placeLockStrands } from '../render/lockStrands'
import { buildLockStrandChunks, coverTexture, framesTexture, makeLockStrandMaterial, type LockStrandUniforms } from '../render/lockStrandMaterial'
import { useStore, type RealisticQuality, type RenderStatus } from '../state/store'
import { PILE_MAX } from '../model/design'

/**
 * Strand counts and refining passes. The render is a preview of the finished fur, not a
 * photograph: these are enough to judge colour, length and nap. The first pass (multisampled)
 * does most of the work; a few more smooth the finest strands.
 */
export const QUALITY: Record<RealisticQuality, { strands: number; samples: number; label: string }> = {
  draft: { strands: 75_000, samples: 4, label: 'Draft' },
  standard: { strands: 150_000, samples: 4, label: 'Standard' },
  high: { strands: 300_000, samples: 8, label: 'High' },
}
/** Strands drawn while the camera moves or the design is being edited. */
const PREVIEW_STRANDS = 40_000
/** Chunks of the hair's own strands drawn in the preview. */
const HAIR_PREVIEW_CHUNKS = 1
/** Strands per draw call: a frame draws as many chunks as its time budget allows. */
const CHUNK = 10_000
/** Milliseconds the view must rest before refining starts. */
const SETTLE_MS = 220
/** Milliseconds after the last edit before refining starts again. */
const EDIT_PAUSE_MS = 450
/** Frame interval to aim for while refining (ms): the page keeps painting smoothly around it. */
const FRAME_TARGET_MS = 30
/** A fast GPU may do up to this many passes in one frame. */
const MAX_PASSES_PER_FRAME = 8
/**
 * Camera changes smaller than these count as holding still: after a drag the orbit damping keeps
 * nudging the camera by ever smaller amounts (one step per redraw), which would otherwise hold
 * off refining for a minute. Compared frame to frame. Rotation in matrix units (about radians),
 * translation in mm: both a small fraction of a pixel.
 */
const STILL_ROTATION = 5e-5
const STILL_TRANSLATION = 0.03

/** The camera has not moved enough to show (see STILL_ROTATION). */
function sameView(a: Matrix4, b: Matrix4): boolean {
  const x = a.elements
  const y = b.elements
  for (let i = 0; i < 16; i++) {
    const tol = i >= 12 && i < 15 ? STILL_TRANSLATION : i % 4 === 3 ? 1e-9 : STILL_ROTATION
    if (Math.abs(x[i] - y[i]) > tol) return false
  }
  return true
}

/** Size of the texture snapshot the strands take their colour and pile from. */
const SNAPSHOT = 1024

/** Same lights as the viewport's three.js lights, for the strand shader. */
export const STRAND_LIGHTS: StrandLights = {
  key: { dir: new Vector3(400, 600, 500), color: new Color('#ffffff').multiplyScalar(2.2) },
  fill: { dir: new Vector3(-500, 200, -300), color: new Color('#ffffff').multiplyScalar(0.8) },
  back: { dir: new Vector3(0, -300, 500), color: new Color('#ffffff').multiplyScalar(0.35) },
  sky: new Color('#ffffff').multiplyScalar(1.4),
  ground: new Color('#9aa0ad').multiplyScalar(1.4),
}

export interface FurSurface {
  mesh: MeshArrays
  flow: Vec3
  /** The head uses the painted textures; ears have one colour and pile each. */
  textured?: boolean
  color?: string
  pile?: number
  /** Fur that stands up (0..1), like a hair tuft. */
  lift?: number
}

/**
 * A copy of a canvas texture for the strand worker, scaled down to at most SNAPSHOT pixels a
 * side: strands only look up their root's colour and pile, and a smaller copy is much quicker
 * to read back and hand over.
 */
function imageOf(tex: Texture): ImageLike | null {
  const img = tex.image as HTMLCanvasElement | undefined
  if (!img || !('getContext' in img) || !img.width || !img.height) return null
  const k = Math.min(1, SNAPSHOT / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * k))
  const h = Math.max(1, Math.round(img.height * k))
  const small = new OffscreenCanvas(w, h)
  const ctx = small.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h)
  return { width: d.width, height: d.height, data: d.data }
}

const hexToRgb = (hex: string): [number, number, number] => {
  const c = new Color(hex)
  c.convertLinearToSRGB()
  return [c.r, c.g, c.b]
}

/**
 * Hair strands over the head and ears, averaged over many slightly jittered
 * frames once the view settles (a progressive render). Moving the camera shows
 * a lighter, single-frame preview.
 */
/** Hair built from locks, for its own strands: the solved lock shapes (sewing order), each shape's colour (hex), the
 * hair's messiness and seed. */
export interface HairStrands {
  shapes: readonly LockShape[]
  colors: readonly string[]
  messiness: number
  seed: number
}

/** Width of the hair's strands per quality (mm): fewer strands are a little wider, so a lock looks as full. */
const HAIR_STRAND_WIDTH: Record<RealisticQuality, number> = { draft: 0.7, standard: 0.55, high: 0.45 }

export function RealisticFur({
  surfaces,
  texture,
  furMask,
  version,
  quality,
  hair = null,
}: {
  surfaces: FurSurface[]
  texture: Texture
  furMask: Texture
  /** Changes whenever the painted textures were redrawn. */
  version: number
  quality: RealisticQuality
  /** Hair built from locks: its own strands, placed in the locks and following them (never regrows the head's). */
  hair?: HairStrands | null
}) {
  const setRender = useStore((s) => s.setRender)
  const q = QUALITY[quality]
  // One request per change of the head, textures or quality; the strands are out of date
  // (preview only) until a set grown for the current request arrives.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const request = useMemo(() => ({}), [surfaces, texture, furMask, version, q.strands, q.samples])
  const [grown, setGrown] = useState<{ set: StrandSet; request: object } | null>(null)
  const set = grown?.set ?? null
  const stale = grown?.request !== request

  // Build the strands in the background whenever the head, textures or quality change,
  // once the edits pause.
  useEffect(() => {
    let cancelled = false
    const h = window.setTimeout(() => {
      const color = imageOf(texture)
      const mask = imageOf(furMask)
      if (!color || !mask) return
      const sources: StrandSource[] = surfaces.map((s) =>
        s.textured
          ? { mesh: s.mesh, flow: s.flow, colorImage: color, maskImage: mask, maskScale: PILE_MAX }
          : { mesh: s.mesh, flow: s.flow, color: hexToRgb(s.color ?? '#888888'), pile: s.pile ?? 0, lift: s.lift },
      )
      generateStrandsAsync(sources, { maxStrands: q.strands, density: 12, seed: 7 }, [color.data.buffer, mask.data.buffer])
        .then((r) => {
          if (!cancelled && r) setGrown({ set: r, request })
        })
        .catch((e) => console.error('Strand build failed', e))
    }, 300)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [request, surfaces, texture, furMask, q.strands])
  useEffect(() => {
    if (!set) setRender({ phase: 'building', samples: 0, target: q.samples })
  }, [set, q.samples, setRender])

  useEffect(() => () => setRender({ phase: 'idle', samples: 0, strands: 0 }), [setRender])

  const strand = useMemo(() => makeStrandMaterial(STRAND_LIGHTS), [])
  useEffect(() => () => strand.material.dispose(), [strand])
  const group = useMemo(() => {
    if (!set || !set.count) return null
    const g = new Group()
    for (const geom of buildStrandChunks(set, CHUNK)) {
      const m = new Mesh(geom, strand.material)
      m.frustumCulled = false
      // Kept out of the contact shadow and anything else that renders the scene's default layer.
      m.layers.set(STRAND_LAYER)
      m.visible = false
      g.add(m)
    }
    g.userData.strands = set.count
    return g
  }, [set, strand])
  useEffect(() => () => group?.children.forEach((m) => (m as Mesh).geometry.dispose()), [group])
  // The hair's own strands: placed once per set of locks (which locks, their sizes, tips, layers and colours); an edit
  // that only moves or bends locks re-sends their frames below and keeps the strands.
  const lockMat = useMemo(() => makeLockStrandMaterial(strand.uniforms), [strand])
  useEffect(
    () => () => {
      lockMat.material.dispose()
      lockMat.uniforms.uFrames.value?.dispose()
    },
    [lockMat],
  )
  const hairBudget = LOCK_STRAND_BUDGET[quality]
  const hairKey = hair
    ? JSON.stringify([
        hairBudget,
        hair.seed,
        hair.shapes.map((s, i) => [s.id, s.mirrored, s.lock.rootWidth, Math.round(s.pose.length), s.lock.tip, s.lock.build, s.layer, hair.colors[i]]),
      ])
    : ''
  const hairGroup = useMemo(
    () => {
      if (!hair || !hair.shapes.length) return null
      const set = placeLockStrands(hair.shapes, hairBudget, hair.seed)
      const g = new Group()
      for (const geom of buildLockStrandChunks(set, hair.shapes, hair.colors, CHUNK)) {
        const m = new Mesh(geom, lockMat.material)
        m.frustumCulled = false
        m.layers.set(STRAND_LAYER)
        m.visible = false
        g.add(m)
      }
      g.userData.strands = set.count
      return g
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hairKey, lockMat],
  )
  useEffect(() => () => hairGroup?.children.forEach((m) => (m as Mesh).geometry.dispose()), [hairGroup])
  const hairShapes = hair?.shapes ?? null
  const hairMess = hair?.messiness ?? 0
  useLayoutEffect(() => {
    if (hairShapes && hairShapes.length) setHairUniforms(lockMat.uniforms, hairShapes, HAIR_STRAND_WIDTH[quality], hairMess)
    else clearHairCover(lockMat.uniforms)
  }, [hairShapes, hairMess, quality, lockMat])
  useEffect(() => {
    if (group) setRender({ strands: (group.userData.strands as number) + ((hairGroup?.userData.strands as number) ?? 0) })
  }, [group, hairGroup, setRender])

  return (
    <>
      {group && <primitive object={group} />}
      {hairGroup && <primitive object={hairGroup} />}
      {group && (
        <Accumulator strands={group} hair={hairGroup} hairShapes={hairShapes} uniforms={strand.uniforms} samples={q.samples} stale={stale} />
      )}
    </>
  )
}

/** Sends the locks' frames (in place when their number is the same) and the hair's strand width and messiness. */
function setHairUniforms(u: LockStrandUniforms, shapes: readonly LockShape[], width: number, messiness: number) {
  const old = u.uFrames.value
  const tex = framesTexture(old, shapes)
  if (tex !== old) {
    old?.dispose()
    u.uFrames.value = tex
  }
  u.uStrandWidth.value = width
  u.uMess.value = messiness
  // the head's strands lie down under the locks (the uniforms are the head material's own objects)
  const cover = coverTexture(u.uCover.value as DataTexture | null, shapes)
  if (cover.texture !== u.uCover.value) {
    u.uCover.value?.dispose()
    u.uCover.value = cover.texture
  }
  u.uCoverCentre.value.set(...cover.centre)
  u.uCoverOn.value = 1
}

/** No hair locks: the head's strands stand as grown. */
function clearHairCover(u: LockStrandUniforms) {
  u.uCoverOn.value = 0
}

function halton(i: number, b: number): number {
  let f = 1
  let r = 0
  while (i > 0) {
    f /= b
    r += f * (i % b)
    i = Math.floor(i / b)
  }
  return r
}

const quadVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/** Running average: out = prev + (cur - prev) * weight. */
const blendFrag = /* glsl */ `
uniform sampler2D tPrev;
uniform sampler2D tCur;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec4 prev = texture2D(tPrev, vUv);
  vec4 cur = texture2D(tCur, vUv);
  // A NaN or infinite pixel would stay in the average until the view changes:
  // leave this pass out there instead (and never carry the old picture into a new one).
  bool ok = all(lessThan(abs(cur), vec4(1e4)));
  if (uWeight >= 1.0) gl_FragColor = ok ? cur : vec4(0.0);
  else gl_FragColor = ok ? mix(prev, cur, uWeight) : prev;
}
`

/** Tone-maps the averaged (premultiplied) image and lays it over the background. */
const displayFrag = /* glsl */ `
uniform sampler2D tAcc;
uniform vec3 uBackground;
varying vec2 vUv;
void main() {
  vec4 s = texture2D(tAcc, vUv);
  vec3 c = s.a > 1e-4 ? s.rgb / s.a : vec3(0.0);
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  gl_FragColor = vec4(mix(uBackground, c, clamp(s.a, 0.0, 1.0)), 1.0);
  #include <colorspace_fragment>
}
`

/** three.js layer of the strand meshes: drawn by the viewport camera, skipped by the contact shadow. */
export const STRAND_LAYER = 1

/**
 * Progressive render: each pass draws every strand with a slightly jittered camera into a
 * multisampled frame, and the passes are averaged. A pass is spread over as many frames as it
 * takes to stay within FRAME_TARGET_MS a frame (a few chunks of strands each), so the page and
 * its controls keep painting smoothly while the fur refines; a fast GPU does several passes in
 * one frame instead. While the camera moves, the
 * design is being edited or new strands are on their way, a light preview is drawn instead.
 */
function Accumulator({
  strands,
  hair,
  hairShapes,
  uniforms,
  samples,
  stale,
}: {
  strands: Group
  /** The hair's own strands (hair built from locks), drawn after the head's in each pass. */
  hair: Group | null
  /** The locks they follow: a new set moves the hair strands (and its shadow), so the average starts again. */
  hairShapes: readonly LockShape[] | null
  uniforms: ReturnType<typeof makeStrandMaterial>['uniforms']
  samples: number
  /** The strands are out of date and new ones are being grown: preview only. */
  stale: boolean
}) {
  const setRender = useStore((s) => s.setRender)
  const { gl, invalidate } = useThree()
  const tools = useMemo(() => {
    const make = (msaa: number) =>
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, samples: msaa, depthBuffer: msaa > 0 })
    const quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const blend = new ShaderMaterial({
      uniforms: { tPrev: { value: null }, tCur: { value: null }, uWeight: { value: 1 } },
      vertexShader: quadVert,
      fragmentShader: blendFrag,
      depthTest: false,
      depthWrite: false,
    })
    const display = new ShaderMaterial({
      uniforms: { tAcc: { value: null }, uBackground: { value: new Color() } },
      vertexShader: quadVert,
      fragmentShader: displayFrag,
      depthTest: false,
      depthWrite: false,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), blend)
    const quadScene = new Scene()
    quadScene.add(quad)
    const shadowTarget = new WebGLRenderTarget(2048, 2048, { depthBuffer: true })
    shadowTarget.depthTexture = new DepthTexture(2048, 2048, UnsignedIntType)
    const shadowCam = new OrthographicCamera(-340, 340, 340, -340, 1, 2400)
    return {
      frame: make(4),
      acc: [make(0), make(0)],
      quad,
      quadScene,
      quadCam,
      blend,
      display,
      shadowTarget,
      shadowCam,
      shadowMat: new MeshBasicMaterial({ side: DoubleSide }),
    }
  }, [])
  useEffect(
    () => () => {
      tools.frame.dispose()
      tools.acc.forEach((t) => t.dispose())
      tools.blend.dispose()
      tools.display.dispose()
      tools.quad.geometry.dispose()
      tools.shadowTarget.dispose()
      tools.shadowMat.dispose()
    },
    [tools],
  )

  // three.js tells the GPU it may discard a multisampled frame's colour once it has been
  // resolved; a pass drawn over several frames needs it kept, so skip that hint meanwhile.
  const keepFrame = useRef(false)
  useEffect(() => {
    const ctx = gl.getContext() as WebGL2RenderingContext
    if (typeof ctx.invalidateFramebuffer !== 'function') return
    const original = ctx.invalidateFramebuffer
    ctx.invalidateFramebuffer = function (target: GLenum, attachments: Iterable<GLenum>) {
      if (keepFrame.current) return
      original.call(this, target, attachments)
    }
    return () => {
      ctx.invalidateFramebuffer = original
    }
  }, [gl])

  // Design edits pause the refining until they settle.
  const lastEdit = useRef(0)
  useEffect(
    () =>
      useStore.subscribe((now, prev) => {
        if (now.design !== prev.design) lastEdit.current = performance.now()
      }),
    [],
  )

  const st = useRef({
    /** Passes averaged so far. */
    n: 0,
    /** Chunks of the current pass drawn so far. */
    c: 0,
    /** Strands to draw a frame (adapts to the frame rate). */
    budget: 30_000,
    lastWorkAt: 0,
    view: new Matrix4(),
    proj: new Matrix4(),
    w: 0,
    h: 0,
    changedAt: 0,
    shadowFor: null as Group | null,
    shadowHair: null as readonly LockShape[] | null,
    statusAt: 0,
    wake: 0,
  })
  // new strands or settings: start again
  useEffect(() => {
    st.current.n = 0
    st.current.c = 0
    invalidate()
  }, [strands, hair, hairShapes, samples, stale, invalidate])
  useEffect(() => () => window.clearTimeout(st.current.wake), [])

  useFrame(({ scene, camera }) => {
    const s = st.current
    const size = gl.getDrawingBufferSize(new Vector2())
    const w = size.x
    const h = size.y
    const now = performance.now()
    camera.layers.enable(STRAND_LAYER)
    if (w !== s.w || h !== s.h || !sameView(s.view, camera.matrixWorld) || !s.proj.equals(camera.projectionMatrix)) {
      s.w = w
      s.h = h
      s.view.copy(camera.matrixWorld)
      s.proj.copy(camera.projectionMatrix)
      s.n = 0
      s.c = 0
      s.changedAt = now
      for (const t of [tools.frame, ...tools.acc]) t.setSize(w, h)
    } else {
      // Compare frame to frame, so the last of the damping cannot add up to a restart.
      s.view.copy(camera.matrixWorld)
    }
    const hairChunks = (hair?.children ?? []) as Mesh[]
    const chunks = hairChunks.length ? [...(strands.children as Mesh[]), ...hairChunks] : (strands.children as Mesh[])
    const show = (from: number, to: number) => chunks.forEach((m, i) => (m.visible = i >= from && i < to))
    uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * h)
    const status = (phase: RenderStatus['phase'], force = false) => {
      if (force || now - s.statusAt > 200) {
        setRender({ phase, samples: s.n, target: samples })
        s.statusAt = now
      }
    }
    const wakeAt = (t: number) => {
      window.clearTimeout(s.wake)
      s.wake = window.setTimeout(() => invalidate(), Math.max(0, t - performance.now()) + 5)
    }

    // key-light shadow of the head, ears and muzzle, redrawn for new strands
    if (s.shadowFor !== strands || s.shadowHair !== hairShapes) {
      renderShadow(gl, scene, tools.shadowTarget, tools.shadowCam, tools.shadowMat, uniforms)
      s.shadowFor = strands
      s.shadowHair = hairShapes
    }

    const moving = now - s.changedAt < SETTLE_MS
    const editing = now - lastEdit.current < EDIT_PAUSE_MS
    if (moving || editing || stale) {
      // A light preview straight to the screen; refining starts again once things settle.
      show(0, Math.ceil(PREVIEW_STRANDS / CHUNK))
      // the hair's strands follow every step of a hair edit: show a light share of them too
      hairChunks.forEach((m, i) => (m.visible = i < HAIR_PREVIEW_CHUNKS))
      uniforms.uMinPx.value = 1
      gl.setRenderTarget(null)
      gl.render(scene, camera)
      show(0, 0)
      s.n = 0
      s.c = 0
      s.lastWorkAt = 0
      status(editing ? 'editing' : stale ? 'building' : 'moving', true)
      // look again once the edit or move is over (new strands wake us themselves)
      if (editing || moving) wakeAt(Math.max(s.changedAt + SETTLE_MS, lastEdit.current + EDIT_PAUSE_MS))
      return
    }
    if (s.n >= samples) return // done: the average stays on screen

    // Adapt the work per frame to the frame rate: a slow GPU spreads a pass over several
    // frames, a fast one does several passes in one.
    if (s.lastWorkAt) {
      const dt = now - s.lastWorkAt
      if (dt > FRAME_TARGET_MS * 1.5) s.budget = Math.max(CHUNK, s.budget * 0.7)
      else if (dt < FRAME_TARGET_MS * 0.8) s.budget = Math.min(chunks.length * CHUNK * MAX_PASSES_PER_FRAME, s.budget * (dt < FRAME_TARGET_MS * 0.5 ? 1.5 : 1.2))
    }
    s.lastWorkAt = now
    let work = Math.max(1, Math.round(s.budget / CHUNK))
    const persp = camera as { setViewOffset?: (...a: number[]) => void; clearViewOffset?: () => void }
    let finished = false
    uniforms.uMinPx.value = 0.35
    while (work > 0 && s.n < samples) {
      const from = s.c
      const to = Math.min(chunks.length, from + work)
      work -= to - from
      const jx = s.n === 0 ? 0 : halton(s.n + 1, 2) - 0.5
      const jy = s.n === 0 ? 0 : halton(s.n + 1, 3) - 0.5
      persp.setViewOffset?.(w, h, jx, jy, w, h)
      keepFrame.current = true
      gl.setRenderTarget(tools.frame)
      if (from === 0) {
        // first slice: the head and everything else, with a transparent background so the
        // average can be laid over the page colour
        show(0, to)
        const bg = scene.background
        scene.background = null
        const clear = gl.getClearAlpha()
        gl.setClearAlpha(0)
        gl.clear()
        gl.render(scene, camera)
        gl.setClearAlpha(clear)
        scene.background = bg
      } else {
        // later slices: just more strands over what is there
        show(from, to)
        const auto = gl.autoClear
        gl.autoClear = false
        gl.render(strands, camera)
        if (hair) gl.render(hair, camera)
        gl.autoClear = auto
      }
      show(0, 0)
      keepFrame.current = false
      persp.clearViewOffset?.()
      // keep the unjittered matrix for change detection
      s.proj.copy(camera.projectionMatrix)
      s.c = to

      if (s.c >= chunks.length) {
        // the pass is complete: fold it into the average
        const [prev, next] = tools.acc
        tools.blend.uniforms.tPrev.value = prev.texture
        tools.blend.uniforms.tCur.value = tools.frame.texture
        tools.blend.uniforms.uWeight.value = 1 / (s.n + 1)
        tools.quad.material = tools.blend
        gl.setRenderTarget(next)
        gl.render(tools.quadScene, tools.quadCam)
        tools.acc = [next, prev]
        s.n++
        s.c = 0
        finished = true
      }
    }
    if (finished) {
      // show the average so far
      const bgColor = scene.background instanceof Color ? scene.background : new Color('#eef0f4')
      tools.display.uniforms.tAcc.value = tools.acc[0].texture
      ;(tools.display.uniforms.uBackground.value as Color).copy(bgColor).convertSRGBToLinear()
      tools.quad.material = tools.display
      gl.setRenderTarget(null)
      gl.render(tools.quadScene, tools.quadCam)
    }
    // Until the first pass is complete the preview stays on screen (the canvas keeps its image).
    gl.setRenderTarget(null)
    status(s.n >= samples ? 'done' : 'refining', s.n >= samples)
    if (s.n < samples) invalidate()
  }, 1)

  return null
}

/** Depth of the skin (meshes marked userData.skin) seen from the key light. */
function renderShadow(
  gl: WebGLRenderer,
  scene: Object3D,
  target: WebGLRenderTarget,
  cam: OrthographicCamera,
  mat: MeshBasicMaterial,
  uniforms: ReturnType<typeof makeStrandMaterial>['uniforms'],
) {
  const hidden: Object3D[] = []
  const box = new Box3()
  scene.traverse((o) => {
    const r = o as Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean }
    if (!(r.isMesh || r.isLine || r.isPoints || r.isSprite) || !o.visible) return
    if (o.userData.skin) box.expandByObject(o)
    else {
      o.visible = false
      hidden.push(o)
    }
  })
  if (!box.isEmpty()) {
    const sphere = box.getBoundingSphere(new Sphere())
    const r = sphere.radius + 90 // room for the fur
    const dir = uniforms.uKeyDir.value
    cam.left = -r
    cam.right = r
    cam.top = r
    cam.bottom = -r
    cam.near = 1
    cam.far = 4 * r
    cam.position.copy(sphere.center).addScaledVector(dir, 2 * r)
    cam.lookAt(sphere.center)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const s = scene as Scene
    const bg = s.background
    const override = s.overrideMaterial
    s.background = null
    s.overrideMaterial = mat
    gl.setRenderTarget(target)
    gl.clear()
    gl.render(s, cam)
    gl.setRenderTarget(null)
    s.overrideMaterial = override
    s.background = bg
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    uniforms.uShadowMatrix.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    uniforms.uShadowMap.value = target.depthTexture
    uniforms.uShadowTexel.value.set(1 / target.width, 1 / target.height)
    uniforms.uShadowOn.value = 1
  }
  for (const o of hidden) o.visible = true
}
