import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Design } from '../model/design'
import type { HeadBase } from '../model/headBase'
import { designHead, hasAddedDetails, headOptions } from '../model/designHead'
import type { HeadDesign } from '../model/bases'
import { hasDetails } from '../model/details'
import { buildRegions, type HeadRegions } from '../model/regions'
import { buildHeadMesh, type MeshArrays } from '../render/headGeometry'
import { buildEarParts, buildEyeMesh, mirrorX, type EarPart } from '../render/featureGeometry'
import { paintEyeTexture, paintFurMask, paintHeadTexture, type PieceTint, type ViewMode } from '../render/paintTexture'
import { computeFit, type FitReport } from '../model/fit'
import { buildMouth, type MouthGeometry } from '../model/mouth'
import { buildMouthParts, type MouthPart } from '../render/mouthGeometry'
import { buildSplitHead, type SplitHead } from '../render/splitHead'
import { buildHeadAsync } from '../render/runHead'

export interface HeadScene {
  /** The head under the fur: the base with every detail. */
  model: HeadBase
  /** The base's own surface (without the details added on top of it); the same head as `model` until there are any. */
  baseModel: HeadBase
  head: MeshArrays
  eyeL: MeshArrays
  eyeR: MeshArrays
  /** Follow-me eyes: socket walls around the recessed eyes. */
  socketL: MeshArrays | null
  socketR: MeshArrays | null
  eyeSize: { a: number; b: number; R: number }
  earsL: EarPart[]
  earsR: EarPart[]
}

/** Moving jaw / mouth extras, built after the regions settle. */
export interface MouthScene {
  mouth: MouthGeometry
  parts: MouthPart[]
  split: SplitHead | null
}

interface BuiltHead {
  key: string
  /** What the model was built from (the sliders' head, without details). */
  design: HeadDesign
  model: HeadBase
  head: MeshArrays
}

function buildHeadNow(key: string, head: HeadDesign): BuiltHead {
  const model = designHead(head)
  return { key, design: head, model, head: buildHeadMesh(model) }
}

/**
 * Builds everything the 3D view needs. The head itself is ray-marched in a web worker (the
 * newest settings win), so dragging a slider never waits on it; the main thread only rebuilds
 * the model from the worker's tables. The painted texture (seams, markings) is rebuilt shortly
 * after edits settle because the polygon work is heavier.
 */
