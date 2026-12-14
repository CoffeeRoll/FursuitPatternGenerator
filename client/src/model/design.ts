import { defaultParams, sanitizeParams, type HeadParams } from './params'

export type MarkingType =
  | 'muzzle'
  | 'lowerFace'
  | 'mask'
  | 'stripe'
  | 'browSpots'
  | 'cheekPatch'
  | 'earTips'

export interface Marking {
  id: string
  type: MarkingType
  name: string
  enabled: boolean
  color: string
  /** Primary size control, 0..1. Meaning depends on the marking type. */
  size: number
  /** Secondary control, 0..1 (extent / position / width). */
  extent: number
}

export interface DesignColors {
  base: string
  innerEar: string
  earOuter: string
  nose: string
  iris: string
  sclera: string
  pupil: string
}

export interface Design {
  version: 1
  name: string
  presetId?: string
  params: HeadParams
  colors: DesignColors
  markings: Marking[]
}

export const MARKING_INFO: Record<
  MarkingType,
  { label: string; sizeLabel: string; extentLabel: string; description: string }
> = {
  muzzle: {
    label: 'Muzzle',
    sizeLabel: 'Coverage',
    extentLabel: 'Side sweep',
    description: 'Contrasting colour over the whole snout (bears, otters, cats).',
  },
  lowerFace: {
    label: 'Lower face',
    sizeLabel: 'Height',
    extentLabel: 'Reach back',
    description: 'Light underside: lower muzzle, chin, cheeks and throat (foxes, wolves).',
  },
  mask: {
    label: 'Eye mask',
    sizeLabel: 'Size',
    extentLabel: 'Sweep back',
    description: 'Patches around the eyes (raccoons, red pandas).',
  },
  stripe: {
    label: 'Centre stripe / blaze',
    sizeLabel: 'Width',
    extentLabel: 'Length',
    description: 'Stripe down the centre of the face and over the head (huskies, badgers).',
  },
  browSpots: {
    label: 'Brow spots',
    sizeLabel: 'Size',
    extentLabel: 'Height',
    description: 'Dots above the eyes (huskies, shepherds, rottweilers).',
  },
  cheekPatch: {
    label: 'Cheek patches',
    sizeLabel: 'Size',
    extentLabel: 'Stretch',
    description: 'Round patches on the cheeks.',
  },
  earTips: {
    label: 'Ear tips',
    sizeLabel: 'Tip length',
    extentLabel: 'Inner too',
    description: 'Contrasting ear tips (foxes, lynx).',
  },
}

let idCounter = 0
export function newMarkingId(): string {
  idCounter += 1
  return `m${Date.now().toString(36)}${idCounter}`
}

export function createMarking(type: MarkingType, color = '#f4efe6'): Marking {
  return {
    id: newMarkingId(),
    type,
    name: MARKING_INFO[type].label,
    enabled: true,
    color,
    size: 0.5,
    extent: 0.5,
  }
}

export function defaultColors(): DesignColors {
  return {
    base: '#8a8f99',
    innerEar: '#e9d9cf',
    earOuter: '#8a8f99',
    nose: '#2b2523',
    iris: '#3f8fd1',
    sclera: '#ffffff',
    pupil: '#101010',
  }
}

export function defaultDesign(): Design {
  return {
    version: 1,
    name: 'Untitled head',
    params: defaultParams(),
    colors: defaultColors(),
    markings: [
      { ...createMarking('lowerFace', '#efe9df'), size: 0.45, extent: 0.5 },
    ],
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback
}

const MARKING_TYPES = Object.keys(MARKING_INFO) as MarkingType[]

/** Accepts arbitrary JSON (presets, saved designs, imports) and returns a valid design. */
export function sanitizeDesign(input: unknown): Design {
  const base = defaultDesign()
  if (!input || typeof input !== 'object') return base
  const src = input as Record<string, unknown>
  const colorsIn = (src.colors ?? {}) as Record<string, unknown>
  const dc = defaultColors()
  const colors: DesignColors = {
    base: color(colorsIn.base, dc.base),
    innerEar: color(colorsIn.innerEar, dc.innerEar),
    earOuter: color(colorsIn.earOuter, color(colorsIn.base, dc.earOuter)),
    nose: color(colorsIn.nose, dc.nose),
    iris: color(colorsIn.iris, dc.iris),
    sclera: color(colorsIn.sclera, dc.sclera),
    pupil: color(colorsIn.pupil, dc.pupil),
  }
  const markings: Marking[] = Array.isArray(src.markings)
    ? (src.markings as unknown[])
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .filter((m) => MARKING_TYPES.includes(m.type as MarkingType))
        .map((m) => {
          const type = m.type as MarkingType
          const num = (v: unknown, f: number) =>
            typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : f
          return {
            id: typeof m.id === 'string' && m.id ? m.id : newMarkingId(),
            type,
            name: typeof m.name === 'string' && m.name.trim() ? m.name.slice(0, 60) : MARKING_INFO[type].label,
            enabled: m.enabled !== false,
            color: color(m.color, '#f4efe6'),
            size: num(m.size, 0.5),
            extent: num(m.extent, 0.5),
          }
        })
    : base.markings
  return {
    version: 1,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 80) : base.name,
    presetId: typeof src.presetId === 'string' ? src.presetId : undefined,
    params: sanitizeParams(src.params as Record<string, unknown> | undefined),
    colors,
    markings,
  }
}
