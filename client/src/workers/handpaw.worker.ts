/// <reference lib="webworker" />
import { buildPawMesh } from '../handpaws/mesh'
import { buildBackPawMesh } from '../handpaws/backPaw'
import { isBackPaw } from '../handpaws/design'
import { buildHandpawPattern } from '../handpaws/pattern'
import { pawShape } from '../handpaws/shape'
import { serve } from './latestWins'
import type { HandpawJob, HandpawResult } from '../handpaws/run'

serve(
  (job: HandpawJob): HandpawResult =>
    job.kind === 'mesh'
      ? { kind: 'mesh', mesh: isBackPaw(job.design) ? buildBackPawMesh(job.design, job.step) : buildPawMesh(pawShape(job.design), job.step) }
      : { kind: 'pattern', pattern: buildHandpawPattern(job.design, { seamAllowance: job.seamAllowance }) },
  (r) => (r.kind === 'mesh' ? [r.mesh.positions, r.mesh.normals, r.mesh.indices, r.mesh.region].map((a) => a.buffer as ArrayBuffer) : []),
)
