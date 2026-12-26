/// <reference lib="webworker" />
import { baseDef, tableBuffers } from '../model/bases'
import { buildHeadMesh } from '../render/headGeometry'
import { serve } from './latestWins'
import type { HeadBuild, HeadRequest } from '../render/runHead'

serve(
  ({ base, params, options }: HeadRequest): HeadBuild => {
    const model = baseDef(base).build(params, options)
    return { tables: { base: model.base, data: model.tables }, head: buildHeadMesh(model) }
  },
  ({ tables: t, head: h }) => [...tableBuffers(t), ...[h.positions, h.normals, h.uvs, h.indices].map((a) => a.buffer as ArrayBuffer)],
)
