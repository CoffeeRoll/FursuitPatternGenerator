import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  Box3,
  Color,
  DoubleSide,
  DepthTexture,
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
import { buildStrandGeometry, makeStrandMaterial, type StrandLights } from '../render/strandMaterial'
import { useStore, type RealisticQuality } from '../state/store'
import { PILE_MAX } from '../model/design'

export const QUALITY: Record<RealisticQuality, { strands: number; samples: number; label: string }> = {
  draft: { strands: 150_000, samples: 24, label: 'Draft' },
  standard: { strands: 400_000, samples: 64, label: 'Standard' },
  high: { strands: 1_000_000, samples: 128, label: 'High' },
}
/** Strands drawn while the camera moves. */
const PREVIEW_STRANDS = 120_000
/** Milliseconds the view must rest before refining starts. */
const SETTLE_MS = 220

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

function imageOf(tex: Texture): ImageLike | null {
  const img = tex.image as HTMLCanvasElement | undefined
  if (!img || !('getContext' in img)) return null
  const ctx = img.getContext('2d')
  if (!ctx) return null
  const d = ctx.getImageData(0, 0, img.width, img.height)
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
export function RealisticFur({
  surfaces,
  texture,
  furMask,
  version,
  quality,
}: {
  surfaces: FurSurface[]
  texture: Texture
  furMask: Texture
  /** Changes whenever the painted textures were redrawn. */
  version: number
  quality: RealisticQuality
}) {
  const setRender = useStore((s) => s.setRender)
  const [set, setSet] = useState<StrandSet | null>(null)
  const q = QUALITY[quality]

  // Build the strands in the background whenever the head, textures or quality change.
  useEffect(() => {
    let cancelled = false
    setRender({ phase: 'building', samples: 0, target: q.samples })
    const h = window.setTimeout(() => {
      const color = imageOf(texture)
      const mask = imageOf(furMask)
      if (!color || !mask) return
      const sources: StrandSource[] = surfaces.map((s) =>
        s.textured
          ? { mesh: s.mesh, flow: s.flow, colorImage: color, maskImage: mask, maskScale: PILE_MAX }
          : { mesh: s.mesh, flow: s.flow, color: hexToRgb(s.color ?? '#888888'), pile: s.pile ?? 0, lift: s.lift },
      )
      generateStrandsAsync(sources, { maxStrands: q.strands, density: 12, seed: 7 })
        .then((r) => {
          if (!cancelled) setSet(r)
        })
        .catch((e) => console.error('Strand build failed', e))
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [surfaces, texture, furMask, version, q.strands, q.samples, setRender])

  useEffect(() => () => setRender({ phase: 'idle', samples: 0, strands: 0 }), [setRender])

  const strand = useMemo(() => makeStrandMaterial(STRAND_LIGHTS), [])
  useEffect(() => () => strand.material.dispose(), [strand])
  const mesh = useMemo(() => {
    if (!set || !set.count) return null
    const m = new Mesh(buildStrandGeometry(set), strand.material)
    m.frustumCulled = false
    m.userData.strands = set.count
    return m
  }, [set, strand])
  useEffect(() => () => mesh?.geometry.dispose(), [mesh])
  useEffect(() => {
    if (mesh) setRender({ strands: mesh.userData.strands as number })
  }, [mesh, setRender])

  return (
    <>
      {mesh && <primitive object={mesh} />}
      {mesh && <Accumulator strands={mesh} uniforms={strand.uniforms} samples={q.samples} />}
    </>
  )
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
void main() { gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tCur, vUv), uWeight); }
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

function Accumulator({ strands, uniforms, samples }: { strands: Mesh; uniforms: ReturnType<typeof makeStrandMaterial>['uniforms']; samples: number }) {
  const setRender = useStore((s) => s.setRender)
  const { gl } = useThree()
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

  const st = useRef({
    n: 0,
    view: new Matrix4(),
    proj: new Matrix4(),
    w: 0,
    h: 0,
    changedAt: 0,
    shadowFor: null as Mesh | null,
    statusAt: 0,
  })
  // new strands: start again
  useEffect(() => {
    st.current.n = 0
    st.current.changedAt = performance.now()
  }, [strands, samples])

  useFrame(({ scene, camera }) => {
    const s = st.current
    const size = gl.getDrawingBufferSize(new Vector2())
    const w = size.x
    const h = size.y
    const now = performance.now()
    if (w !== s.w || h !== s.h || !s.view.equals(camera.matrixWorld) || !s.proj.equals(camera.projectionMatrix)) {
      s.w = w
      s.h = h
      s.view.copy(camera.matrixWorld)
      s.proj.copy(camera.projectionMatrix)
      s.n = 0
      s.changedAt = now
      for (const t of [tools.frame, ...tools.acc]) t.setSize(w, h)
    }
    const geom = strands.geometry as unknown as { instanceCount: number }
    const total = strands.userData.strands as number
    uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * h)

    // key-light shadow of the head, ears and muzzle, redrawn for new strands
    if (s.shadowFor !== strands) {
      renderShadow(gl, scene, tools.shadowTarget, tools.shadowCam, tools.shadowMat, uniforms)
      s.shadowFor = strands
    }

    const moving = now - s.changedAt < SETTLE_MS
    if (moving) {
      geom.instanceCount = Math.min(total, PREVIEW_STRANDS)
      uniforms.uMinPx.value = 1
      gl.setRenderTarget(null)
      gl.render(scene, camera)
      if (now - s.statusAt > 200) {
        setRender({ phase: 'moving', samples: 0, target: samples })
        s.statusAt = now
      }
      return
    }

    if (s.n < samples) {
      geom.instanceCount = total
      uniforms.uMinPx.value = 0.35
      const persp = camera as { setViewOffset?: (...a: number[]) => void; clearViewOffset?: () => void }
      const jx = s.n === 0 ? 0 : halton(s.n + 1, 2) - 0.5
      const jy = s.n === 0 ? 0 : halton(s.n + 1, 3) - 0.5
      persp.setViewOffset?.(w, h, jx, jy, w, h)
      // render with a transparent background so the average can be laid over the page colour
      const bg = scene.background
      scene.background = null
      const clear = gl.getClearAlpha()
      gl.setClearAlpha(0)
      gl.setRenderTarget(tools.frame)
      gl.clear()
      gl.render(scene, camera)
      gl.setClearAlpha(clear)
      scene.background = bg
      persp.clearViewOffset?.()
      // keep the unjittered matrix for change detection
      s.proj.copy(camera.projectionMatrix)

      const [prev, next] = tools.acc
      tools.blend.uniforms.tPrev.value = prev.texture
      tools.blend.uniforms.tCur.value = tools.frame.texture
      tools.blend.uniforms.uWeight.value = 1 / (s.n + 1)
      tools.quad.material = tools.blend
      gl.setRenderTarget(next)
      gl.render(tools.quadScene, tools.quadCam)
      tools.acc = [next, prev]
      s.n++
      if (now - s.statusAt > 150 || s.n === samples) {
        setRender({ phase: s.n === samples ? 'done' : 'refining', samples: s.n, target: samples })
        s.statusAt = now
      }
    }

    // show the average
    const bgColor = scene.background instanceof Color ? scene.background : new Color('#eef0f4')
    tools.display.uniforms.tAcc.value = tools.acc[0].texture
    ;(tools.display.uniforms.uBackground.value as Color).copy(bgColor).convertSRGBToLinear()
    tools.quad.material = tools.display
    gl.setRenderTarget(null)
    gl.render(tools.quadScene, tools.quadCam)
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