export function useHeadScene(design: Design, mode: ViewMode, showSeams: boolean, tint: PieceTint | null = null, colors = false, shades = false) {
  const deferred = useDeferredValue(design)
  // The head's shape: its base, its parameters, and flat eyes (which flatten the head around them).
  const paramsKey = JSON.stringify([deferred.base ?? null, deferred.params, headOptions(deferred)])
  const detailKey = JSON.stringify(deferred.details ?? null)
  const markingsKey = JSON.stringify(deferred.markings)
  const featuresKey = JSON.stringify(deferred.features)
  const furKey = JSON.stringify(deferred.fur)
  // The ears' own settings: the right ear's shape, the ear pile and the ear fluff tuft.
  const earKey = JSON.stringify([deferred.earRight, deferred.earFur, deferred.earFluff])
  // The fur and foam seam layouts (a missing foam layout is the built-in one).
  const layoutKey = JSON.stringify([deferred.furLayout, deferred.foamLayout ?? null])
  // Only the hair's footprint changes the head's fur mask.
  const { enabled: hairOn, style: hairStyle, size: hairSize, width: hairWidth, offset: hairOffset, side: hairSide } = deferred.hair
  const hairKey = hairOn ? JSON.stringify([hairStyle, hairSize, hairWidth, hairOffset, hairSide]) : ''
  // ...and the cheek fluff's.
  const cf = deferred.cheekFluff
  const cheekKey = cf.enabled ? JSON.stringify([cf.style, cf.size, cf.length, cf.height, cf.offset]) : ''

  const [built, setBuilt] = useState<BuiltHead>(() => buildHeadNow(paramsKey, { base: deferred.base, params: deferred.params, features: deferred.features }))
  const wanted = useRef(paramsKey)
  useEffect(() => {
    wanted.current = paramsKey
    if (built.key === paramsKey) return
    const head = { base: deferred.base, params: deferred.params, features: deferred.features }
    const fallback = () => {
      if (wanted.current === paramsKey) setBuilt(buildHeadNow(paramsKey, head))
    }
    if (typeof Worker === 'undefined') {
      fallback()
      return
    }
    buildHeadAsync(head.base, head.params, headOptions(head)).then(
      (r) => r && wanted.current === paramsKey && setBuilt({ key: paramsKey, design: head, model: designHead(head, r.tables), head: r.head }),
      (e) => {
        console.error('Head worker failed, building here', e)
        fallback()
      },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey])

  // The sculpted details go on here, on the tables the worker made for the sliders' head: a
  // brush stroke or a moved shape rebuilds only the surface's mesh, not the tables.
  const detailed = useMemo(() => {
    const details = deferred.details
    if (!hasDetails(details)) return { model: built.model, head: built.head, baseModel: built.model }
    const design = { ...built.design, details }
    const tables = { base: built.model.base, data: built.model.tables }
    const model = designHead(design, tables)
    return { model, head: buildHeadMesh(model), baseModel: hasAddedDetails(design) ? designHead(design, tables, 'base') : model }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built, detailKey])

  const scene = useMemo<HeadScene>(() => {
    const { model, head, baseModel } = detailed
    const eye = buildEyeMesh(model, deferred.features.eyeStyle)
    return {
      model,
      baseModel,
      head,
      eyeL: eye.mesh,
      eyeR: mirrorX(eye.mesh),
      socketL: eye.socket,
      socketR: eye.socket && mirrorX(eye.socket),
      eyeSize: { a: eye.a, b: eye.b, R: eye.R },
      earsL: buildEarParts(model, deferred, 'left'),
      earsR: buildEarParts(model, deferred, 'right').map((e) => ({ ...e, mesh: mirrorX(e.mesh) })),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailed, markingsKey, furKey, earKey, deferred.colors.earOuter, deferred.colors.innerEar, deferred.features.eyeStyle])

  const [regions, setRegions] = useState<HeadRegions | null>(null)
  const [mouthScene, setMouthScene] = useState<MouthScene | null>(null)
  const [fit, setFit] = useState<FitReport | null>(null)
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 2048
    c.height = 2048
    return c
  }, [])
  const texture = useMemo(() => {
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    t.flipY = false
    t.anisotropy = 8
    return t
  }, [canvas])
  const maskCanvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 1024
    return c
  }, [])
  const furMask = useMemo(() => {
    const t = new CanvasTexture(maskCanvas)
    t.flipY = false
    return t
  }, [maskCanvas])
  const eyeCanvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    return c
  }, [])
  const eyeTexture = useMemo(() => {
    const t = new CanvasTexture(eyeCanvas)
    t.colorSpace = SRGBColorSpace
    t.flipY = false
    return t
  }, [eyeCanvas])

  // Regions + head texture: debounced.
  const latest = useRef({ scene, deferred, mode, showSeams, tint, colors, shades })
  latest.current = { scene, deferred, mode, showSeams, tint, colors, shades }
  const [painted, setPainted] = useState(0)
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const { scene: s, deferred: d, mode: m, showSeams: seams, tint: tt, colors: c, shades: sh } = latest.current
      try {
        const r = buildRegions(s.model, d)
        paintHeadTexture(canvas, s.model, r, d, { mode: m, showSeams: seams, tint: tt, colors: c, shades: sh })
        texture.needsUpdate = true
        paintFurMask(maskCanvas, s.model, r, d)
        furMask.needsUpdate = true
        setRegions(r)
        setPainted((x) => x + 1)
        // The wearer fits in the base: details added on top of it take no room inside.
        setFit(computeFit(s.baseModel, r, d))
        const f = d.features
        if (f.movingJaw || f.teeth === 'fangs') {
          const mouth = buildMouth(s.model, r)
          setMouthScene({ mouth, parts: buildMouthParts(s.model, mouth, d), split: f.movingJaw ? buildSplitHead(s.model, r, mouth) : null })
        } else setMouthScene(null)
      } catch (e) {
        console.error('Region build failed', e)
      }
    }, painted === 0 ? 0 : 140)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, markingsKey, featuresKey, furKey, layoutKey, hairKey, cheekKey, deferred.colors, mode, showSeams, tint, colors, shades, canvas, texture, maskCanvas, furMask])

  const eyeCanvasR = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    return c
  }, [])
  const eyeTextureR = useMemo(() => {
    const t = new CanvasTexture(eyeCanvasR)
    t.colorSpace = SRGBColorSpace
    t.flipY = false
    return t
  }, [eyeCanvasR])
  useEffect(() => {
    paintEyeTexture(eyeCanvas, deferred, scene.eyeSize)
    eyeTexture.needsUpdate = true
    const irisR = deferred.features.heterochromia ? deferred.colors.irisRight : deferred.colors.iris
    paintEyeTexture(eyeCanvasR, deferred, scene.eyeSize, irisR)
    eyeTextureR.needsUpdate = true
  }, [eyeCanvas, eyeTexture, eyeCanvasR, eyeTextureR, deferred, scene.eyeSize])

  return { scene, regions, texture, furMask, eyeTexture, eyeTextureR, fit, mouthScene, ready: painted > 0, paintVersion: painted }
}
