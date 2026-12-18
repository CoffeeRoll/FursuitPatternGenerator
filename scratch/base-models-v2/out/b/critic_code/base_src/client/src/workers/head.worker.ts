/// <reference lib="webworker" />
import { HeadModel } from '../model/headModel'
import { buildHeadMesh } from '../render/headGeometry'
import { serve } from './latestWins'
import type { HeadBuild, HeadRequest } from '../render/runHead'

serve(
  ({ params, options }: HeadRequest): HeadBuild => {
    const model = new HeadModel(params, undefined, options)
    return { tables: model.tables, head: buildHeadMesh(model) }
  },
  ({ tables: t, head: h }) => [t.rT, t.cyT, t.gwT, t.ghT, h.positions, h.normals, h.uvs, h.indices].map((a) => a.buffer as ArrayBuffer),
)
