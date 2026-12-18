/// <reference lib="webworker" />
import { buildPrint, type PrintSettingsLike } from '../print/buildPrint'
import { sanitizeDesign } from '../model/design'

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; settings: PrintSettingsLike }>) => {
  const { id, design, settings } = e.data
  try {
    const result = buildPrint(sanitizeDesign(design), settings)
    const transfer: Transferable[] = []
    for (const p of result.parts) transfer.push(p.positions.buffer, p.printPositions.buffer, p.indices.buffer)
    ;(self as unknown as Worker).postMessage({ id, result }, transfer)
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
