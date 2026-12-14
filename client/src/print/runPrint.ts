import type { Design } from '../model/design'
import type { PrintResult, PrintSettingsLike } from './buildPrint'
import { toStl, zip } from './files'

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

/** All parts as binary STL files in one ZIP, plus a short read-me. */
export function printZip(result: PrintResult, designName: string, settings: PrintSettingsLike): Blob {
  const enc = new TextEncoder()
  const files = result.parts.map((p, i) => ({
    name: `${String(i + 1).padStart(2, '0')}-${fileSlug(p.name)}.stl`,
    data: toStl(p.name, p.printPositions, p.indices),
  }))
  const lines = [
    `${designName} - 3D printable head base`,
    '',
    `Wall ${settings.wall} mm, build volume ${settings.bed.join(' x ')} mm. Units: millimetres.`,
    'Print with 2-3 perimeters and 10-15% infill; PLA or PETG both work.',
    'The head parts are in their assembled position: lay each part on its largest flat cut face in your slicer.',
    'Glue parts edge to edge (CA + accelerator or epoxy), then reinforce the inside seams.',
    ...(result.parts.some((p) => p.kind === 'socket')
      ? ['Eye sockets: print standing on the sleeve end, push the lip into the eye opening from behind and glue the flange inside the shell, then glue the painted lens rim onto the seat.']
      : []),
    '',
    'Parts:',
    ...result.parts.map(
      (p, i) =>
        `${files[i].name}  ${p.size.map((v) => Math.round(v)).join(' x ')} mm  ~${Math.round((p.volume / 1000) * 1.24)} g PLA solid  ${p.note}`,
    ),
  ]
  files.push({ name: 'README.txt', data: enc.encode(lines.join('\r\n')) })
  return new Blob([zip(files) as BlobPart], { type: 'application/zip' })
}
