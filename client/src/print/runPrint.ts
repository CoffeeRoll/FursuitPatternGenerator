import type { Design } from '../model/design'
import type { PrintResult, PrintSettingsLike } from './buildPrint'
import { deflateEntries, toStl, zip } from './files'
import { smoothingParams } from './smooth'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { resolve: (r: PrintResult) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/print.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: PrintResult; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.result!)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Print worker failed'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  return worker
}

/** Builds the printable parts in a web worker. */
export function generatePrint(design: Design, settings: PrintSettingsLike): Promise<PrintResult> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, design, settings })
  })
}

const fileSlug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'part'

/**
 * The README lines about smoothing: the level the head and jaw were built with, how much deeper the inner edges of
 * the openings can sit at the chosen detail and wall (as measured, see the README), and which of the head and jaw
 * the safety net printed without smoothing, and why.
 */
function smoothNote(settings: PrintSettingsLike, result: PrintResult): string[] {
  const p = smoothingParams(settings.smoothing, settings.resolution)
  const shells = result.parts.some((q) => q.kind === 'jaw') ? (['head', 'lower jaw'] as const) : (['head'] as const)
  const asMeshed = `${shells.length > 1 ? 'head and jaw shells' : 'head shell'} as meshed at ${settings.resolution} detail`
  if (!p) return [`Smoothing: off (${asMeshed}).`]
  const name = settings.smoothing === 'extra' ? 'extra smooth' : 'smooth'
  const kept = shells.filter((s) => !result.unsmoothed.some((u) => u.part === s))
  const skipped = result.unsmoothed.length
    ? [
        `Printed without smoothing, as with Smoothing off (the safety net keeps smoothing only where it leaves a part no worse): ${result.unsmoothed.map((u) => `the ${u.part}, because ${u.why}`).join('; ')}.`,
      ]
    : []
  if (!kept.length) return [`Smoothing: ${name} chosen, but not used (${asMeshed}).`, ...skipped]
  const head = !result.unsmoothed.some((u) => u.part === 'head')
  // how much deeper the inner edge of an opening sat at most on the presets at this detail and wall (see the README;
  // the wall slider steps by 0.1 mm)
  const deeper = settings.resolution === 'fine' ? 0.2 : settings.resolution === 'normal' && settings.wall < 2.45 ? 0.4 : 1.1
  return [
    `Smoothing: ${name} (${kept.length > 1 ? 'head and jaw surfaces' : `${kept[0]} surface`} remeshed to triangles of about ${Math.round(p.edge * 10) / 10} mm and smoothed). The outer outlines of the openings${head ? ' and the flat eye beds' : ''} are unchanged and the wall is nowhere thinner; the inner edges of the openings can sit up to about ${deeper} mm deeper, more on extreme shapes (up to about 1.8 mm).`,
    ...skipped,
  ]
}

/** The ZIP download: one STL per part and a README.txt (compressed where the browser can). */
export async function printZip(result: PrintResult, designName: string, settings: PrintSettingsLike): Promise<Blob> {
  const enc = new TextEncoder()
  const files = result.parts.map((p, i) => ({
    name: `${String(i + 1).padStart(2, '0')}-${fileSlug(p.name)}.stl`,
    data: toStl(p.name, p.printPositions, p.indices),
  }))
  const lines = [
    `${designName} - 3D printable head base`,
    '',
    `Wall ${settings.wall} mm, build volume ${settings.bed.join(' x ')} mm. Units: millimetres.`,
    ...smoothNote(settings, result),
    'Print with 2-3 perimeters and 10-15% infill; PLA or PETG both work.',
    'The head parts are in their assembled position: lay each part on its largest flat cut face in your slicer.',
    'Glue parts edge to edge (CA + accelerator or epoxy), then reinforce the inside seams.',
    ...(result.parts.some((p) => p.kind === 'socket')
      ? ['Eye sockets: print standing on the sleeve end, push the lip into the eye opening from behind and glue the flange inside the shell, then glue the painted lens rim onto the seat.']
      : []),
    ...(result.parts.some((p) => p.kind === 'jaw')
      ? [
          'Moving jaw: the hinge arms print as one with the jaw. Give the jaw and the head parts with the hinge bosses 4 or more perimeters and 30% or more infill: they take the load when the mouth opens.',
          settings.jawHinge === 'pins'
            ? 'Hinge: printed pins (no hardware). Push each pin in from outside through the head, the boss and the jaw arm, then press a cap onto its end. For regular wear, M5 bolts are stronger.'
            : 'Hinge: M5 bolts (see the Lower jaw line for the length), 4 washers and 2 nyloc nuts. Bolt in from outside, washer between the boss and the arm, washer and nut inside; snug, so the jaw still swings.',
        ]
      : []),
    '',
    'Parts:',
    ...result.parts.map(
      (p, i) =>
        `${files[i].name}  ${p.size.map((v) => Math.round(v)).join(' x ')} mm  ~${Math.round((p.volume / 1000) * 1.24)} g PLA solid  ${p.note}`,
    ),
  ]
  files.push({ name: 'README.txt', data: enc.encode(lines.join('\r\n')) })
  return new Blob([zip(await deflateEntries(files)) as BlobPart], { type: 'application/zip' })
}
