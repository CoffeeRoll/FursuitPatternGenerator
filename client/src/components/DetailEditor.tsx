import { Line } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Raycaster, Vector2, Vector3, type Object3D } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { Vec3 } from '../geometry/vec'
import { detailField, shapeFrame, shapeOutline, shapePoint, type DetailLayer, type SculptMap } from '../model/details'
import type { HeadBase } from '../model/headBase'
import { sculptNodes, stamp } from '../model/sculpt'
import { blocksSeamTools } from '../state/seamActions'
import { useStore } from '../state/store'
import { DETAIL_COLORS, TouchCount } from '../viewTools'

// The Details tab's tools on the 3D view: placed shapes are drawn as outlines with a dot to drag
// them by, and the sculpting brushes work under the pointer. Both sides of the head change together.

/** Lines and dots sit this far (mm) off the head. */
const LIFT = 1.4
/** How near (px) a press has to be to a shape's dot to take hold of it. */
const GRAB = { mouse: 16, touch: 30 }
/** A stroke stamps every this share of the brush's radius. */
const SPACING = 0.3

const wrapU = (u: number) => ((((u + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI

/** A point of the head at (u, v) with its details, lifted off the surface, and the normal there. */
function onHead(model: HeadBase, u: number, v: number, lift = LIFT): { p: Vec3; n: Vec3 } {
  const uu = wrapU(u)
  const p = model.evalUV(uu, v)
  const n = model.normal(model.zOfV(v), uu)
  return { p: [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift], n }
}

type Drag =
  | { kind: 'shape'; id: string; flip: boolean }
  | { kind: 'stroke'; layer: DetailLayer; map: SculptMap | undefined; last: [number, number] | null }

export function DetailEditor({ model, mode }: { model: HeadBase; mode: 'shapes' | 'sculpt' }) {
  const details = useStore((s) => s.design.details)
  const editor = useStore((s) => s.detailEditor)
  const { gl, camera, scene } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null
  const plain = useMemo(() => ({ at: (u: number, v: number) => model.plainAt!(u, v) }), [model])
  // The sculpt map's nodes on the plain head: the same for every head built on the same tables.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nodes = useMemo(() => sculptNodes(plain), [model.tables])
  const shapeKey = JSON.stringify(details?.shapes ?? [])
  const drawn = useMemo(
    () =>
      (details?.shapes ?? []).map((s) => {
        const uv = shapeOutline(plain, s, 48)
        const ring = (sign: 1 | -1) => [...uv, uv[0]].map(([u, v]) => onHead(model, sign * u, v).p)
        // A shape on the middle line is its own mirror image: one outline, one dot.
        const sides: (1 | -1)[] = Math.abs(s.u) < 1e-3 || Math.abs(Math.abs(s.u) - Math.PI) < 1e-3 ? [1] : [1, -1]
        return { s, rings: sides.map(ring), dots: sides.map((sign) => onHead(model, sign * s.u, s.v, 2.6)) }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, shapeKey],
  )
  /** Where the brush is: under the pointer (a mouse or pen), or where the stroke is. */
  const [brushAt, setBrushAt] = useState<[number, number] | null>(null)
  const brushRing = useMemo(() => {
    if (mode !== 'sculpt' || !brushAt) return null
    const at = { u: brushAt[0], v: brushAt[1] }
    const f = shapeFrame(plain, { ...at, angle: 0 })
    const pts: Vec3[] = []
    for (let k = 0; k <= 40; k++) {
      const phi = (2 * Math.PI * k) / 40
      const [u, v] = shapePoint(plain, f, at, Math.cos(phi) * editor.size, Math.sin(phi) * editor.size)
      pts.push(onHead(model, u, v).p)
    }
    return pts
  }, [mode, brushAt, editor.size, model, plain])

  const live = useRef({ model, mode, editor, details, controls, nodes, drawn, plain })
  useEffect(() => {
    live.current = { model, mode, editor, details, controls, nodes, drawn, plain }
  })

  useEffect(() => {
    const el = gl.domElement
    const host = el.parentElement ?? el
    const ray = new Raycaster()
    const ndc = new Vector2()
    const camPos = new Vector3()
    const proj = new Vector3()
    const fingers = new TouchCount()
    let drag: Drag | null = null
    let dragId: number | null = null
    let down: { x: number; y: number } | null = null
    let frame = 0

    /** The head point under the pointer, as (u, v), unless an ear or an eye is in front. */
    const headHit = (e: PointerEvent): [number, number] | null => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const targets: Object3D[] = []
      scene.traverse((o) => {
        if (blocksSeamTools(o.userData)) targets.push(o)
      })
      const hit = ray.intersectObjects(targets, false)[0]
      if (!hit || !hit.object.userData.headSurface || !hit.uv) return null
      return [hit.uv.x * 2 * Math.PI - Math.PI, Math.max(0.004, Math.min(0.996, hit.uv.y))]
    }
    /** The shape whose dot is under the pointer (on the side of the head that faces the camera). */
    const pickDot = (e: PointerEvent): { id: string; flip: boolean } | null => {
      const r = el.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      camera.getWorldPosition(camPos)
      let best: { id: string; flip: boolean } | null = null
      let bestD = e.pointerType === 'touch' ? GRAB.touch : GRAB.mouse
      for (const d of live.current.drawn) {
        d.dots.forEach(({ p, n }, i) => {
          if ((camPos.x - p[0]) * n[0] + (camPos.y - p[1]) * n[1] + (camPos.z - p[2]) * n[2] <= 0) return
          proj.set(p[0], p[1], p[2]).project(camera)
          if (proj.z > 1) return
          const dist = Math.hypot(((proj.x + 1) / 2) * r.width - x, ((1 - proj.y) / 2) * r.height - y)
          if (dist < bestD) {
            bestD = dist
            best = { id: d.s.id, flip: i === 1 }
          }
        })
      }
      return best
    }
    const begin = (e: PointerEvent, d: Drag) => {
      drag = d
      dragId = e.pointerId
      const c = live.current.controls
      if (c) c.enabled = false
      host.setPointerCapture?.(e.pointerId)
      e.stopPropagation()
    }
    const end = () => {
      if (drag?.kind === 'stroke') {
        cancelAnimationFrame(frame)
        frame = 0
        if (drag.map) useStore.getState().sculptTo(drag.layer, drag.map, true)
      }
      if (dragId !== null) host.releasePointerCapture?.(dragId)
      drag = null
      dragId = null
      const c = live.current.controls
      if (c) c.enabled = true
    }
    /** Stamps the brush from the stroke's last point to (u, v). */
    const strokeTo = (uv: [number, number]) => {
      if (drag?.kind !== 'stroke') return
      const L = live.current
      const brush = { tool: L.editor.brush, size: L.editor.size, strength: L.editor.strength }
      const stamps: [number, number][] = []
      if (!drag.last) stamps.push(uv)
      else {
        const a = L.plain.at(drag.last[0], drag.last[1])
        const b = L.plain.at(uv[0], uv[1])
        const step = brush.size * SPACING
        const n = Math.min(16, Math.floor(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / step))
        if (n < 1) return
        const du = wrapU(uv[0] - drag.last[0])
        for (let k = 1; k <= n; k++) stamps.push([wrapU(drag.last[0] + (du * k) / n), drag.last[1] + ((uv[1] - drag.last[1]) * k) / n])
      }
      for (const [u, v] of stamps) drag.map = stamp(drag.map, L.nodes, L.plain.at(u, v), brush, drag.layer)
      drag.last = stamps[stamps.length - 1]
      // The head follows once a frame, however fast the stamps come.
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          if (drag?.kind === 'stroke' && drag.map) useStore.getState().sculptTo(drag.layer, drag.map, false)
        })
    }

    const onDown = (e: PointerEvent) => {
      if (!fingers.down(e.pointerType, e.pointerId)) {
        // A second finger: the view turns and zooms, and the stroke ends where it is.
        end()
        down = null
        return
      }
      if (e.button !== 0) return
      down = { x: e.clientX, y: e.clientY }
      const L = live.current
      if (L.mode === 'shapes') {
        const h = pickDot(e)
        if (!h) return
        const st = useStore.getState()
        st.checkpoint()
        st.setDetailEditor({ selected: h.id })
        begin(e, { kind: 'shape', ...h })
        return
      }
      const uv = headHit(e)
      if (!uv) return
      useStore.getState().checkpoint()
      const layer = L.editor.layer
      begin(e, { kind: 'stroke', layer, map: L.details?.sculpt[layer], last: null })
      setBrushAt(uv)
      strokeTo(uv)
    }
    const onMove = (e: PointerEvent) => {
      const L = live.current
      if (drag) {
        if (e.pointerId !== dragId) return
        const uv = headHit(e)
        if (!uv) return
        if (drag.kind === 'shape') useStore.getState().setDetail(drag.id, { u: drag.flip ? -uv[0] : uv[0], v: uv[1] })
        else {
          setBrushAt(uv)
          strokeTo(uv)
        }
        return
      }
      if (e.pointerType === 'touch' || e.target !== el) return
      if (L.mode === 'sculpt') {
        const uv = headHit(e)
        setBrushAt(uv)
        el.style.cursor = uv ? 'crosshair' : ''
      } else el.style.cursor = pickDot(e) ? 'grab' : ''
    }
    const onUp = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if (drag) {
        if (e.pointerId !== dragId) return
        end()
        if (e.pointerType === 'touch') setBrushAt(null)
        return
      }
      // A click on the head (not a drag of the view): the shape under it is selected, or none.
      const L = live.current
      if (L.mode !== 'shapes' || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.target !== el) return
      down = null
      const uv = headHit(e)
      let found: string | null = null
      if (uv) {
        const at = L.plain.at(uv[0], uv[1])
        for (const s of L.details?.shapes ?? []) {
          const inside = detailField(L.plain, { shapes: [{ ...s, height: 1, sharp: 1 }], sculpt: {} }, s.layer)
          if (inside && inside(at, uv[0], uv[1]) > 0) found = s.id
        }
      }
      useStore.getState().setDetailEditor({ selected: found })
    }
    const onCancel = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if (drag && e.pointerId === dragId) end()
    }
    const onLeave = () => {
      if (!drag) setBrushAt(null)
    }
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      const L = live.current
      if (L.mode === 'shapes' && L.editor.selected && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        useStore.getState().removeDetail(L.editor.selected)
      }
    }
    host.addEventListener('pointerdown', onDown, { capture: true })
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      end()
      host.removeEventListener('pointerdown', onDown, { capture: true })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
      el.removeEventListener('pointerleave', onLeave)
      el.style.cursor = ''
    }
  }, [gl, camera, scene])

  return (
    <group>
      {mode === 'shapes' &&
        drawn.map(({ s, rings, dots }) => {
          const selected = s.id === editor.selected
          const color = selected ? DETAIL_COLORS.selected : DETAIL_COLORS[s.layer]
          return (
            <group key={s.id}>
              {rings.map((pts, i) => (
                <Line key={i} points={pts} color={color} lineWidth={selected ? 3.2 : 1.8} />
              ))}
              {dots.map(({ p }, i) => (
                <mesh key={i} position={p}>
                  <sphereGeometry args={[selected ? 4.4 : 3.4, 18, 12]} />
                  <meshBasicMaterial color={color} />
                </mesh>
              ))}
            </group>
          )
        })}
      {brushRing && <Line points={brushRing} color={DETAIL_COLORS[editor.layer]} lineWidth={2.4} />}
    </group>
  )
}
