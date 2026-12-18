interface Job<Req, Res> {
  req: Req
  transfer: Transferable[]
  resolve: (r: Res | null) => void
  reject: (e: Error) => void
}

/**
 * Runs requests through one web worker where only the newest request matters. At most one job
 * runs and one waits: a waiting job is dropped (it resolves to null) when a newer one comes in,
 * and a result that is already out of date when it arrives resolves to null too. The worker
 * answers each message with `{ result }` or `{ error }`. `transfer` lists buffers to hand to the
 * worker without copying (the caller must not use them afterwards).
 */
export function latestWins<Req, Res>(makeWorker: () => Worker, name: string) {
  let worker: Worker | null = null
  let running: Job<Req, Res> | null = null
  let queued: Job<Req, Res> | null = null

  const next = () => {
    const job = queued
    queued = null
    if (job) start(job)
  }

  const start = (job: Job<Req, Res>) => {
    running = job
    if (!worker) {
      worker = makeWorker()
      worker.onmessage = (e: MessageEvent<{ result?: Res; error?: string }>) => {
        const done = running
        running = null
        if (done) {
          if (e.data.error !== undefined) done.reject(new Error(e.data.error))
          else done.resolve(queued ? null : (e.data.result as Res))
        }
        next()
      }
      worker.onerror = (e) => {
        running?.reject(new Error(e.message || `${name} worker failed`))
        running = null
        worker?.terminate()
        worker = null
        next()
      }
    }
    worker.postMessage(job.req, job.transfer)
  }

  return (req: Req, transfer: Transferable[] = []): Promise<Res | null> =>
    new Promise((resolve, reject) => {
      const job: Job<Req, Res> = { req, transfer, resolve, reject }
      if (!running) start(job)
      else {
        queued?.resolve(null)
        queued = job
      }
    })
}

/** Worker side: answers each message with `{ result }` (transferring `transfer(result)`) or `{ error }`. */
export function serve<Req, Res>(work: (req: Req) => Res, transfer: (r: Res) => Transferable[]) {
  const scope = self as unknown as Worker
  scope.onmessage = (e: MessageEvent<Req>) => {
    try {
      const result = work(e.data)
      scope.postMessage({ result }, [...new Set(transfer(result))])
    } catch (err) {
      scope.postMessage({ error: (err as Error).message ?? String(err) })
    }
  }
}
