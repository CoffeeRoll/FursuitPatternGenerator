/// <reference lib="webworker" />
import { buildPawMesh } from '../handpaws/mesh'
import { buildHandpawPattern } from '../handpaws/pattern'
import { pawShape } from '../handpaws/shape'
import { serve } from './latestWins'
import type { HandpawJob, HandpawResult } from '../handpaws/run'

serve(
  (job: HandpawJob): HandpawResult =>
    job.kind === 'mesh'
      ? { kind: 'mesh', mesh: buildPawMesh(pawShape(job.design), job.step) }
      : { kind: 'pattern', pattern: buildHandpawPattern(job.design, { seamAllowance: job.seamAllowance }) },
  (r) => (r.kind === 'mesh' ? [r.mesh.positions, r.mesh.normals, r.mesh.indices, r.mesh.region].map((a) => a.buffer as ArrayBuffer) : []),
)
