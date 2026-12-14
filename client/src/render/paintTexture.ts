import type { MultiPolygon, Ring } from 'polygon-clipping'
import type { HeadRegions, Region } from '../model/regions'
import type { Design } from '../model/design'
import type { HeadModel } from '../model/headModel'

export type ViewMode = 'fur' | 'foam' | 'printed'

export interface PaintOptions {
  mode: ViewMode
  showSeams: boolean
  size?: number
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function tracePoly(ctx: Ctx, rings: Ring[], W: number, H: number) {
  for (const ring of rings) {
    ring.forEach(([u, v], i) => {
      const x = ((u + Math.PI) / (2 * Math.PI)) * W
      const y = v * H
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
  }
}

function fillGeom(ctx: Ctx, geom: MultiPolygon, W: number, H: number) {
  for (const poly of geom) {
    ctx.beginPath()
    tracePoly(ctx, poly, W, H)
    ctx.fill('evenodd')
  }
}

function strokeGeom(ctx: Ctx, geom: MultiPolygon, W: number, H: number) {
  for (const poly of geom) {
    ctx.beginPath()
    tracePoly(ctx, poly, W, H)
    ctx.stroke()
  }
}

/**
 * Paints the head texture in (u, v) parameter space: fur colours per region,
 * nose, transparent openings and (optionally) seam lines.
 */
export function paintHeadTexture(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  model: HeadModel,
  regions: HeadRegions,
  design: Design,
  opts: PaintOptions,
) {
  const W = canvas.width
  const H = canvas.height
  const ctx = canvas.getContext('2d') as Ctx
  ctx.clearRect(0, 0, W, H)
  const list: Region[] = opts.mode === 'fur' ? regions.fur : opts.mode === 'foam' ? regions.foam : []
  const baseFill = opts.mode === 'fur' ? design.colors.base : opts.mode === 'foam' ? '#e3cf6a' : '#c3c8d1'
  ctx.fillStyle = baseFill
  ctx.fillRect(0, 0, W, H)
  for (const r of list) {
    ctx.fillStyle = opts.mode === 'fur' ? r.color : r.side === 'C' ? '#ead879' : r.panelId.length % 2 ? '#e0c95e' : '#e6d26f'
    fillGeom(ctx, r.geom, W, H)
  }
  if (opts.mode === 'fur') {
    ctx.fillStyle = design.colors.nose
    fillGeom(ctx, regions.nose, W, H)
    // mouth line
    ctx.strokeStyle = 'rgba(20,14,12,0.55)'
    ctx.lineWidth = Math.max(2, W / 700)
    const toXY = (u: number, v: number): [number, number] => [((u + Math.PI) / (2 * Math.PI)) * W, v * H]
    for (const side of [1, -1]) {
      ctx.beginPath()
      if (design.features.movingJaw) {
        regions.lip.forEach(([u, v], i) => {
          const [x, y] = toXY(side * u, v)
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        })
      } else {
        const tm = regions.seamKey.thetaMouth
        const v1 = model.vOfZ(model.zMouthCorner + 6)
        for (let i = 0; i <= 40; i++) {
          const [x, y] = toXY(side * tm, (v1 * i) / 40)
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
    }
  }
  // openings: transparent
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = '#000'
  fillGeom(ctx, [[regions.eyes.L], [regions.eyes.R]], W, H)
  if (regions.neck.length) fillGeom(ctx, regions.neck, W, H)
  ctx.restore()

  if (opts.showSeams) {
    ctx.strokeStyle = opts.mode === 'fur' ? 'rgba(30,30,40,0.6)' : 'rgba(120,60,10,0.85)'
    ctx.lineWidth = Math.max(1.5, W / 900)
    ctx.setLineDash(opts.mode === 'fur' ? [W / 260, W / 400] : [])
    for (const r of list) strokeGeom(ctx, r.geom, W, H)
    ctx.setLineDash([])
  }
}

export function paintEyeTexture(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  design: Design,
  a: number,
  b: number,
  iris: string = design.colors.iris,
) {
  const S = canvas.width
  const ctx = canvas.getContext('2d') as Ctx
  const R = Math.max(a, b)
  const c = S / 2
  const mm = S / (2 * R)
  ctx.fillStyle = design.colors.sclera
  ctx.fillRect(0, 0, S, S)
  const ir = Math.max(2, design.params.irisSize * Math.min(a, b) * mm)
  const cx = c
  const cy = c
  const g = ctx.createRadialGradient(cx, cy, ir * 0.2, cx, cy, ir)
  g.addColorStop(0, shade(iris, 1.25))
  g.addColorStop(0.75, iris)
  g.addColorStop(1, shade(iris, 0.55))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, ir, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = design.colors.pupil
  ctx.beginPath()
  ctx.arc(cx, cy, ir * 0.48, 0, Math.PI * 2)
  ctx.fill()
  // Follow-me eyes get their highlight from the real lighting of the dish.
  if (design.features.eyeStyle !== 'followMe') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    ctx.arc(cx - ir * 0.35, cy - ir * 0.38, ir * 0.18, 0, Math.PI * 2)
    ctx.fill()
  }
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)))
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`
}
