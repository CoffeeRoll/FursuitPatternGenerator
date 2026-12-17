import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { defaultDesign } from '../src/model/design'
import { buildHeadMesh } from '../src/render/headGeometry'
import { latestWins } from '../src/workers/latestWins'

describe('head tables', () => {
  it('a model rebuilt from another model’s tables is the same head', () => {
    const p = defaultDesign().params
    const a = new HeadModel(p)
    const b = new HeadModel(p, structuredClone(a.tables))
    expect(b.zFront).toBe(a.zFront)
    expect(b.zBack).toBe(a.zBack)
    expect(b.meridianLength).toBe(a.meridianLength)
    expect(b.eye).toEqual(a.eye)
    expect(b.ear).toEqual(a.ear)
    expect(b.zStop).toBe(a.zStop)
    expect(b.zMouthCorner).toBe(a.zMouthCorner)
    for (const [z, t] of [[0, 0.3], [a.zFront - 5, 1.2], [a.zBack + 10, -2.5]]) expect(b.point(z, t)).toEqual(a.point(z, t))
    expect(buildHeadMesh(b, 40, 30).positions).toEqual(buildHeadMesh(a, 40, 30).positions)
  })

  it('refuses tables of the wrong size', () => {
    const p = defaultDesign().params
    const t = new HeadModel(p).tables
    expect(() => new HeadModel(p, { ...t, rT: new Float64Array(10) })).toThrow()
  })
})

/** A stand-in worker that answers each message when the test says so. */
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  inbox: number[] = []
  postMessage(n: number) {
    this.inbox.push(n)
  }
  answer(data: unknown) {
    this.onmessage?.({ data } as MessageEvent)
  }
  terminate() {}
}

describe('latestWins', () => {
  it('runs one job at a time and drops requests a newer one replaced', async () => {
    let w!: FakeWorker
    const run = latestWins<number, number>(() => (w = new FakeWorker()) as unknown as Worker, 'Test')
    const p1 = run(1)
    const p2 = run(2)
    const p3 = run(3)
    expect(w.inbox).toEqual([1]) // 2 and 3 wait; 3 replaced 2
    expect(await p2).toBeNull()
    w.answer({ result: 10 }) // 1 is out of date: 3 is waiting
    expect(await p1).toBeNull()
    expect(w.inbox).toEqual([1, 3])
    w.answer({ result: 30 })
    expect(await p3).toBe(30)
  })

  it('passes worker errors on and keeps going', async () => {
    let w!: FakeWorker
    const run = latestWins<number, number>(() => (w = new FakeWorker()) as unknown as Worker, 'Test')
    const p1 = run(1)
    w.answer({ error: 'boom' })
    await expect(p1).rejects.toThrow('boom')
    const p2 = run(2)
    w.answer({ result: 4 })
    expect(await p2).toBe(4)
  })
})
